import { useState } from 'react';
import { ArrowRightLeft, Bell, UserPlus, X } from 'lucide-react';
import { api } from '../api';
import type { ProjectDetail } from '../types';

const ROLE_LABEL: Record<string, string> = { owner: '创建者', editor: '可编辑', viewer: '只读' };

export function MembersPanel({
  detail,
  currentUserId,
  onDetail,
}: {
  detail: ProjectDetail;
  currentUserId: string;
  onDetail: (detail: ProjectDetail) => void;
}) {
  const projectId = detail.project.id;
  const isOwner = detail.role === 'owner';
  const isShared = detail.project.visibility === 'shared';

  const [email, setEmail] = useState('');
  const [role, setRole] = useState('editor');
  const [target, setTarget] = useState<string | null>(null);
  const [mode, setMode] = useState<'nudge' | 'handover'>('nudge');
  const [message, setMessage] = useState('');
  const [summary, setSummary] = useState('');
  const [nextSteps, setNextSteps] = useState('');
  const [stageId, setStageId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const invite = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      onDetail(await api.addMember(projectId, { email, role }));
      setEmail('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (userId: string) => {
    await api.removeMember(projectId, userId);
    onDetail(await api.project(projectId));
  };

  const cancelInvite = async (inviteId: string) => {
    await api.cancelInvite(projectId, inviteId);
    onDetail(await api.project(projectId));
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!target) return;
    setBusy(true);
    setError('');
    try {
      if (mode === 'nudge') {
        await api.nudge(projectId, { toUserId: target, message });
        setMessage('');
      } else {
        await api.handover(projectId, { toUserId: target, stageId: stageId || undefined, summary, nextSteps });
        setSummary('');
        setNextSteps('');
      }
      setTarget(null);
      onDetail(await api.project(projectId));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="panel p-4 space-y-3">
        <div className="text-sm font-medium">参与人（{detail.members.length}）</div>
        <ul className="space-y-2">
          {detail.members.map((member) => (
            <li key={member.id} className="flex items-center gap-3">
              <div className="h-8 w-8 rounded-full bg-cyan/15 border border-cyan/30 grid place-items-center text-xs text-cyan">
                {member.name.slice(0, 1)}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm truncate">
                  {member.name}
                  {member.id === currentUserId && <span className="text-muted text-xs">（我）</span>}
                </div>
                <div className="text-[11px] text-muted truncate">{member.email}</div>
              </div>
              <span className="text-[11px] px-2 py-0.5 rounded-full border hairline text-muted">
                {ROLE_LABEL[member.role]}
              </span>
              {member.id !== currentUserId && (
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => {
                      setTarget(member.id);
                      setMode('nudge');
                    }}
                    className="p-1.5 rounded-lg border hairline text-muted hover:text-cyan hover:border-cyan/40"
                    title="提醒他"
                  >
                    <Bell className="h-3.5 w-3.5" />
                  </button>
                  {detail.canEdit && (
                    <button
                      onClick={() => {
                        setTarget(member.id);
                        setMode('handover');
                      }}
                      className="p-1.5 rounded-lg border hairline text-muted hover:text-cyan hover:border-cyan/40"
                      title="交接工作"
                    >
                      <ArrowRightLeft className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {isOwner && member.role !== 'owner' && (
                    <button
                      onClick={() => remove(member.id)}
                      className="p-1.5 rounded-lg border hairline text-muted hover:text-amber"
                      title="移出项目"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>

        {detail.invites.map((invite) => (
          <li key={invite.id} className="flex items-center gap-3">
            <div className="h-8 w-8 rounded-full border border-dashed hairline grid place-items-center text-xs text-muted">
              ?
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm truncate">{invite.email}</div>
              <div className="text-[11px] text-muted">已邀请，对方注册后自动加入</div>
            </div>
            <span className="text-[11px] px-2 py-0.5 rounded-full border hairline text-muted">
              {ROLE_LABEL[invite.role]}
            </span>
            {isOwner && (
              <button
                onClick={() => cancelInvite(invite.id)}
                className="p-1.5 rounded-lg border hairline text-muted hover:text-amber"
                title="撤销邀请"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </li>
        ))}

        {target && (
          <form onSubmit={submit} className="rounded-lg border border-cyan/30 bg-cyan/5 p-3 space-y-2">
            <div className="text-xs text-cyan">
              {mode === 'nudge' ? '提醒' : '交接给'} {detail.members.find((m) => m.id === target)?.name}
            </div>
            {mode === 'nudge' ? (
              <input
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="要提醒他什么"
                required
                className="w-full rounded-lg bg-ink/70 border hairline px-2.5 py-2 text-xs outline-none"
              />
            ) : (
              <>
                <select
                  value={stageId}
                  onChange={(e) => setStageId(e.target.value)}
                  className="w-full rounded-lg bg-ink/70 border hairline px-2.5 py-2 text-xs outline-none"
                >
                  <option value="">不指定阶段</option>
                  {detail.stages.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                </select>
                <textarea
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  rows={2}
                  required
                  placeholder="做到哪了、背景是什么"
                  className="w-full rounded-lg bg-ink/70 border hairline px-2.5 py-2 text-xs outline-none"
                />
                <textarea
                  value={nextSteps}
                  onChange={(e) => setNextSteps(e.target.value)}
                  rows={2}
                  placeholder="接下来他要做什么"
                  className="w-full rounded-lg bg-ink/70 border hairline px-2.5 py-2 text-xs outline-none"
                />
              </>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setTarget(null)} className="px-2.5 py-1.5 text-xs text-muted">
                取消
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-3 py-1.5 rounded-lg bg-cyan text-ink text-xs font-medium disabled:opacity-50"
              >
                {mode === 'nudge' ? '发送提醒' : '发起交接'}
              </button>
            </div>
          </form>
        )}
      </div>

      {isOwner && (
        <div className="panel p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium">
            <UserPlus className="h-4 w-4 text-cyan" /> 邀请参与人
          </div>
          {!isShared ? (
            <p className="text-xs text-muted">这是私人项目，只有你能看到。想让别人参与，先在项目设置里改成共享。</p>
          ) : (
            <form onSubmit={invite} className="flex flex-wrap gap-2">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="对方的邮箱（还没注册也行）"
                className="flex-1 min-w-40 rounded-lg bg-ink/70 border hairline px-2.5 py-2 text-xs outline-none focus:border-cyan/60"
              />
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="rounded-lg bg-ink/70 border hairline px-2 py-2 text-xs outline-none"
              >
                <option value="editor">可编辑</option>
                <option value="viewer">只读</option>
              </select>
              <button
                type="submit"
                disabled={busy}
                className="px-3 py-2 rounded-lg bg-cyan text-ink text-xs font-medium disabled:opacity-50"
              >
                邀请
              </button>
            </form>
          )}
          {error && <div className="text-xs text-amber">{error}</div>}
        </div>
      )}
    </div>
  );
}
