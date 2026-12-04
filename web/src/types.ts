export interface User {
  id: string;
  email: string;
  name: string;
}

export interface Progress {
  doneStages: number;
  totalStages: number;
  doneTasks: number;
  totalTasks: number;
  percent: number;
}

export interface Project {
  id: string;
  owner_id: string;
  owner_name?: string;
  title: string;
  goal: string;
  description: string;
  visibility: 'private' | 'shared';
  status: 'active' | 'paused' | 'done';
  deadline: string | null;
  ai_followup: number;
  updated_at: string;
  progress?: Progress;
  currentStage?: string | null;
}

export type TaskStatus = 'todo' | 'doing' | 'done';
export type StageStatus = 'pending' | 'active' | 'blocked' | 'done';

export interface Task {
  id: string;
  stage_id: string;
  title: string;
  status: TaskStatus;
  assignee_id: string | null;
  due_at: string | null;
  visibility: 'project' | 'private';
  created_by: string;
}

export interface Stage {
  id: string;
  project_id: string;
  idx: number;
  title: string;
  goal: string;
  status: StageStatus;
  assignee_id: string | null;
  due_at: string | null;
  ai_note: string;
  tasks: Task[];
}

export interface Member {
  id: string;
  name: string;
  email: string;
  role: 'owner' | 'editor' | 'viewer';
}

export interface Invite {
  id: string;
  email: string;
  role: 'editor' | 'viewer';
  created_at: string;
}

export interface Note {
  id: string;
  stage_id: string | null;
  author_id: string;
  author_name: string;
  body: string;
  visibility: 'project' | 'private';
  created_at: string;
}

export interface EventItem {
  id: string;
  actor_id: string | null;
  actor_name: string | null;
  type: string;
  payload: Record<string, any>;
  private: number;
  created_at: string;
}

export interface Nudge {
  id: string;
  project_id: string;
  from_user: string;
  to_user: string;
  from_name: string;
  to_name: string;
  kind: 'remind' | 'escalate' | 'ai';
  message: string;
  status: 'pending' | 'ack';
  created_at: string;
  project_title?: string;
}

export interface Handover {
  id: string;
  project_id: string;
  from_user: string;
  to_user: string;
  from_name: string;
  to_name: string;
  stage_id: string | null;
  summary: string;
  next_steps: string;
  status: 'pending' | 'accepted' | 'rejected';
  created_at: string;
  project_title?: string;
}

export interface Reminder {
  id: string;
  message: string;
  remind_at: string;
  status: 'pending' | 'sent' | 'done';
  project_id: string | null;
  project_title?: string | null;
}

export interface ProjectDetail {
  project: Project;
  role: 'owner' | 'editor' | 'viewer';
  canEdit: boolean;
  stages: Stage[];
  members: Member[];
  invites: Invite[];
  notes: Note[];
  events: EventItem[];
  nudges: Nudge[];
  handovers: Handover[];
  progress: Progress;
}

export interface PlanStage {
  title: string;
  goal: string;
  tasks: string[];
  dueInDays: number;
}

export interface Plan {
  summary: string;
  complexity: 'simple' | 'standard' | 'complex';
  rationale: string;
  stages: PlanStage[];
  source: 'llm' | 'rules';
}

export interface Advice {
  status: 'on_track' | 'at_risk' | 'stalled';
  nextActions: string[];
  risks: string[];
  message: string;
  source: 'llm' | 'rules';
}

export interface Inbox {
  reminders: Reminder[];
  nudges: Nudge[];
  handovers: Handover[];
  unread: number;
}
