import { useEffect, useState } from 'react';
import { ArrowRightLeft, Bell, Check, Clock, X } from 'lucide-react';
import { api } from '../api';
import { useApp } from '../store';
import type { Inbox as InboxData } from '../types';
import { formatDate, relativeTime } from '../utils';

export function Inbox({ onOpen }: { onOpen: (projectId: string) => void }) {
  const { version } = useApp();
  const [data, setData] = useState<InboxData | null>(null);
  const [error, setError] = useState('');

  const load = () =>
    api
      .inbox()
      .then((res) => setData(res))
      .catch((err) => setError((err as Error).message));

  useEffect(() => {
    load();
  }, [version]);

  const act = async (fn: () => Promise<unknown>) => {
    await fn();
    load();
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold">收件箱</h1>
        <p className="text-sm text-muted mt-1">到点的提醒、别人催你的事、等你确认的交接。</p>
      </div>

      {error && <div className="text-sm text-amber">{error}</div>}
      {!data && !error && <div className="text-sm text-muted">加载中…</div>}

      {data && (
        <>
          <section className="space-y-2">
            <div className="flex items-center gap-2 text-sm font-medium">
              <Clock className="h-4 w-4 text-cyan" /> 提醒
            </div>
            {data.reminders.length === 0 && <div className="text-xs text-muted">没有待处理的提醒</div>}
            {data.reminders.map((reminder) => (
              <div key={reminder.id} className="panel p-3 flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <div className="text-sm">{reminder.message}</div>
                  <div className="text-[11px] text-muted">
                    {formatDate(reminder.remind_at)}
                    {reminder.project_title ? ` · ${reminder.project_title}` : ''}
                    {reminder.status === 'sent' ? ' · 已到点' : ' · 待触发'}
                  </div>
                </div>
                <button
                  onClick={() => act(() => api.updateReminder(reminder.id, 'done'))}
                  className="p-2 rounded-lg border hairline text-muted hover:text-cyan"
                  title="标记已处理"
                >
                  <Check className="h-4 w-4" />
                </button>
              </div>
            ))}
          </section>

          <section className="space-y-2">
            <div className="flex items-center gap-2 text-sm font-medium">
              <Bell className="h-4 w-4 text-cyan" /> 别人提醒我
            </div>
            {data.nudges.length === 0 && <div className="text-xs text-muted">没有新提醒</div>}
            {data.nudges.map((nudge) => (
              <div key={nudge.id} className="panel p-3 flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <div className="text-sm">
                    <span className="text-cyan">{nudge.from_name}</span>：{nudge.message}
                  </div>
                  <div className="text-[11px] text-muted">
                    {relativeTime(nudge.created_at)}
                    {nudge.project_title ? ` · ${nudge.project_title}` : ''}
                    {nudge.kind === 'ai' ? ' · AI 管家' : ''}
                    {nudge.status === 'ack' ? ' · 已确认' : ''}
                  </div>
                </div>
                {nudge.project_id && (
                  <button onClick={() => onOpen(nudge.project_id)} className="text-xs text-muted hover:text-cyan">
                    去看
                  </button>
                )}
                {nudge.status === 'pending' && (
                  <button
                    onClick={() => act(() => api.ackNudge(nudge.id))}
                    className="px-2.5 py-1.5 rounded-lg bg-cyan/15 text-cyan border border-cyan/40 text-xs"
                  >
                    知道了
                  </button>
                )}
              </div>
            ))}
          </section>

          <section className="space-y-2">
            <div className="flex items-center gap-2 text-sm font-medium">
              <ArrowRightLeft className="h-4 w-4 text-cyan" /> 工作交接
            </div>
            {data.handovers.length === 0 && <div className="text-xs text-muted">没有待确认的交接</div>}
            {data.handovers.map((handover) => (
              <div key={handover.id} className="panel p-3 space-y-2">
                <div className="flex items-center gap-2 text-sm">
                  <span className="text-cyan">{handover.from_name}</span> 想交接给你
                  <span className="text-[11px] text-muted">{relativeTime(handover.created_at)}</span>
                </div>
                <div className="text-sm whitespace-pre-wrap">{handover.summary}</div>
                {handover.next_steps && (
                  <div className="text-xs text-muted whitespace-pre-wrap">接下来：{handover.next_steps}</div>
                )}
                <div className="flex items-center gap-2">
                  {handover.project_id && (
                    <button onClick={() => onOpen(handover.project_id)} className="text-xs text-muted hover:text-cyan">
                      看项目
                    </button>
                  )}
                  <div className="flex-1" />
                  {handover.status === 'pending' ? (
                    <>
                      <button
                        onClick={() => act(() => api.respondHandover(handover.id, true))}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan text-ink text-xs font-medium"
                      >
                        <Check className="h-3.5 w-3.5" /> 接受
                      </button>
                      <button
                        onClick={() => act(() => api.respondHandover(handover.id, false))}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border hairline text-xs text-muted hover:text-amber"
                      >
                        <X className="h-3.5 w-3.5" /> 拒绝
                      </button>
                    </>
                  ) : (
                    <span className="text-[11px] text-muted">{handover.status === 'accepted' ? '已接受' : '已拒绝'}</span>
                  )}
                </div>
              </div>
            ))}
          </section>
        </>
      )}
    </div>
  );
}
