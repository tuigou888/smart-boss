import { all, get, now, run, transaction, uid } from './db.js';
import { canEdit, eventVisible, itemVisible, type Role } from './permissions.js';
import type { Plan, ProjectSnapshot, ReplanOp } from './ai/types.js';

const DAY_MS = 86_400_000;

export function logEvent(
  projectId: string | null,
  actorId: string | null,
  type: string,
  payload: Record<string, unknown> = {},
  isPrivate = false,
) {
  run(
    'INSERT INTO events (id, project_id, actor_id, type, payload, private, created_at) VALUES (?,?,?,?,?,?,?)',
    uid(),
    projectId,
    actorId,
    type,
    JSON.stringify(payload),
    isPrivate ? 1 : 0,
    now(),
  );
}

export function touchProject(projectId: string) {
  run('UPDATE projects SET updated_at = ? WHERE id = ?', now(), projectId);
}

/** Turns pending email invitations into memberships once the person signs up. */
export function acceptInvites(email: string, userId: string): number {
  const invites = all('SELECT * FROM project_invites WHERE email = ?', email);
  for (const invite of invites) {
    run(
      'INSERT OR IGNORE INTO project_members (project_id, user_id, role, joined_at) VALUES (?,?,?,?)',
      invite.project_id,
      userId,
      invite.role,
      now(),
    );
    run('DELETE FROM project_invites WHERE id = ?', invite.id);
    logEvent(invite.project_id, userId, 'member_added', { name: email, role: invite.role });
  }
  return invites.length;
}

export function progressOf(projectId: string) {
  const stages = all('SELECT status FROM stages WHERE project_id = ?', projectId);
  const tasks = all('SELECT status FROM tasks WHERE project_id = ?', projectId);
  const doneStages = stages.filter((s: any) => s.status === 'done').length;
  const doneTasks = tasks.filter((t: any) => t.status === 'done').length;
  const total = stages.length * 2 + tasks.length;
  const percent = total === 0 ? 0 : Math.round(((doneStages * 2 + doneTasks) / total) * 100);
  return {
    doneStages,
    totalStages: stages.length,
    doneTasks,
    totalTasks: tasks.length,
    percent,
  };
}

export function visibleTasks(projectId: string, userId: string, stageId?: string) {
  const rows = stageId
    ? all('SELECT * FROM tasks WHERE project_id = ? AND stage_id = ? ORDER BY created_at', projectId, stageId)
    : all('SELECT * FROM tasks WHERE project_id = ? ORDER BY created_at', projectId);
  return rows.filter((t: any) => itemVisible(t, userId));
}

export function buildSnapshot(projectId: string, userId: string): ProjectSnapshot {
  const project = get('SELECT * FROM projects WHERE id = ?', projectId);
  const stages = all('SELECT * FROM stages WHERE project_id = ? ORDER BY idx', projectId);
  const tasks = visibleTasks(projectId, userId);
  const members = all(
    `SELECT u.name, pm.role FROM project_members pm JOIN users u ON u.id = pm.user_id WHERE pm.project_id = ?`,
    projectId,
  );
  return {
    title: project.title,
    goal: project.goal,
    description: project.description,
    deadline: project.deadline,
    updatedAt: project.updated_at,
    stages: stages.map((s: any) => ({
      id: s.id,
      title: s.title,
      goal: s.goal,
      status: s.status,
      dueAt: s.due_at,
      tasks: tasks
        .filter((t: any) => t.stage_id === s.id)
        .map((t: any) => ({ title: t.title, status: t.status, dueAt: t.due_at })),
    })),
    members: members.map((m: any) => ({ name: m.name, role: m.role })),
  };
}

export function projectDetail(projectId: string, userId: string, role: Role) {
  const project = get('SELECT * FROM projects WHERE id = ?', projectId);
  const stages = all('SELECT * FROM stages WHERE project_id = ? ORDER BY idx', projectId);
  const tasks = visibleTasks(projectId, userId);
  const notes = all(
    `SELECT n.*, u.name AS author_name FROM notes n JOIN users u ON u.id = n.author_id
     WHERE n.project_id = ? ORDER BY n.created_at DESC`,
    projectId,
  ).filter((n: any) => itemVisible(n, userId));

  const members = all(
    `SELECT u.id, u.name, u.email, pm.role, pm.joined_at FROM project_members pm
     JOIN users u ON u.id = pm.user_id WHERE pm.project_id = ? ORDER BY pm.joined_at`,
    projectId,
  );

  const events = all(
    `SELECT e.*, u.name AS actor_name FROM events e LEFT JOIN users u ON u.id = e.actor_id
     WHERE e.project_id = ? ORDER BY e.created_at DESC LIMIT 60`,
    projectId,
  )
    .filter((e: any) => eventVisible(e, userId))
    .map((e: any) => ({ ...e, payload: JSON.parse(e.payload || '{}') }));

  const nudges = all(
    `SELECT n.*, f.name AS from_name, t.name AS to_name FROM nudges n
     JOIN users f ON f.id = n.from_user JOIN users t ON t.id = n.to_user
     WHERE n.project_id = ? ORDER BY n.created_at DESC LIMIT 40`,
    projectId,
  );

  const handovers = all(
    `SELECT h.*, f.name AS from_name, t.name AS to_name FROM handovers h
     JOIN users f ON f.id = h.from_user JOIN users t ON t.id = h.to_user
     WHERE h.project_id = ? ORDER BY h.created_at DESC LIMIT 40`,
    projectId,
  );

  return {
    project,
    role,
    canEdit: canEdit(role),
    stages: stages.map((s: any) => ({ ...s, tasks: tasks.filter((t: any) => t.stage_id === s.id) })),
    members,
    invites: role === 'owner' ? all('SELECT * FROM project_invites WHERE project_id = ?', projectId) : [],
    notes,
    events,
    nudges,
    handovers,
    progress: progressOf(projectId),
  };
}

const dueFromDays = (days: number) => new Date(Date.now() + days * DAY_MS).toISOString();

function addStage(projectId: string, idx: number, stage: { title: string; goal: string; tasks: string[]; dueInDays?: number; dueAt?: string | null }) {
  const id = uid();
  const ts = now();
  const due = stage.dueAt ?? (stage.dueInDays ? dueFromDays(stage.dueInDays) : null);
  run(
    'INSERT INTO stages (id, project_id, idx, title, goal, status, due_at, ai_note, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
    id,
    projectId,
    idx,
    stage.title,
    stage.goal ?? '',
    idx === 0 ? 'active' : 'pending',
    due,
    '',
    ts,
    ts,
  );
  for (const title of stage.tasks ?? []) {
    run(
      'INSERT INTO tasks (id, project_id, stage_id, title, status, visibility, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)',
      uid(),
      projectId,
      id,
      title,
      'todo',
      'project',
      get('SELECT owner_id FROM projects WHERE id = ?', projectId).owner_id,
      ts,
      ts,
    );
  }
  return id;
}

function reindex(projectId: string) {
  const stages = all('SELECT id FROM stages WHERE project_id = ? ORDER BY idx, created_at', projectId);
  stages.forEach((s: any, i: number) => run('UPDATE stages SET idx = ? WHERE id = ?', i, s.id));
}

export function createProject(input: {
  ownerId: string;
  title: string;
  goal: string;
  description?: string;
  visibility: 'private' | 'shared';
  deadline?: string | null;
  plan?: Plan;
}) {
  const id = uid();
  const ts = now();
  transaction(() => {
    run(
      `INSERT INTO projects (id, owner_id, title, goal, description, visibility, status, deadline, ai_followup, created_at, updated_at)
       VALUES (?,?,?,?,?,?,'active',?,1,?,?)`,
      id,
      input.ownerId,
      input.title,
      input.goal,
      input.description ?? '',
      input.visibility,
      input.deadline ?? null,
      ts,
      ts,
    );
    run('INSERT INTO project_members (project_id, user_id, role, joined_at) VALUES (?,?,?,?)', id, input.ownerId, 'owner', ts);
    (input.plan?.stages ?? []).forEach((s, i) => addStage(id, i, s));
    logEvent(id, input.ownerId, 'project_created', { title: input.title, visibility: input.visibility });
  });
  return id;
}

/** Applies AI-proposed workflow changes. Returns a human-readable list of what happened. */
export function applyReplan(projectId: string, ops: ReplanOp[], actorId: string): string[] {
  const changes: string[] = [];
  transaction(() => {
    for (const op of ops) {
      if (op.op === 'update') {
        const stage = get('SELECT * FROM stages WHERE id = ? AND project_id = ?', op.id, projectId);
        if (!stage) continue;
        run(
          'UPDATE stages SET title = ?, goal = ?, due_at = ?, updated_at = ? WHERE id = ?',
          op.title ?? stage.title,
          op.goal ?? stage.goal,
          op.dueInDays ? dueFromDays(op.dueInDays) : stage.due_at,
          now(),
          op.id,
        );
        changes.push(`调整阶段「${op.title ?? stage.title}」`);
      } else if (op.op === 'add') {
        const after = op.afterId ? get('SELECT idx FROM stages WHERE id = ? AND project_id = ?', op.afterId, projectId) : null;
        const count = get('SELECT COUNT(*) AS n FROM stages WHERE project_id = ?', projectId).n;
        const idx = after ? after.idx + 1 : count;
        run('UPDATE stages SET idx = idx + 1 WHERE project_id = ? AND idx >= ?', projectId, idx);
        addStage(projectId, idx, op);
        changes.push(`新增阶段「${op.title}」`);
      } else if (op.op === 'remove') {
        const stage = get('SELECT * FROM stages WHERE id = ? AND project_id = ?', op.id, projectId);
        if (!stage || stage.status === 'done') continue;
        run('DELETE FROM stages WHERE id = ?', op.id);
        changes.push(`删除阶段「${stage.title}」（${op.reason}）`);
      } else if (op.op === 'split') {
        const stage = get('SELECT * FROM stages WHERE id = ? AND project_id = ?', op.id, projectId);
        if (!stage || stage.status === 'done') continue;
        run('DELETE FROM stages WHERE id = ?', op.id);
        run('UPDATE stages SET idx = idx + ? WHERE project_id = ? AND idx > ?', op.into.length - 1, projectId, stage.idx);
        op.into.forEach((part, i) => addStage(projectId, stage.idx + i, part));
        changes.push(`把「${stage.title}」拆成 ${op.into.length} 段`);
      } else if (op.op === 'tasks') {
        const stage = get('SELECT * FROM stages WHERE id = ? AND project_id = ?', op.id, projectId);
        if (!stage) continue;
        const ts = now();
        const owner = get('SELECT owner_id FROM projects WHERE id = ?', projectId).owner_id;
        for (const title of op.tasks) {
          run(
            'INSERT INTO tasks (id, project_id, stage_id, title, status, visibility, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)',
            uid(),
            projectId,
            op.id,
            title,
            'todo',
            'project',
            owner,
            ts,
            ts,
          );
        }
        changes.push(`为「${stage.title}」补充 ${op.tasks.length} 条待办`);
      }
    }
    reindex(projectId);
    if (changes.length) {
      touchProject(projectId);
      logEvent(projectId, actorId, 'ai_replan', { changes });
    }
  });
  return changes;
}
