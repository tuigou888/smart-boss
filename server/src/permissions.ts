import { all, get } from './db.js';

export type Role = 'owner' | 'editor' | 'viewer';

/**
 * Private projects are visible to their owner only. Shared projects are visible
 * to everyone in project_members. Items (tasks/notes) carry their own
 * visibility so personal items inside a shared project stay personal.
 */
export function access(projectId: string, userId: string): { project: any; role: Role } | null {
  const project = get('SELECT * FROM projects WHERE id = ?', projectId);
  if (!project) return null;
  if (project.owner_id === userId) return { project, role: 'owner' };

  const member = get(
    'SELECT role FROM project_members WHERE project_id = ? AND user_id = ?',
    projectId,
    userId,
  );
  if (!member || project.visibility === 'private') return null;
  return { project, role: member.role as Role };
}

export const canEdit = (role: Role) => role === 'owner' || role === 'editor';

export const itemVisible = (item: { visibility: string; created_by?: string; author_id?: string }, userId: string) =>
  item.visibility === 'project' || (item.created_by ?? item.author_id) === userId;

export function projectAudience(projectId: string): string[] {
  const project = get('SELECT owner_id FROM projects WHERE id = ?', projectId);
  if (!project) return [];
  const members = all('SELECT user_id FROM project_members WHERE project_id = ?', projectId);
  return [...new Set([project.owner_id, ...members.map((m: any) => m.user_id)])];
}

export function eventVisible(event: { private: number; actor_id: string | null }, userId: string) {
  return !event.private || event.actor_id === userId;
}
