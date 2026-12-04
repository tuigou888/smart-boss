import { Router } from 'express';
import { advise, interpretVoice, planGoal } from '../ai/index.js';
import { formatWhen } from '../ai/voice.js';
import { all, get, now, run, uid } from '../db.js';
import { access, canEdit, itemVisible } from '../permissions.js';
import { sendToProject, sendToUser } from '../realtime.js';
import { buildSnapshot, createProject, logEvent, progressOf, touchProject } from '../service.js';
import { bad, text } from './util.js';

export const voiceRouter = Router();

const normalize = (value: string) => value.replace(/[\s，,。.？?！!、]/g, '');
const FILLER = /(项目|进展|进度|怎么样|到哪了|什么情况|状态|汇报|事情|任务|流程|计划|现在|目前|我们|帮我|请|把|给|关于|一下|的|了|呢|啊|吧|我)/g;
const stripFillers = (value: string) => normalize(value).replace(FILLER, '');

function scoreMatch(haystack: string, query: string): number {
  const h = normalize(haystack);
  const q = normalize(query);
  if (!h || !q) return 0;
  if (q.includes(h) || h.includes(q)) return 100;
  let score = 0;
  for (let i = 0; i + 2 <= h.length; i++) {
    if (q.includes(h.slice(i, i + 2))) score += 1;
  }
  return score;
}

function visibleProjects(userId: string) {
  return all(
    `SELECT * FROM projects WHERE owner_id = ?
       OR (visibility = 'shared' AND id IN (SELECT project_id FROM project_members WHERE user_id = ?))
     ORDER BY updated_at DESC`,
    userId,
    userId,
  );
}

function audienceUsers(projectId: string): { id: string; name: string }[] {
  return all(
    `SELECT u.id, u.name FROM users u WHERE u.id IN (
       SELECT owner_id FROM projects WHERE id = ?
       UNION SELECT user_id FROM project_members WHERE project_id = ?)`,
    projectId,
    projectId,
  );
}

function findProject(userId: string, query: string) {
  const candidates = [normalize(query), stripFillers(query)].filter(Boolean);
  let best: any = null;
  let bestScore = 0;
  for (const p of visibleProjects(userId)) {
    for (const q of candidates) {
      const score = Math.max(scoreMatch(p.title, q), scoreMatch(p.goal, q));
      if (score > bestScore) {
        best = p;
        bestScore = score;
      }
    }
  }
  return bestScore >= 2 ? best : null;
}

/** Looks for the person among everyone who shares a project with the speaker. */
function findPerson(userId: string, name: string) {
  const pool = new Map<string, { id: string; name: string }>();
  for (const p of visibleProjects(userId)) {
    for (const u of audienceUsers(p.id)) {
      if (u.id !== userId) pool.set(u.id, u);
    }
  }

  let best: { id: string; name: string } | null = null;
  let bestScore = 0;
  for (const u of pool.values()) {
    const score = Math.max(scoreMatch(u.name, name), scoreMatch(u.name, stripFillers(name)));
    if (score > bestScore) {
      best = u;
      bestScore = score;
    }
  }
  return bestScore >= 2 ? best : null;
}

function projectWithPerson(userId: string, personId: string) {
  return visibleProjects(userId).find((p: any) => audienceUsers(p.id).some((u) => u.id === personId)) ?? null;
}

function resolveTarget(userId: string, projectQuery: string, toName: string) {
  const person = findPerson(userId, toName);
  let project = findProject(userId, projectQuery);
  if (person && (!project || !audienceUsers(project.id).some((u) => u.id === person.id))) {
    project = projectWithPerson(userId, person.id);
  }
  return { person, project };
}

function findTask(userId: string, query: string) {
  const rows = all(
    `SELECT t.*, p.title AS project_title FROM tasks t JOIN projects p ON p.id = t.project_id
     WHERE t.status != 'done'
       AND (p.owner_id = ? OR (p.visibility = 'shared' AND p.id IN (SELECT project_id FROM project_members WHERE user_id = ?)))`,
    userId,
    userId,
  ).filter((t: any) => itemVisible(t, userId));

  let best: any = null;
  let bestScore = 0;
  for (const t of rows) {
    const score = Math.max(scoreMatch(t.title, query), scoreMatch(t.title, stripFillers(query)));
    if (score > bestScore) {
      best = t;
      bestScore = score;
    }
  }
  return bestScore >= 2 ? best : null;
}

voiceRouter.post('/voice/command', async (req, res) => {
  const userId = req.user!.id;
  const input = text(req.body?.text, 300);
  if (!input) return bad(res, '没听清，请再说一遍');

  const projects = visibleProjects(userId);
  const contacts = [...new Set(projects.flatMap((p: any) => audienceUsers(p.id).filter((u) => u.id !== userId).map((u) => u.name)))];

  const interpreted = await interpretVoice(input, {
    now: new Date().toISOString(),
    projects: projects.map((p: any) => p.title),
    contacts,
  });
  const { action } = interpreted;
  let reply = interpreted.reply;
  let result: unknown = null;

  if (action.type === 'create_reminder') {
    const id = uid();
    run(
      'INSERT INTO reminders (id, user_id, message, remind_at, status, created_by, created_at) VALUES (?,?,?,?,?,?,?)',
      id,
      userId,
      action.message,
      action.remindAt,
      'pending',
      userId,
      now(),
    );
    result = { id };
    reply = `好，${formatWhen(action.remindAt)}提醒你：${action.message}`;
  } else if (action.type === 'progress') {
    const project = findProject(userId, action.projectQuery);
    if (!project) {
      reply = '没找到对应的项目，你可以说项目名字的一部分。';
    } else {
      const advice = await advise(buildSnapshot(project.id, userId));
      const p = progressOf(project.id);
      reply = `「${project.title}」进度 ${p.percent}%，已完成 ${p.doneStages}/${p.totalStages} 个阶段。${advice.message}`;
      result = { projectId: project.id, advice, progress: p };
    }
  } else if (action.type === 'nudge') {
    const { person, project } = resolveTarget(userId, action.projectQuery, action.toName);
    if (!project || !person) {
      reply = person ? `没找到你和${person.name}共同参与的项目。` : `没找到${action.toName || '这个人'}，确认一下名字？`;
    } else {
      run(
        'INSERT INTO nudges (id, project_id, from_user, to_user, kind, message, status, created_at) VALUES (?,?,?,?,?,?,?,?)',
        uid(),
        project.id,
        userId,
        person.id,
        'remind',
        action.message,
        'pending',
        now(),
      );
      logEvent(project.id, userId, 'nudge_sent', { to: person.id, message: action.message });
      sendToUser(person.id, 'notification', {
        kind: 'nudge',
        title: `${req.user!.name} 提醒你`,
        body: `${project.title} · ${action.message}`,
        projectId: project.id,
      });
      sendToProject(project.id, 'project_changed', { projectId: project.id, kind: 'nudges' });
      reply = `已经提醒${person.name}了。`;
      result = { projectId: project.id, toUserId: person.id };
    }
  } else if (action.type === 'handover') {
    const { person, project } = resolveTarget(userId, action.projectQuery, action.toName);
    const found = project ? access(project.id, userId) : null;
    if (!project || !person || !found) {
      reply = person ? `没找到你和${person.name}共同参与的项目。` : `没找到${action.toName || '这个人'}，确认一下名字？`;
    } else if (!canEdit(found.role)) {
      reply = '你在这个项目里只有查看权限，不能发起交接。';
    } else {
      run(
        'INSERT INTO handovers (id, project_id, from_user, to_user, summary, next_steps, status, created_at) VALUES (?,?,?,?,?,?,?,?)',
        uid(),
        project.id,
        userId,
        person.id,
        action.summary,
        action.nextSteps,
        'pending',
        now(),
      );
      logEvent(project.id, userId, 'handover_created', { to: person.id, summary: action.summary.slice(0, 40) });
      sendToUser(person.id, 'notification', {
        kind: 'handover',
        title: `${req.user!.name} 想把工作交接给你`,
        body: `${project.title} · ${action.summary.slice(0, 40)}`,
        projectId: project.id,
      });
      sendToProject(project.id, 'project_changed', { projectId: project.id, kind: 'handovers' });
      reply = `已把这件事交接给${person.name}，等他确认。`;
      result = { projectId: project.id, toUserId: person.id };
    }
  } else if (action.type === 'create_project') {
    const plan = await planGoal(action.goal);
    const id = createProject({
      ownerId: userId,
      title: action.goal.slice(0, 40),
      goal: action.goal,
      visibility: action.visibility,
      plan,
    });
    reply = `已经帮你把「${action.goal}」拆成 ${plan.stages.length} 个阶段，第一步是「${plan.stages[0]?.title}」。`;
    result = { projectId: id, plan };
  } else if (action.type === 'complete_task') {
    const task = findTask(userId, action.taskQuery);
    if (!task) {
      reply = '没找到对应的待办，你说清楚一点我再试。';
    } else {
      run("UPDATE tasks SET status = 'done', updated_at = ? WHERE id = ?", now(), task.id);
      logEvent(task.project_id, userId, 'task_done', { title: task.title }, task.visibility === 'private');
      touchProject(task.project_id);
      sendToProject(task.project_id, 'project_changed', { projectId: task.project_id, kind: 'tasks' });
      reply = `好，「${task.title}」标记完成。`;
      result = { taskId: task.id, projectId: task.project_id };
    }
  }

  res.json({ reply, action, result, source: interpreted.source });
});

/** Polled by the Android wake service so reminders can be spoken while the screen is off. */
voiceRouter.get('/companion/poll', (req, res) => {
  const userId = req.user!.id;
  const reminders = all(
    `SELECT id, message, remind_at FROM reminders WHERE user_id = ? AND status = 'sent' AND spoken = 0 ORDER BY remind_at`,
    userId,
  );
  const nudges = all(
    `SELECT n.id, n.message, u.name AS from_name, p.title AS project_title FROM nudges n
     JOIN users u ON u.id = n.from_user JOIN projects p ON p.id = n.project_id
     WHERE n.to_user = ? AND n.status = 'pending' ORDER BY n.created_at`,
    userId,
  );
  res.json({
    items: [
      ...reminders.map((r: any) => ({ id: r.id, kind: 'reminder', text: `提醒：${r.message}` })),
      ...nudges.map((n: any) => ({ id: n.id, kind: 'nudge', text: `${n.from_name}提醒你：${n.message}` })),
    ],
  });
});

voiceRouter.post('/companion/ack', (req, res) => {
  const userId = req.user!.id;
  const reminderIds = Array.isArray(req.body?.reminderIds) ? req.body.reminderIds : [];
  const nudgeIds = Array.isArray(req.body?.nudgeIds) ? req.body.nudgeIds : [];
  for (const id of reminderIds) {
    if (typeof id === 'string') run('UPDATE reminders SET spoken = 1 WHERE id = ? AND user_id = ?', id, userId);
  }
  for (const id of nudgeIds) {
    if (typeof id === 'string') run("UPDATE nudges SET status = 'ack', ack_at = ? WHERE id = ? AND to_user = ?", now(), id, userId);
  }
  res.json({ ok: true });
});
