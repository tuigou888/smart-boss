import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { AddressInfo } from 'node:net';
import { createServer_ } from '../src/app.js';
import { runTick } from '../src/scheduler.js';

let server: ReturnType<typeof createServer_>;
let base: string;

before(async () => {
  server = createServer_();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(() => server.close());

async function api(path: string, opts: { method?: string; token?: string; body?: unknown } = {}) {
  const res = await fetch(base + path, {
    method: opts.method ?? 'GET',
    headers: {
      'content-type': 'application/json',
      ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  return { status: res.status, data: (await res.json().catch(() => ({}))) as any };
}

async function register(name: string) {
  const email = `${name}@test.local`;
  const res = await api('/api/auth/register', { method: 'POST', body: { email, name, password: 'password123' } });
  assert.equal(res.status, 201, JSON.stringify(res.data));
  return { ...res.data.user, token: res.data.token as string };
}

let alice: Awaited<ReturnType<typeof register>>;
let bob: Awaited<ReturnType<typeof register>>;
let carol: Awaited<ReturnType<typeof register>>;
let privateProject: string;
let sharedProject: string;

test('注册三个账号', async () => {
  alice = await register('alice');
  bob = await register('bob');
  carol = await register('carol');
  assert.ok(alice.token && bob.token && carol.token);
});

test('创建项目时 AI 自动拆解流程', async () => {
  const res = await api('/api/projects', {
    method: 'POST',
    token: alice.token,
    body: { goal: '招聘一个前端工程师', visibility: 'private' },
  });
  assert.equal(res.status, 201);
  privateProject = res.data.id;
  assert.ok(res.data.plan.stages.length >= 3);
  assert.equal(res.data.detail.stages.length, res.data.plan.stages.length);
  assert.equal(res.data.detail.stages[0].status, 'active');
});

test('私人项目只有自己看得见', async () => {
  const mine = await api(`/api/projects/${privateProject}`, { token: alice.token });
  assert.equal(mine.status, 200);

  const theirs = await api(`/api/projects/${privateProject}`, { token: bob.token });
  assert.equal(theirs.status, 404);

  const list = await api('/api/projects', { token: bob.token });
  assert.equal(list.data.projects.length, 0);
});

test('共享项目：参与人可见，外部人不可见', async () => {
  const created = await api('/api/projects', {
    method: 'POST',
    token: alice.token,
    body: { goal: '采购一批办公电脑', visibility: 'shared' },
  });
  assert.equal(created.status, 201);
  sharedProject = created.data.id;

  const outsider = await api(`/api/projects/${sharedProject}`, { token: bob.token });
  assert.equal(outsider.status, 404);

  const added = await api(`/api/projects/${sharedProject}/members`, {
    method: 'POST',
    token: alice.token,
    body: { email: 'bob@test.local', role: 'editor' },
  });
  assert.equal(added.status, 201);

  const member = await api(`/api/projects/${sharedProject}`, { token: bob.token });
  assert.equal(member.status, 200);
  assert.equal(member.data.role, 'editor');

  const stillOut = await api(`/api/projects/${sharedProject}`, { token: carol.token });
  assert.equal(stillOut.status, 404);
});

test('共享项目里的私人待办，别人看不到', async () => {
  const detail = await api(`/api/projects/${sharedProject}`, { token: alice.token });
  const stageId = detail.data.stages[0].id;

  const pub = await api(`/api/projects/${sharedProject}/stages/${stageId}/tasks`, {
    method: 'POST',
    token: alice.token,
    body: { title: '公开待办：确认采购数量' },
  });
  assert.equal(pub.status, 201);

  const priv = await api(`/api/projects/${sharedProject}/stages/${stageId}/tasks`, {
    method: 'POST',
    token: alice.token,
    body: { title: '我的私事：顺便给自己买显示器', visibility: 'private' },
  });
  assert.equal(priv.status, 201);

  const asBob = await api(`/api/projects/${sharedProject}`, { token: bob.token });
  const titles = asBob.data.stages.flatMap((s: any) => s.tasks.map((t: any) => t.title));
  assert.ok(titles.includes('公开待办：确认采购数量'));
  assert.ok(!titles.includes('我的私事：顺便给自己买显示器'));

  const asAlice = await api(`/api/projects/${sharedProject}`, { token: alice.token });
  const aliceTitles = asAlice.data.stages.flatMap((s: any) => s.tasks.map((t: any) => t.title));
  assert.ok(aliceTitles.includes('我的私事：顺便给自己买显示器'));
});

test('只读成员不能修改项目', async () => {
  await api(`/api/projects/${sharedProject}/members`, {
    method: 'POST',
    token: alice.token,
    body: { email: 'carol@test.local', role: 'viewer' },
  });

  const detail = await api(`/api/projects/${sharedProject}`, { token: carol.token });
  assert.equal(detail.status, 200);
  assert.equal(detail.data.canEdit, false);

  const edit = await api(`/api/projects/${sharedProject}/stages/${detail.data.stages[0].id}`, {
    method: 'PATCH',
    token: carol.token,
    body: { title: '我改一下' },
  });
  assert.equal(edit.status, 403);
});

test('完成阶段后自动推进到下一阶段', async () => {
  const detail = await api(`/api/projects/${sharedProject}`, { token: alice.token });
  const [first, second] = detail.data.stages;

  const done = await api(`/api/projects/${sharedProject}/stages/${first.id}`, {
    method: 'PATCH',
    token: alice.token,
    body: { status: 'done' },
  });
  assert.equal(done.status, 200);
  assert.equal(done.data.stages[0].status, 'done');
  assert.equal(done.data.stages[1].id, second.id);
  assert.equal(done.data.stages[1].status, 'active');
});

test('AI 重新拆解流程', async () => {
  const res = await api(`/api/projects/${sharedProject}/ai/replan`, {
    method: 'POST',
    token: alice.token,
    body: { instruction: '时间紧，简化一下流程' },
  });
  assert.equal(res.status, 200);
  assert.ok(res.data.changes.length > 0, JSON.stringify(res.data));
  assert.equal(res.data.source, 'rules');
});

test('相互提醒与交接', async () => {
  const nudge = await api(`/api/projects/${sharedProject}/nudges`, {
    method: 'POST',
    token: bob.token,
    body: { toUserId: alice.id, message: '报价单今天能出吗？' },
  });
  assert.equal(nudge.status, 201);

  const inbox = await api('/api/inbox', { token: alice.token });
  assert.ok(inbox.data.nudges.some((n: any) => n.message === '报价单今天能出吗？'));

  const ack = await api(`/api/nudges/${inbox.data.nudges[0].id}/ack`, { method: 'POST', token: alice.token });
  assert.equal(ack.status, 200);

  const handover = await api(`/api/projects/${sharedProject}/handovers`, {
    method: 'POST',
    token: alice.token,
    body: { toUserId: bob.id, summary: '供应商已初筛完，剩 3 家待评审', nextSteps: '本周内完成比价' },
  });
  assert.equal(handover.status, 201);

  const bobInbox = await api('/api/inbox', { token: bob.token });
  const pending = bobInbox.data.handovers.find((h: any) => h.status === 'pending');
  assert.ok(pending);

  const respond = await api(`/api/handovers/${pending.id}/respond`, {
    method: 'POST',
    token: bob.token,
    body: { accept: true },
  });
  assert.equal(respond.status, 200);
});

test('到点提醒会触发', async () => {
  const created = await api('/api/reminders', {
    method: 'POST',
    token: alice.token,
    body: { message: '该跟催报价了', remindAt: new Date(Date.now() - 1000).toISOString(), projectId: sharedProject },
  });
  assert.equal(created.status, 201);

  const tick = await runTick();
  assert.ok(tick.reminders >= 1);

  const inbox = await api('/api/inbox', { token: alice.token });
  assert.ok(inbox.data.reminders.some((r: any) => r.message === '该跟催报价了' && r.status === 'sent'));
});

test('AI 会主动跟进长时间没动静的项目', async () => {
  const tick = await runTick();
  assert.ok(tick.followUps >= 1, JSON.stringify(tick));

  const inbox = await api('/api/inbox', { token: alice.token });
  assert.ok(inbox.data.nudges.some((n: any) => n.kind === 'ai'));
});

test('语音指令：设提醒、查进展', async () => {
  const reminder = await api('/api/voice/command', {
    method: 'POST',
    token: alice.token,
    body: { text: '10分钟后提醒我给供应商打电话' },
  });
  assert.equal(reminder.status, 200);
  assert.equal(reminder.data.action.type, 'create_reminder');
  assert.ok(reminder.data.reply.includes('提醒你'));

  const progress = await api('/api/voice/command', {
    method: 'POST',
    token: alice.token,
    body: { text: '采购项目进展怎么样' },
  });
  assert.equal(progress.data.action.type, 'progress');
  assert.ok(progress.data.reply.includes('采购'), progress.data.reply);
});

test('语音指令：催人', async () => {
  const res = await api('/api/voice/command', {
    method: 'POST',
    token: alice.token,
    body: { text: '催一下 bob 交报价单' },
  });
  assert.equal(res.data.action.type, 'nudge');
  assert.ok(res.data.reply.includes('bob'), res.data.reply);

  const inbox = await api('/api/inbox', { token: bob.token });
  assert.ok(inbox.data.nudges.some((n: any) => n.message.includes('报价单')));
});

test('手机端可以拉取待播报的提醒', async () => {
  const poll = await api('/api/companion/poll', { token: alice.token });
  assert.equal(poll.status, 200);
  assert.ok(poll.data.items.length > 0);

  const reminderIds = poll.data.items.filter((i: any) => i.kind === 'reminder').map((i: any) => i.id);
  const nudgeIds = poll.data.items.filter((i: any) => i.kind === 'nudge').map((i: any) => i.id);
  const ack = await api('/api/companion/ack', {
    method: 'POST',
    token: alice.token,
    body: { reminderIds, nudgeIds },
  });
  assert.equal(ack.status, 200);

  const after = await api('/api/companion/poll', { token: alice.token });
  assert.ok(after.data.items.length < poll.data.items.length);
});

test('未登录不能访问', async () => {
  const res = await api('/api/projects');
  assert.equal(res.status, 401);
});

test('参与人实时收到项目变化', async () => {
  const { WebSocket } = await import('ws');
  const socket = new WebSocket(`${base.replace('http', 'ws')}/ws?token=${bob.token}`);
  const received: string[] = [];
  await new Promise<void>((resolve, reject) => {
    socket.on('open', () => resolve());
    socket.on('error', reject);
  });
  socket.on('message', (data) => received.push(JSON.parse(data.toString()).type));

  const detail = await api(`/api/projects/${sharedProject}`, { token: alice.token });
  const stage = detail.data.stages[0];
  await api(`/api/projects/${sharedProject}/stages/${stage.id}/tasks`, {
    method: 'POST',
    token: alice.token,
    body: { title: '实时同步测试待办' },
  });

  await new Promise((resolve) => setTimeout(resolve, 300));
  socket.close();
  assert.ok(received.includes('project_changed'), received.join(','));
});

test('邀请还没注册的人，对方注册后自动进项目', async () => {
  const inviteEmail = `later${Date.now()}@test.local`;
  const created = await api('/api/projects', {
    method: 'POST',
    token: alice.token,
    body: { goal: '组织一次团队建设活动', visibility: 'shared' },
  });
  assert.equal(created.status, 201);

  const invited = await api(`/api/projects/${created.data.id}/members`, {
    method: 'POST',
    token: alice.token,
    body: { email: inviteEmail, role: 'editor' },
  });
  assert.equal(invited.status, 201);
  assert.equal(invited.data.invites.length, 1);

  const registered = await api('/api/auth/register', {
    method: 'POST',
    body: { email: inviteEmail, name: '后加入的人', password: 'password123' },
  });
  assert.equal(registered.status, 201);

  const detail = await api(`/api/projects/${created.data.id}`, { token: registered.data.token });
  assert.equal(detail.status, 200);
  assert.equal(detail.data.role, 'editor');
});
