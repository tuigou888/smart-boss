import { Router } from 'express';
import { all, get, now, run, uid } from '../db.js';
import { sendToUser } from '../realtime.js';
import { logEvent } from '../service.js';
import { bad, isoOrNull, text } from './util.js';

export const inboxRouter = Router();

inboxRouter.get('/inbox', (req, res) => {
  const userId = req.user!.id;

  const reminders = all(
    `SELECT r.*, p.title AS project_title FROM reminders r
     LEFT JOIN projects p ON p.id = r.project_id
     WHERE r.user_id = ? AND r.status != 'done'
     ORDER BY r.remind_at LIMIT 50`,
    userId,
  );
  const nudges = all(
    `SELECT n.*, u.name AS from_name, p.title AS project_title FROM nudges n
     JOIN users u ON u.id = n.from_user JOIN projects p ON p.id = n.project_id
     WHERE n.to_user = ? ORDER BY n.created_at DESC LIMIT 30`,
    userId,
  );
  const handovers = all(
    `SELECT h.*, u.name AS from_name, p.title AS project_title FROM handovers h
     JOIN users u ON u.id = h.from_user JOIN projects p ON p.id = h.project_id
     WHERE h.to_user = ? ORDER BY h.created_at DESC LIMIT 30`,
    userId,
  );

  res.json({
    reminders,
    nudges,
    handovers,
    unread: reminders.filter((r: any) => r.status === 'sent').length + nudges.filter((n: any) => n.status === 'pending').length + handovers.filter((h: any) => h.status === 'pending').length,
  });
});

inboxRouter.post('/reminders', (req, res) => {
  const message = text(req.body?.message, 300);
  const remindAt = isoOrNull(req.body?.remindAt);
  if (!message || !remindAt) return bad(res, '请填写提醒内容和时间');

  const projectId = text(req.body?.projectId, 60) || null;
  if (projectId && !get('SELECT id FROM projects WHERE id = ? AND (owner_id = ? OR id IN (SELECT project_id FROM project_members WHERE user_id = ?))', projectId, req.user!.id, req.user!.id)) {
    return res.status(404).json({ error: '项目不存在或无权限' });
  }

  const id = uid();
  run(
    'INSERT INTO reminders (id, user_id, project_id, stage_id, task_id, message, remind_at, status, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
    id,
    req.user!.id,
    projectId,
    text(req.body?.stageId, 60) || null,
    text(req.body?.taskId, 60) || null,
    message,
    remindAt,
    'pending',
    req.user!.id,
    now(),
  );
  res.status(201).json({ id });
});

inboxRouter.patch('/reminders/:id', (req, res) => {
  const reminder = get('SELECT * FROM reminders WHERE id = ? AND user_id = ?', req.params.id, req.user!.id);
  if (!reminder) return res.status(404).json({ error: '提醒不存在' });
  const status = ['pending', 'sent', 'done'].includes(req.body?.status) ? req.body.status : 'done';
  run('UPDATE reminders SET status = ? WHERE id = ?', status, reminder.id);
  res.json({ ok: true });
});

inboxRouter.post('/nudges/:id/ack', (req, res) => {
  const nudge = get('SELECT * FROM nudges WHERE id = ? AND to_user = ?', req.params.id, req.user!.id);
  if (!nudge) return res.status(404).json({ error: '提醒不存在' });
  run("UPDATE nudges SET status = 'ack', ack_at = ? WHERE id = ?", now(), nudge.id);
  logEvent(nudge.project_id, req.user!.id, 'nudge_ack', { id: nudge.id });
  sendToUser(nudge.from_user, 'notification', {
    kind: 'nudge_ack',
    title: `${req.user!.name} 看到了你的提醒`,
    body: nudge.message,
    projectId: nudge.project_id,
  });
  res.json({ ok: true });
});

inboxRouter.post('/handovers/:id/respond', (req, res) => {
  const handover = get('SELECT * FROM handovers WHERE id = ? AND to_user = ?', req.params.id, req.user!.id);
  if (!handover) return res.status(404).json({ error: '交接不存在' });
  const accept = req.body?.accept !== false;

  run('UPDATE handovers SET status = ?, resolved_at = ? WHERE id = ?', accept ? 'accepted' : 'rejected', now(), handover.id);
  if (accept && handover.stage_id) {
    run('UPDATE stages SET assignee_id = ?, updated_at = ? WHERE id = ?', req.user!.id, now(), handover.stage_id);
  }
  logEvent(handover.project_id, req.user!.id, accept ? 'handover_accepted' : 'handover_rejected', {});
  sendToUser(handover.from_user, 'notification', {
    kind: 'handover_result',
    title: `${req.user!.name} ${accept ? '接受了交接' : '拒绝了交接'}`,
    body: handover.summary.slice(0, 40),
    projectId: handover.project_id,
  });
  res.json({ ok: true });
});
