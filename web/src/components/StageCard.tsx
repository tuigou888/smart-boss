import { useState } from 'react';
import { Lock, Plus, Trash2 } from 'lucide-react';
import { api } from '../api';
import type { Member, ProjectDetail, Stage, Task } from '../types';
import { formatDate, toInputDate } from '../utils';

const STATUS_OPTIONS = [
  { value: 'pending', label: '待开始' },
  { value: 'active', label: '进行中' },
  { value: 'blocked', label: '阻塞' },
  { value: 'done', label: '已完成' },
];

const STATUS_STYLE: Record<string, string> = {
  pending: 'text-muted border-line',
  active: 'text-cyan border-cyan/40 bg-cyan/10',
  blocked: 'text-amber border-amber/40 bg-amber/10',
  done: 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10',
};

interface Props {
  projectId: string;
  stage: Stage;
  index: number;
  members: Member[];
  canEdit: boolean;
  currentUserId: string;
  onDetail: (detail: ProjectDetail) => void;
}

export function StageCard({ projectId, stage, index, members, canEdit, currentUserId, onDetail }: Props) {
  const [taskTitle, setTaskTitle] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [assignee, setAssignee] = useState('');
  const [due, setDue] = useState('');
  const [open, setOpen] = useState(stage.status === 'active' || stage.status === 'blocked');

  const patchStage = async (patch: Record<string, unknown>) => {
    const next = await api.updateStage(projectId, stage.id, patch);
    onDetail(next);
  };

  const addTask = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!taskTitle.trim()) return;
    const next = await api.addTask(projectId, stage.id, {
      title: taskTitle,
      visibility: isPrivate ? 'private' : 'project',
      assigneeId: assignee || undefined,
      dueAt: due ? new Date(due).toISOString() : undefined,
    });
    onDetail(next);
    setTaskTitle('');
    setDue('');
  };

  const toggleTask = async (task: Task) => {
    const next = await api.updateTask(projectId, task.id, { status: task.status === 'done' ? 'todo' : 'done' });
    onDetail(next);
  };

  const removeTask = async (taskId: string) => {
    await api.deleteTask(projectId, taskId);
    onDetail(await api.project(projectId));
  };

  const removeStage = async () => {
    await api.deleteStage(projectId, stage.id);
    onDetail(await api.project(projectId));
  };

  const nameOf = (userId: string | null) => members.find((m) => m.id === userId)?.name ?? '未指派';

  return (
    <div className={`panel p-4 transition ${stage.status === 'active' ? 'glow' : ''}`}>
      <div className="flex items-start gap-3">
        <span className="num text-xs text-cyan pt-1">{String(index + 1).padStart(2, '0')}</span>

        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => setOpen((v) => !v)} className="text-left font-medium hover:text-cyan transition">
              {stage.title}
            </button>
            <span className={`text-[11px] px-2 py-0.5 rounded-full border ${STATUS_STYLE[stage.status]}`}>
              {STATUS_OPTIONS.find((s) => s.value === stage.status)?.label}
            </span>
            {stage.assignee_id && <span className="text-[11px] text-muted">负责人 {nameOf(stage.assignee_id)}</span>}
            {stage.due_at && <span className="num text-[11px] text-muted">截止 {formatDate(stage.due_at)}</span>}
          </div>
          {stage.goal && <div className="text-xs text-muted mt-1">{stage.goal}</div>}
        </div>

        {canEdit && (
          <button onClick={removeStage} className="text-muted hover:text-amber" title="删除阶段">
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>

      {open && (
        <div className="mt-4 space-y-3">
          {canEdit && (
            <div className="grid gap-2 sm:grid-cols-3">
              <select
                value={stage.status}
                onChange={(e) => patchStage({ status: e.target.value })}
                className="rounded-lg bg-ink/70 border hairline px-2.5 py-1.5 text-xs outline-none"
              >
                {STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>

              <select
                value={stage.assignee_id ?? ''}
                onChange={(e) => patchStage({ assigneeId: e.target.value || null })}
                className="rounded-lg bg-ink/70 border hairline px-2.5 py-1.5 text-xs outline-none"
              >
                <option value="">未指派负责人</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>

              <input
                type="datetime-local"
                value={toInputDate(stage.due_at)}
                onChange={(e) => patchStage({ dueAt: e.target.value ? new Date(e.target.value).toISOString() : null })}
                className="rounded-lg bg-ink/70 border hairline px-2.5 py-1.5 text-xs outline-none"
              />
            </div>
          )}

          <ul className="space-y-1.5">
            {stage.tasks.map((task) => (
              <li key={task.id} className="flex items-center gap-2 text-sm group">
                <button
                  onClick={() => toggleTask(task)}
                  className={`h-4 w-4 shrink-0 rounded border grid place-items-center transition ${
                    task.status === 'done' ? 'bg-cyan border-cyan text-ink' : 'hairline hover:border-cyan/60'
                  }`}
                  title={task.status === 'done' ? '标记为未完成' : '标记完成'}
                >
                  {task.status === 'done' && <span className="text-[10px] leading-none">✓</span>}
                </button>
                <span className={`flex-1 min-w-0 truncate ${task.status === 'done' ? 'line-through text-muted' : ''}`}>
                  {task.title}
                </span>
                {task.visibility === 'private' && (
                  <span className="inline-flex items-center gap-1 text-[10px] text-muted">
                    <Lock className="h-3 w-3" /> 仅我可见
                  </span>
                )}
                {task.assignee_id && task.assignee_id !== currentUserId && (
                  <span className="text-[11px] text-muted">{nameOf(task.assignee_id)}</span>
                )}
                {task.due_at && <span className="num text-[11px] text-muted">{formatDate(task.due_at)}</span>}
                {(canEdit || task.created_by === currentUserId) && (
                  <button onClick={() => removeTask(task.id)} className="opacity-0 group-hover:opacity-100 text-muted hover:text-amber">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </li>
            ))}
            {stage.tasks.length === 0 && <li className="text-xs text-muted">还没有待办</li>}
          </ul>

          {canEdit && (
            <form onSubmit={addTask} className="flex flex-wrap items-center gap-2 pt-1">
              <input
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="加一条待办，回车保存"
                className="flex-1 min-w-40 rounded-lg bg-ink/70 border hairline px-2.5 py-1.5 text-xs outline-none focus:border-cyan/60"
              />
              <select
                value={assignee}
                onChange={(e) => setAssignee(e.target.value)}
                className="rounded-lg bg-ink/70 border hairline px-2 py-1.5 text-xs outline-none"
              >
                <option value="">不指派</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
              <input
                type="datetime-local"
                value={due}
                onChange={(e) => setDue(e.target.value)}
                className="rounded-lg bg-ink/70 border hairline px-2 py-1.5 text-xs outline-none"
              />
              <label className="inline-flex items-center gap-1 text-[11px] text-muted">
                <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} />
                仅我可见
              </label>
              <button type="submit" className="p-1.5 rounded-lg bg-cyan/15 text-cyan border border-cyan/40">
                <Plus className="h-3.5 w-3.5" />
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
