import { useState } from 'react';
import { Lock } from 'lucide-react';
import { api } from '../api';
import type { EventItem, Note, ProjectDetail } from '../types';
import { relativeTime } from '../utils';

const STAGE_STATUS: Record<string, string> = {
  pending: '待开始',
  active: '进行中',
  blocked: '阻塞',
  done: '已完成',
};

const describe = (event: EventItem): string => {
  const p = event.payload;
  const who = event.actor_name ?? 'AI 管家';
  switch (event.type) {
    case 'project_created':
      return `${who} 创建了项目`;
    case 'project_updated':
      return `${who} 更新了项目设置`;
    case 'member_added':
      return `${who} 把 ${p.name} 加进了项目`;
    case 'member_removed':
      return `${who} 把 ${p.name} 移出了项目`;
    case 'stage_updated':
      return `${who} 把「${p.title}」标记为${STAGE_STATUS[p.status] ?? p.status}`;
    case 'stage_removed':
      return `${who} 删掉了阶段「${p.title}」`;
    case 'task_added':
      return `${who} 在「${p.stage}」加了待办：${p.title}`;
    case 'task_done':
      return `${who} 完成了：${p.title}`;
    case 'task_updated':
      return `${who} 更新了待办：${p.title}`;
    case 'task_removed':
      return `${who} 删掉了待办：${p.title}`;
    case 'private_task_added':
      return `${who} 加了一条私人待办：${p.title}`;
    case 'note_added':
      return `${who} 写了记事：${p.preview}`;
    case 'ai_replan':
      return `${who} 让 AI 调整了流程：${(p.changes ?? []).join('；')}`;
    case 'ai_followup':
      return `AI 管家主动跟进「${p.stage}」`;
    case 'nudge_sent':
      return `${who} 发了提醒：${p.message}`;
    case 'nudge_ack':
      return `${who} 确认了提醒`;
    case 'handover_created':
      return `${who} 发起交接：${p.summary}`;
    case 'handover_accepted':
      return `${who} 接受了交接`;
    case 'handover_rejected':
      return `${who} 拒绝了交接`;
    case 'overdue_escalation':
      return `阶段「${p.stage}」超期，AI 管家已自动催办`;
    default:
      return `${who} 做了 ${event.type}`;
  }
};

export function ActivityPanel({ events }: { events: EventItem[] }) {
  return (
    <div className="panel p-4">
      <div className="text-sm font-medium mb-3">动态</div>
      {events.length === 0 && <div className="text-xs text-muted">还没有动态</div>}
      <ul className="space-y-2.5">
        {events.map((event) => (
          <li key={event.id} className="flex gap-2 text-xs">
            <span className="h-1.5 w-1.5 rounded-full bg-cyan mt-1.5 shrink-0" />
            <div className="min-w-0">
              <div className="text-ink-text leading-relaxed">{describe(event)}</div>
              <div className="text-[11px] text-muted">
                {relativeTime(event.created_at)}
                {event.private ? ' · 仅你可见' : ''}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function NotesPanel({
  detail,
  onDetail,
}: {
  detail: ProjectDetail;
  onDetail: (detail: ProjectDetail) => void;
}) {
  const [body, setBody] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [busy, setBusy] = useState(false);

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    try {
      onDetail(await api.addNote(detail.project.id, { body, visibility: isPrivate ? 'private' : 'project' }));
      setBody('');
    } finally {
      setBusy(false);
    }
  };

  const render = (note: Note) => (
    <li key={note.id} className="rounded-lg border hairline bg-ink/40 p-3">
      <div className="flex items-center gap-2 text-[11px] text-muted mb-1">
        <span>{note.author_name}</span>
        <span>·</span>
        <span>{relativeTime(note.created_at)}</span>
        {note.visibility === 'private' && (
          <span className="inline-flex items-center gap-1 text-cyan">
            <Lock className="h-3 w-3" /> 仅我可见
          </span>
        )}
      </div>
      <div className="text-sm whitespace-pre-wrap">{note.body}</div>
    </li>
  );

  return (
    <div className="space-y-3">
      <form onSubmit={add} className="panel p-3 space-y-2">
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={3}
          placeholder="记点什么：会议结论、联系人、注意事项"
          className="w-full rounded-lg bg-ink/70 border hairline px-2.5 py-2 text-xs outline-none focus:border-cyan/60"
        />
        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-1.5 text-xs text-muted">
            <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} />
            仅我可见
          </label>
          <div className="flex-1" />
          <button
            type="submit"
            disabled={busy || !body.trim()}
            className="px-3 py-1.5 rounded-lg bg-cyan text-ink text-xs font-medium disabled:opacity-50"
          >
            保存
          </button>
        </div>
      </form>

      <ul className="space-y-2">{detail.notes.map(render)}</ul>
      {detail.notes.length === 0 && <div className="text-xs text-muted px-1">还没有记事</div>}
    </div>
  );
}
