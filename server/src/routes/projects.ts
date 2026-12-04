import { Router } from 'express';
import { advise, planGoal, replan } from '../ai/index.js';
import { all, get, now, run, uid } from '../db.js';
import { access, canEdit, projectAudience, type Role } from '../permissions.js';
import { sendToProject, sendToUser } from '../realtime.js';
import { applyReplan, buildSnapshot, createProject, logEvent, progressOf, projectDetail, touchProject } from '../service.js';
import { bad, isoOrNull, text } from './util.js';

export const projectsRouter = Router();

const notify = (userId: string, payload: Record<string, unknown>) => sendToUser(userId, 'notification', payload);
const broadcast = (projectId: string, kind: string) => sendToProject(projectId, 'project_changed', { projectId, kind });

function withAccess(req: any, res: any, needEdit = false): { project: any; role: Role } | null {
  const found = access(req.params.id, req.user.id);
  if (!found) {
    res.status(404).json({ error: '项目不存在，或你没有权限查看' });
    return null;
  }
  if (needEdit && !canEdit(found.role)) {
    res.status(403).json({ error: '只有负责人和编辑者可以修改' });
    return null;
  }
  return found;
}

projectsRouter.get('/', (req, res) => {
  const userId = req.user!.id;
  const rows = all(
    `SELECT p.*, u.name AS owner_name FROM projects p JOIN users u ON u.id = p.owner_id
     WHERE p.owner_id = ?
        OR (p.visibility = 'shared' AND p.id IN (SELECT project_id FROM project_members WHERE user_id = ?))
     ORDER BY p.updated_at DESC`,
    userId,
    userId,
  );

  const projects = rows.map((p: any) => {
    const current = get(
      "SELECT title FROM stages WHERE project_id = ? AND status != 'done' ORDER BY idx LIMIT 1",
      p.id,
    );
    return { ...p, progress: progressOf(p.id), currentStage: current?.title ?? null };
  });

  res.json({
    projects,
    private: projects.filter((p: any) => p.owner_id === userId && p.visibility === 'private'),
    shared: projects.filter((p: any) => p.visibility === 'shared'),
  });
});

projectsRouter.post('/decompose', async (req, res) => {
  const goal = text(req.body?.goal, 300);
  if (!goal) return bad(res, '请先描述你要做的事');
  const plan = await planGoal(goal, text(req.body?.context, 1000), isoOrNull(req.body?.deadline));
  res.json({ plan });
});

projectsRouter.post('/', async (req, res) => {
  const goal = text(req.body?.goal, 300);
  if (!goal) return bad(res, '请先描述你要做的事');

  const visibility = req.body?.visibility === 'shared' ? 'shared' : 'private';
  const title = text(req.body?.title, 80) || goal.slice(0, 40);
  const description = text(req.body?.description, 1000);
  const deadline = isoOrNull(req.body?.deadline);

  const provided = req.body?.plan;
  const plan =
    provided && Array.isArray(provided.stages) && provided.stages.length
      ? { ...provided, source: provided.source ?? 'llm' }
      : await planGoal(goal, description, deadline);

  const id = createProject({ ownerId: req.user!.id, title, goal, description, visibility, deadline, plan });
  res.status(201).json({ id, plan, detail: projectDetail(id, req.user!.id, 'owner') });
});

projectsRouter.get('/:id', (req, res) => {
  const found = withAccess(req, res);
  if (!found) return;
  res.json(projectDetail(found.project.id, req.user!.id, found.role));
});

projectsRouter.patch('/:id', (req, res) => {
  const found = withAccess(req, res, true);
  if (!found) return;
  const p = found.project;

  const title = text(req.body?.title, 80) || p.title;
  const goal = text(req.body?.goal, 300) || p.goal;
  const description = req.body?.description === undefined ? p.description : text(req.body.description, 1000);
  const visibility = req.body?.visibility === 'shared' || req.body?.visibility === 'private' ? req.body.visibility : p.visibility;
  const status = ['active', 'paused', 'done'].includes(req.body?.status) ? req.body.status : p.status;
  const deadline = req.body?.deadline === undefined ? p.deadline : isoOrNull(req.body.deadline);
  const aiFollowup = req.body?.aiFollowup === undefined ? p.ai_followup : req.body.aiFollowup ? 1 : 0;

  run(
    'UPDATE projects SET title=?, goal=?, description=?, visibility=?, status=?, deadline=?, ai_followup=?, updated_at=? WHERE id=?',
    title,
    goal,
    description,
    visibility,
    status,
    deadline,
    aiFollowup,
    now(),
    p.id,
  );
  logEvent(p.id, req.user!.id, 'project_updated', { title, visibility, status });
  broadcast(p.id, 'project');
  res.json(projectDetail(p.id, req.user!.id, found.role));
});

projectsRouter.delete('/:id', (req, res) => {
  const found = withAccess(req, res);
  if (!found) return;
  if (found.role !== 'owner') return res.status(403).json({ error: '只有创建者可以删除项目' });
  run('DELETE FROM projects WHERE id = ?', found.project.id);
  res.json({ ok: true });
});

projectsRouter.post('/:id/members', (req, res) => {
  const found = withAccess(req, res);
  if (!found) return;
  if (found.role !== 'owner') return res.status(403).json({ error: '只有创建者可以添加参与人' });
  if (found.project.visibility !== 'shared') return bad(res, '私人项目不能添加参与人，请先改成共享项目');

  const email = text(req.body?.email, 120).toLowerCase();
  const role = req.body?.role === 'viewer' ? 'viewer' : 'editor';
  const user = get('SELECT id, name, email FROM users WHERE email = ?', email);
  if (!user) {
    run(
      `INSERT INTO project_invites (id, project_id, email, role, created_at) VALUES (?,?,?,?,?)
       ON CONFLICT(project_id, email) DO UPDATE SET role = excluded.role`,
      uid(),
      found.project.id,
      email,
      role,
      now(),
    );
    logEvent(found.project.id, req.user!.id, 'invite_sent', { email, role });
    broadcast(found.project.id, 'members');
    return res.status(201).json(projectDetail(found.project.id, req.user!.id, found.role));
  }
  if (user.id === found.project.owner_id) return bad(res, '创建者已经在项目里了');

  run(
    `INSERT INTO project_members (project_id, user_id, role, joined_at) VALUES (?,?,?,?)
     ON CONFLICT(project_id, user_id) DO UPDATE SET role = excluded.role`,
    found.project.id,
    user.id,
    role,
    now(),
  );
  logEvent(found.project.id, req.user!.id, 'member_added', { name: user.name, role });
  notify(user.id, {
    kind: 'invite',
    title: `${req.user!.name} 邀请你参与项目`,
    body: found.project.title,
    projectId: found.project.id,
  });
  broadcast(found.project.id, 'members');
  res.status(201).json(projectDetail(found.project.id, req.user!.id, found.role));
});

projectsRouter.delete('/:id/members/:userId', (req, res) => {
  const found = withAccess(req, res);
  if (!found) return;
  if (found.role !== 'owner') return res.status(403).json({ error: '只有创建者可以移除参与人' });
  if (req.params.userId === found.project.owner_id) return bad(res, '不能移除创建者');

  const user = get('SELECT id, name FROM users WHERE id = ?', req.params.userId);
  run('DELETE FROM project_members WHERE project_id = ? AND user_id = ?', found.project.id, req.params.userId);
  if (user) logEvent(found.project.id, req.user!.id, 'member_removed', { name: user.name });
  broadcast(found.project.id, 'members');
  res.json({ ok: true });
});

projectsRouter.delete('/:id/invites/:inviteId', (req, res) => {
  const found = withAccess(req, res);
  if (!found) return;
  if (found.role !== 'owner') return res.status(403).json({ error: '只有创建者可以撤销邀请' });
  run('DELETE FROM project_invites WHERE id = ? AND project_id = ?', req.params.inviteId, found.project.id);
  broadcast(found.project.id, 'members');
  res.json({ ok: true });
});

projectsRouter.post('/:id/stages', (req, res) => {
  const found = withAccess(req, res, true);
  if (!found) return;
  const title = text(req.body?.title, 40);
  if (!title) return bad(res, '阶段名称不能为空');

  const tasks = Array.isArray(req.body?.tasks)
    ? req.body.tasks.map((t: unknown) => text(t, 60)).filter(Boolean).slice(0, 6)
    : [];
  const changes = applyReplan(
    found.project.id,
    [{ op: 'add', title, goal: text(req.body?.goal, 120), tasks, afterId: text(req.body?.afterId, 60) || undefined }],
    req.user!.id,
  );
  broadcast(found.project.id, 'stages');
  res.status(201).json({ changes, detail: projectDetail(found.project.id, req.user!.id, found.role) });
});

projectsRouter.patch('/:id/stages/:stageId', (req, res) => {
  const found = withAccess(req, res, true);
  if (!found) return;
  const stage = get('SELECT * FROM stages WHERE id = ? AND project_id = ?', req.params.stageId, found.project.id);
  if (!stage) return res.status(404).json({ error: '阶段不存在' });

  const status = ['pending', 'active', 'blocked', 'done'].includes(req.body?.status) ? req.body.status : stage.status;
  const title = text(req.body?.title, 40) || stage.title;
  const goal = req.body?.goal === undefined ? stage.goal : text(req.body.goal, 120);
  const dueAt = req.body?.dueAt === undefined ? stage.due_at : isoOrNull(req.body.dueAt);
  const assigneeId = req.body?.assigneeId === undefined ? stage.assignee_id : req.body.assigneeId || null;
  const aiNote = req.body?.aiNote === undefined ? stage.ai_note : text(req.body.aiNote, 500);

  run(
    'UPDATE stages SET title=?, goal=?, status=?, due_at=?, assignee_id=?, ai_note=?, updated_at=? WHERE id=?',
    title,
    goal,
    status,
    dueAt,
    assigneeId,
    aiNote,
    now(),
    stage.id,
  );

  if (status === 'done' && stage.status !== 'done') {
    const next = get(
      "SELECT id, title FROM stages WHERE project_id = ? AND status = 'pending' ORDER BY idx LIMIT 1",
      found.project.id,
    );
    if (next) run("UPDATE stages SET status = 'active', updated_at = ? WHERE id = ?", now(), next.id);
  }

  if (assigneeId && assigneeId !== stage.assignee_id && assigneeId !== req.user!.id) {
    notify(assigneeId, {
      kind: 'assign',
      title: `${req.user!.name} 把阶段交给你`,
      body: `${found.project.title} · ${title}`,
      projectId: found.project.id,
    });
  }

  logEvent(found.project.id, req.user!.id, 'stage_updated', { title, status });
  touchProject(found.project.id);
  broadcast(found.project.id, 'stages');
  res.json(projectDetail(found.project.id, req.user!.id, found.role));
});

projectsRouter.delete('/:id/stages/:stageId', (req, res) => {
  const found = withAccess(req, res, true);
  if (!found) return;
  const stage = get('SELECT * FROM stages WHERE id = ? AND project_id = ?', req.params.stageId, found.project.id);
  if (!stage) return res.status(404).json({ error: '阶段不存在' });

  run('DELETE FROM stages WHERE id = ?', stage.id);
  logEvent(found.project.id, req.user!.id, 'stage_removed', { title: stage.title });
  touchProject(found.project.id);
  broadcast(found.project.id, 'stages');
  res.json({ ok: true });
});

projectsRouter.post('/:id/stages/:stageId/tasks', (req, res) => {
  const found = withAccess(req, res, true);
  if (!found) return;
  const stage = get('SELECT * FROM stages WHERE id = ? AND project_id = ?', req.params.stageId, found.project.id);
  if (!stage) return res.status(404).json({ error: '阶段不存在' });

  const title = text(req.body?.title, 80);
  if (!title) return bad(res, '待办内容不能为空');

  const visibility = req.body?.visibility === 'private' ? 'private' : 'project';
  const assigneeId = text(req.body?.assigneeId, 60) || null;
  const dueAt = isoOrNull(req.body?.dueAt);
  const id = uid();
  const ts = now();

  run(
    'INSERT INTO tasks (id, project_id, stage_id, title, status, assignee_id, due_at, visibility, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    id,
    found.project.id,
    stage.id,
    title,
    'todo',
    assigneeId,
    dueAt,
    visibility,
    req.user!.id,
    ts,
    ts,
  );

  if (visibility === 'private') {
    logEvent(found.project.id, req.user!.id, 'private_task_added', { title }, true);
  } else {
    logEvent(found.project.id, req.user!.id, 'task_added', { title, stage: stage.title });
    if (assigneeId && assigneeId !== req.user!.id) {
      notify(assigneeId, {
        kind: 'assign',
        title: `${req.user!.name} 给你派了待办`,
        body: `${found.project.title} · ${title}`,
        projectId: found.project.id,
      });
    }
  }

  if (assigneeId && dueAt) {
    run(
      'INSERT INTO reminders (id, user_id, project_id, stage_id, task_id, message, remind_at, status, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      uid(),
      assigneeId,
      found.project.id,
      stage.id,
      id,
      `待办到期：${title}`,
      dueAt,
      'pending',
      req.user!.id,
      ts,
    );
  }

  touchProject(found.project.id);
  broadcast(found.project.id, 'tasks');
  res.status(201).json(projectDetail(found.project.id, req.user!.id, found.role));
});

projectsRouter.patch('/:id/tasks/:taskId', (req, res) => {
  const found = withAccess(req, res);
  if (!found) return;
  const task = get('SELECT * FROM tasks WHERE id = ? AND project_id = ?', req.params.taskId, found.project.id);
  if (!task) return res.status(404).json({ error: '待办不存在' });

  const userId = req.user!.id;
  const mayChange = canEdit(found.role) || task.created_by === userId || task.assignee_id === userId;
  if (!mayChange) return res.status(403).json({ error: '这条待办不属于你' });

  const status = ['todo', 'doing', 'done'].includes(req.body?.status) ? req.body.status : task.status;
  const title = text(req.body?.title, 80) || task.title;
  const dueAt = req.body?.dueAt === undefined ? task.due_at : isoOrNull(req.body.dueAt);
  const assigneeId = req.body?.assigneeId === undefined ? task.assignee_id : req.body.assigneeId || null;
  const visibility = req.body?.visibility === 'private' || req.body?.visibility === 'project' ? req.body.visibility : task.visibility;

  run(
    'UPDATE tasks SET title=?, status=?, assignee_id=?, due_at=?, visibility=?, updated_at=? WHERE id=?',
    title,
    status,
    assigneeId,
    dueAt,
    visibility,
    now(),
    task.id,
  );

  logEvent(
    found.project.id,
    userId,
    status === 'done' && task.status !== 'done' ? 'task_done' : 'task_updated',
    { title, status },
    visibility === 'private',
  );

  if (assigneeId && assigneeId !== task.assignee_id && assigneeId !== userId) {
    notify(assigneeId, {
      kind: 'assign',
      title: `${req.user!.name} 把待办交给你`,
      body: `${found.project.title} · ${title}`,
      projectId: found.project.id,
    });
  }

  touchProject(found.project.id);
  broadcast(found.project.id, 'tasks');
  res.json(projectDetail(found.project.id, userId, found.role));
});

projectsRouter.delete('/:id/tasks/:taskId', (req, res) => {
  const found = withAccess(req, res);
  if (!found) return;
  const task = get('SELECT * FROM tasks WHERE id = ? AND project_id = ?', req.params.taskId, found.project.id);
  if (!task) return res.status(404).json({ error: '待办不存在' });
  if (!canEdit(found.role) && task.created_by !== req.user!.id) return res.status(403).json({ error: '无权删除这条待办' });

  run('DELETE FROM tasks WHERE id = ?', task.id);
  logEvent(found.project.id, req.user!.id, 'task_removed', { title: task.title }, task.visibility === 'private');
  touchProject(found.project.id);
  broadcast(found.project.id, 'tasks');
  res.json({ ok: true });
});

projectsRouter.post('/:id/notes', (req, res) => {
  const found = withAccess(req, res);
  if (!found) return;
  const body = text(req.body?.body, 2000);
  if (!body) return bad(res, '内容不能为空');

  const visibility = req.body?.visibility === 'private' ? 'private' : 'project';
  const stageId = text(req.body?.stageId, 60) || null;
  run(
    'INSERT INTO notes (id, project_id, stage_id, author_id, body, visibility, created_at) VALUES (?,?,?,?,?,?,?)',
    uid(),
    found.project.id,
    stageId,
    req.user!.id,
    body,
    visibility,
    now(),
  );
  logEvent(found.project.id, req.user!.id, 'note_added', { preview: body.slice(0, 30) }, visibility === 'private');
  touchProject(found.project.id);
  broadcast(found.project.id, 'notes');
  res.status(201).json(projectDetail(found.project.id, req.user!.id, found.role));
});

projectsRouter.post('/:id/ai/replan', async (req, res) => {
  const found = withAccess(req, res, true);
  if (!found) return;
  const instruction = text(req.body?.instruction, 300);
  if (!instruction) return bad(res, '请说明想怎么调整');

  const snapshot = buildSnapshot(found.project.id, req.user!.id);
  const result = await replan(snapshot, instruction);
  const changes = applyReplan(found.project.id, result.ops, req.user!.id);
  broadcast(found.project.id, 'stages');
  res.json({
    summary: result.summary,
    source: result.source,
    changes,
    detail: projectDetail(found.project.id, req.user!.id, found.role),
  });
});

projectsRouter.post('/:id/ai/advise', async (req, res) => {
  const found = withAccess(req, res);
  if (!found) return;
  const advice = await advise(buildSnapshot(found.project.id, req.user!.id));
  res.json({ advice });
});

projectsRouter.post('/:id/nudges', (req, res) => {
  const found = withAccess(req, res);
  if (!found) return;
  const toUser = text(req.body?.toUserId, 60);
  const message = text(req.body?.message, 300);
  if (!toUser || !message) return bad(res, '请选择要提醒的人并写上内容');
  if (!projectAudience(found.project.id).includes(toUser)) return bad(res, '对方不在这个项目里');

  run(
    'INSERT INTO nudges (id, project_id, from_user, to_user, kind, message, status, created_at) VALUES (?,?,?,?,?,?,?,?)',
    uid(),
    found.project.id,
    req.user!.id,
    toUser,
    'remind',
    message,
    'pending',
    now(),
  );
  logEvent(found.project.id, req.user!.id, 'nudge_sent', { to: toUser, message });
  notify(toUser, {
    kind: 'nudge',
    title: `${req.user!.name} 提醒你`,
    body: `${found.project.title} · ${message}`,
    projectId: found.project.id,
  });
  broadcast(found.project.id, 'nudges');
  res.status(201).json({ ok: true });
});

projectsRouter.post('/:id/handovers', (req, res) => {
  const found = withAccess(req, res, true);
  if (!found) return;
  const toUser = text(req.body?.toUserId, 60);
  const summary = text(req.body?.summary, 1000);
  if (!toUser || !summary) return bad(res, '请选择交接对象并填写交接说明');
  if (!projectAudience(found.project.id).includes(toUser)) return bad(res, '对方不在这个项目里');

  run(
    'INSERT INTO handovers (id, project_id, stage_id, from_user, to_user, summary, next_steps, status, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    uid(),
    found.project.id,
    text(req.body?.stageId, 60) || null,
    req.user!.id,
    toUser,
    summary,
    text(req.body?.nextSteps, 1000),
    'pending',
    now(),
  );
  logEvent(found.project.id, req.user!.id, 'handover_created', { to: toUser, summary: summary.slice(0, 40) });
  notify(toUser, {
    kind: 'handover',
    title: `${req.user!.name} 想把工作交接给你`,
    body: `${found.project.title} · ${summary.slice(0, 40)}`,
    projectId: found.project.id,
  });
  broadcast(found.project.id, 'handovers');
  res.status(201).json({ ok: true });
});
