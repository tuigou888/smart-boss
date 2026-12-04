export type Complexity = 'simple' | 'standard' | 'complex';
export type Source = 'llm' | 'rules';

export interface PlanStage {
  title: string;
  goal: string;
  tasks: string[];
  dueInDays: number;
}

export interface Plan {
  summary: string;
  complexity: Complexity;
  rationale: string;
  stages: PlanStage[];
  source: Source;
}

export interface SnapshotTask {
  title: string;
  status: string;
  dueAt?: string | null;
}

export interface SnapshotStage {
  id: string;
  title: string;
  goal: string;
  status: string;
  dueAt?: string | null;
  tasks: SnapshotTask[];
}

export interface ProjectSnapshot {
  title: string;
  goal: string;
  description: string;
  deadline?: string | null;
  updatedAt?: string;
  stages: SnapshotStage[];
  members: { name: string; role: string }[];
}

export type ReplanOp =
  | { op: 'update'; id: string; title?: string; goal?: string; dueInDays?: number }
  | { op: 'add'; title: string; goal: string; tasks: string[]; afterId?: string }
  | { op: 'remove'; id: string; reason: string }
  | { op: 'split'; id: string; into: { title: string; goal: string; tasks: string[] }[] }
  | { op: 'tasks'; id: string; tasks: string[] };

export interface Replan {
  summary: string;
  ops: ReplanOp[];
  source: Source;
}

export interface Advice {
  status: 'on_track' | 'at_risk' | 'stalled';
  nextActions: string[];
  risks: string[];
  message: string;
  source: Source;
}

export type VoiceAction =
  | { type: 'create_reminder'; message: string; remindAt: string }
  | { type: 'progress'; projectQuery: string }
  | { type: 'nudge'; toName: string; projectQuery: string; message: string }
  | { type: 'handover'; toName: string; projectQuery: string; summary: string; nextSteps: string }
  | { type: 'create_project'; goal: string; visibility: 'private' | 'shared' }
  | { type: 'complete_task'; taskQuery: string; projectQuery: string }
  | { type: 'none' };

export interface VoiceResult {
  reply: string;
  action: VoiceAction;
  source: Source;
}
