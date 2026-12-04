import { useEffect, useState } from 'react';
import { Lock, Plus, Users } from 'lucide-react';
import { api } from '../api';
import { useApp } from '../store';
import type { Project } from '../types';
import { relativeTime } from '../utils';

function ProjectCard({ project, onOpen }: { project: Project; onOpen: (id: string) => void }) {
  const percent = project.progress?.percent ?? 0;
  return (
    <button
      onClick={() => onOpen(project.id)}
      className="panel p-4 text-left hover:border-cyan/50 transition group w-full"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-medium truncate group-hover:text-cyan transition">{project.title}</div>
          <div className="text-xs text-muted line-clamp-1 mt-0.5">{project.goal}</div>
        </div>
        {project.visibility === 'private' ? (
          <span className="shrink-0 inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-ink/70 border hairline text-muted">
            <Lock className="h-3 w-3" /> 私人
          </span>
        ) : (
          <span className="shrink-0 inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-cyan/10 border border-cyan/30 text-cyan">
            <Users className="h-3 w-3" /> 共享
          </span>
        )}
      </div>

      <div className="mt-4">
        <div className="flex items-center justify-between text-xs text-muted mb-1.5">
          <span className="truncate">当前：{project.currentStage ?? '已收尾'}</span>
          <span className="num text-ink-text">{percent}%</span>
        </div>
        <div className="h-1.5 rounded-full bg-ink overflow-hidden">
          <div className="h-full bg-cyan transition-all" style={{ width: `${percent}%` }} />
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between text-[11px] text-muted">
        <span>
          {project.progress?.doneStages ?? 0}/{project.progress?.totalStages ?? 0} 阶段 ·{' '}
          {project.progress?.doneTasks ?? 0}/{project.progress?.totalTasks ?? 0} 待办
        </span>
        <span>{relativeTime(project.updated_at)}</span>
      </div>
    </button>
  );
}

export function Dashboard({ onOpen, onNew }: { onOpen: (id: string) => void; onNew: () => void }) {
  const { version } = useApp();
  const [privateProjects, setPrivateProjects] = useState<Project[]>([]);
  const [sharedProjects, setSharedProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api
      .projects()
      .then((res) => {
        if (!active) return;
        setPrivateProjects(res.private);
        setSharedProjects(res.shared);
        setError('');
      })
      .catch((err) => active && setError((err as Error).message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [version]);

  return (
    <div className="space-y-8">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">我的事项</h1>
          <p className="text-sm text-muted mt-1">管家会盯着每一件事，到点提醒你，没动静就主动催。</p>
        </div>
        <button
          onClick={onNew}
          className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-cyan text-ink text-sm font-medium hover:brightness-110"
        >
          <Plus className="h-4 w-4" /> 新建
        </button>
      </div>

      {error && <div className="text-sm text-amber">{error}</div>}
      {loading && <div className="text-sm text-muted">加载中…</div>}

      {!loading && privateProjects.length === 0 && sharedProjects.length === 0 && (
        <div className="panel p-8 text-center">
          <div className="text-sm text-muted">还没有事项。把要做的事告诉管家，AI 会帮你拆成流程。</div>
          <button
            onClick={onNew}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan text-ink text-sm font-medium"
          >
            <Plus className="h-4 w-4" /> 说一件事
          </button>
        </div>
      )}

      {privateProjects.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-muted" />
            <h2 className="text-sm font-medium">我的私人空间</h2>
            <span className="text-xs text-muted">只有你自己看得到</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {privateProjects.map((p) => (
              <ProjectCard key={p.id} project={p} onOpen={onOpen} />
            ))}
          </div>
        </section>
      )}

      {sharedProjects.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-cyan" />
            <h2 className="text-sm font-medium">共享项目</h2>
            <span className="text-xs text-muted">参与人实时同步</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {sharedProjects.map((p) => (
              <ProjectCard key={p.id} project={p} onOpen={onOpen} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
