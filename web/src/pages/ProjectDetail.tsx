import { useEffect, useState } from 'react';
import { ArrowLeft, Lock, Plus, Settings2, Trash2, Users } from 'lucide-react';
import { api } from '../api';
import { ActivityPanel, NotesPanel } from '../components/ActivityPanel';
import { AiPanel } from '../components/AiPanel';
import { MembersPanel } from '../components/MembersPanel';
import { StageCard } from '../components/StageCard';
import { useApp } from '../store';
import type { ProjectDetail as Detail } from '../types';
import { formatDate } from '../utils';

type Tab = 'ai' | 'members' | 'activity' | 'notes';

export function ProjectDetail({ id, onBack, onDeleted }: { id: string; onBack: () => void; onDeleted: () => void }) {
  const { version, user } = useApp();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [tab, setTab] = useState<Tab>('ai');
  const [error, setError] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [newStage, setNewStage] = useState('');
  const [addingStage, setAddingStage] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .project(id)
      .then((res) => active && setDetail(res))
      .catch((err) => active && setError((err as Error).message));
    return () => {
      active = false;
    };
  }, [id, version]);

  if (error) {
    return (
      <div className="space-y-4">
        <button onClick={onBack} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink-text">
          <ArrowLeft className="h-4 w-4" /> 返回
        </button>
        <div className="text-sm text-amber">{error}</div>
      </div>
    );
  }

  if (!detail) return <div className="text-sm text-muted">加载中…</div>;

  const { project, progress } = detail;
  const isOwner = detail.role === 'owner';

  const patchProject = async (patch: Record<string, unknown>) => {
    setDetail(await api.updateProject(id, patch));
  };

  const addStage = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!newStage.trim()) return;
    setAddingStage(true);
    try {
      const res = await api.addStage(id, { title: newStage });
      setDetail(res.detail);
      setNewStage('');
    } finally {
      setAddingStage(false);
    }
  };

  const removeProject = async () => {
    if (!confirm('删除后无法恢复，确定删除这个项目？')) return;
    await api.deleteProject(id);
    onDeleted();
  };

  return (
    <div className="space-y-6">
      <button onClick={onBack} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink-text">
        <ArrowLeft className="h-4 w-4" /> 返回
      </button>

      <header className="panel p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-semibold">{project.title}</h1>
              {project.visibility === 'private' ? (
                <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full border hairline text-muted">
                  <Lock className="h-3 w-3" /> 私人 · 仅你可见
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-cyan/10 border border-cyan/30 text-cyan">
                  <Users className="h-3 w-3" /> 共享 · {detail.members.length} 人
                </span>
              )}
              <span className="text-[11px] px-2 py-0.5 rounded-full border hairline text-muted">
                {detail.role === 'owner' ? '创建者' : detail.role === 'editor' ? '可编辑' : '只读'}
              </span>
            </div>
            <p className="text-sm text-muted mt-1.5">{project.goal}</p>
            {project.description && <p className="text-xs text-muted mt-1">{project.description}</p>}
          </div>

          {detail.canEdit && (
            <button
              onClick={() => setShowSettings((v) => !v)}
              className="p-2 rounded-lg border hairline text-muted hover:text-cyan"
              title="项目设置"
            >
              <Settings2 className="h-4 w-4" />
            </button>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between text-xs text-muted mb-1.5">
            <span>
              {progress.doneStages}/{progress.totalStages} 阶段 · {progress.doneTasks}/{progress.totalTasks} 待办
            </span>
            <span className="num text-ink-text">{progress.percent}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-ink overflow-hidden">
            <div className="h-full bg-cyan transition-all" style={{ width: `${progress.percent}%` }} />
          </div>
          {project.deadline && <div className="text-[11px] text-muted mt-2">期望完成：{formatDate(project.deadline)}</div>}
        </div>

        {showSettings && detail.canEdit && (
          <div className="rounded-lg border hairline bg-ink/40 p-3 space-y-3 text-xs">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-ink-text">共享给参与人</div>
                <div className="text-muted">关掉后只有你自己能看到这个项目</div>
              </div>
              <button
                onClick={() => patchProject({ visibility: project.visibility === 'shared' ? 'private' : 'shared' })}
                disabled={!isOwner}
                className={`px-3 py-1.5 rounded-lg border ${
                  project.visibility === 'shared' ? 'border-cyan/40 text-cyan' : 'hairline text-muted'
                } disabled:opacity-50`}
              >
                {project.visibility === 'shared' ? '已共享' : '私人'}
              </button>
            </div>

            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-ink-text">AI 主动跟进</div>
                <div className="text-muted">长时间没动静时，管家自动催办并给建议</div>
              </div>
              <button
                onClick={() => patchProject({ aiFollowup: !project.ai_followup })}
                className={`px-3 py-1.5 rounded-lg border ${
                  project.ai_followup ? 'border-cyan/40 text-cyan' : 'hairline text-muted'
                }`}
              >
                {project.ai_followup ? '已开启' : '已关闭'}
              </button>
            </div>

            {isOwner && (
              <div className="flex justify-end">
                <button onClick={removeProject} className="inline-flex items-center gap-1.5 text-amber hover:underline">
                  <Trash2 className="h-3.5 w-3.5" /> 删除项目
                </button>
              </div>
            )}
          </div>
        )}
      </header>

      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr] items-start">
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium">流程</h2>
            <span className="text-xs text-muted">完成一个阶段会自动推进到下一个</span>
          </div>

          {detail.stages.map((stage, index) => (
            <StageCard
              key={stage.id}
              projectId={id}
              stage={stage}
              index={index}
              members={detail.members}
              canEdit={detail.canEdit}
              currentUserId={user!.id}
              onDetail={setDetail}
            />
          ))}

          {detail.canEdit && (
            <form onSubmit={addStage} className="flex gap-2">
              <input
                value={newStage}
                onChange={(e) => setNewStage(e.target.value)}
                placeholder="手动加一个阶段"
                className="flex-1 rounded-lg bg-ink/70 border hairline px-3 py-2 text-xs outline-none focus:border-cyan/60"
              />
              <button
                type="submit"
                disabled={addingStage || !newStage.trim()}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border hairline text-xs text-muted hover:text-cyan hover:border-cyan/40 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" /> 添加
              </button>
            </form>
          )}
        </section>

        <aside className="space-y-3">
          <div className="flex gap-1 p-1 rounded-lg bg-ink/60 border hairline">
            {(
              [
                ['ai', 'AI 管家'],
                ['members', '参与人'],
                ['activity', '动态'],
                ['notes', '记事'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={`flex-1 py-1.5 text-xs rounded-md transition ${
                  tab === key ? 'bg-cyan/15 text-cyan border border-cyan/40' : 'text-muted hover:text-ink-text'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === 'ai' && <AiPanel projectId={id} canEdit={detail.canEdit} onDetail={setDetail} />}
          {tab === 'members' && <MembersPanel detail={detail} currentUserId={user!.id} onDetail={setDetail} />}
          {tab === 'activity' && <ActivityPanel events={detail.events} />}
          {tab === 'notes' && <NotesPanel detail={detail} onDetail={setDetail} />}
        </aside>
      </div>
    </div>
  );
}
