import { advise } from './ai/index.js';
import { config } from './config.js';
import { all, get, now, run, uid } from './db.js';
import { sendToProject, sendToUser } from './realtime.js';
import { buildSnapshot, logEvent } from './service.js';

const HOUR_MS = 3_600_000;

function fireDueReminders(): number {
  const due = all("SELECT * FROM reminders WHERE status = 'pending' AND remind_at <= ?", now());
  for (const r of due) {
    run("UPDATE reminders SET status = 'sent' WHERE id = ?", r.id);
    sendToUser(r.user_id, 'reminder', {
      id: r.id,
      message: r.message,
      projectId: r.project_id,
      remindAt: r.remind_at,
    });
  }
  return due.length;
}

function escalateOverdue(): number {
  const dayAgo = new Date(Date.now() - 24 * HOUR_MS).toISOString();
  const overdue = all(
    `SELECT s.*, p.title AS project_title, p.owner_id FROM stages s
     JOIN projects p ON p.id = s.project_id
     WHERE s.status != 'done' AND s.due_at IS NOT NULL AND s.due_at <= ? AND p.status = 'active'`,
    now(),
  );

  let sent = 0;
  for (const stage of overdue) {
    const target = stage.assignee_id ?? stage.owner_id;
    const already = get(
      'SELECT id FROM reminders WHERE stage_id = ? AND user_id = ? AND created_at > ?',
      stage.id,
      target,
      dayAgo,
    );
    if (already) continue;

    const id = uid();
    const message = `阶段超期：${stage.project_title} · ${stage.title}`;
    run(
      'INSERT INTO reminders (id, user_id, project_id, stage_id, message, remind_at, status, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
      id,
      target,
      stage.project_id,
      stage.id,
      message,
      now(),
      'sent',
      target,
      now(),
    );
    sendToUser(target, 'reminder', { id, message, projectId: stage.project_id });
    logEvent(stage.project_id, null, 'overdue_escalation', { stage: stage.title });
    sent++;
  }
  return sent;
}

/**
 * The butler part: when a project goes quiet for too long, the AI looks at where
 * it stands and pushes the person responsible, instead of waiting to be asked.
 */
async function autonomousFollowUp(): Promise<number> {
  const cutoff = new Date(Date.now() - config.scheduler.idleHours * HOUR_MS).toISOString();
  const stale = all(
    `SELECT * FROM projects WHERE status = 'active' AND ai_followup = 1
       AND updated_at <= ? AND (last_ai_check_at IS NULL OR last_ai_check_at <= ?)`,
    cutoff,
    cutoff,
  );

  let pushed = 0;
  for (const project of stale) {
    const snapshot = buildSnapshot(project.id, project.owner_id);
    const unfinished = snapshot.stages.filter((s) => s.status !== 'done');
    if (!unfinished.length) {
      run('UPDATE projects SET last_ai_check_at = ? WHERE id = ?', now(), project.id);
      continue;
    }

    const advice = await advise(snapshot);
    const current = unfinished.find((s) => s.status === 'active') ?? unfinished[0];
    const stageRow = get('SELECT assignee_id FROM stages WHERE id = ?', current.id);
    const target = stageRow?.assignee_id ?? project.owner_id;

    const message = `${advice.message}${advice.nextActions.length ? ` 建议下一步：${advice.nextActions.join('；')}。` : ''}`;
    run(
      'INSERT INTO nudges (id, project_id, from_user, to_user, kind, message, status, created_at) VALUES (?,?,?,?,?,?,?,?)',
      uid(),
      project.id,
      project.owner_id,
      target,
      'ai',
      message,
      'pending',
      now(),
    );
    logEvent(project.id, null, 'ai_followup', { stage: current.title, status: advice.status });
    sendToUser(target, 'notification', {
      kind: 'ai',
      title: `AI 管家跟进：${project.title}`,
      body: message,
      projectId: project.id,
    });
    sendToProject(project.id, 'project_changed', { projectId: project.id, kind: 'nudges' });
    run('UPDATE projects SET last_ai_check_at = ? WHERE id = ?', now(), project.id);
    pushed++;
  }
  return pushed;
}

let running = false;

export async function runTick() {
  if (running) return { reminders: 0, escalations: 0, followUps: 0, skipped: true };
  running = true;
  try {
    const reminders = fireDueReminders();
    const escalations = escalateOverdue();
    const followUps = await autonomousFollowUp();
    return { reminders, escalations, followUps, skipped: false };
  } finally {
    running = false;
  }
}
