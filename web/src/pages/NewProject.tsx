import { useState } from 'react';
import { ArrowLeft, Loader2, Lock, Plus, Sparkles, Trash2, Users } from 'lucide-react';
import { api } from '../api';
import type { Plan, PlanStage } from '../types';

const COMPLEXITY_LABEL: Record<string, string> = {
  simple: '简单 · 已精简',
  standard: '常规流程',
  complex: '复杂 · 已加环节',
};

export function NewProject({ onDone, onBack }: { onDone: (id: string) => void; onBack: () => void }) {
  const [goal, setGoal] = useState('');
  const [context, setContext] = useState('');
  const [deadline, setDeadline] = useState('');
  const [visibility, setVisibility] = useState<'private' | 'shared'>('private');
  const [plan, setPlan] = useState<Plan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const decompose = async () => {
    if (!goal.trim()) return;
    setBusy(true);
    setError('');
    try {
      const res = await api.decompose({ goal, context, deadline: deadline ? new Date(deadline).toISOString() : undefined });
      setPlan(res.plan);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const updateStage = (index: number, patch: Partial<PlanStage>) => {
    setPlan((prev) =>
      prev ? { ...prev, stages: prev.stages.map((s, i) => (i === index ? { ...s, ...patch } : s)) } : prev,
    );
  };

  const removeStage = (index: number) => {
    setPlan((prev) => (prev ? { ...prev, stages: prev.stages.filter((_, i) => i !== index) } : prev));
  };

  const addStage = () => {
    setPlan((prev) =>
      prev
        ? {
            ...prev,
            stages: [
              ...prev.stages,
              { title: '新阶段', goal: '', tasks: ['明确这一步要产出什么'], dueInDays: (prev.stages.at(-1)?.dueInDays ?? 7) + 3 },
            ],
          }
        : prev,
    );
  };

  const create = async () => {
    if (!plan || !plan.stages.length) return;
    setBusy(true);
    setError('');
    try {
      const res = await api.createProject({
        goal,
        title: goal.slice(0, 40),
        description: context,
        visibility,
        deadline: deadline ? new Date(deadline).toISOString() : null,
        plan,
      });
      onDone(res.id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <button onClick={onBack} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink-text">
        <ArrowLeft className="h-4 w-4" /> 返回
      </button>

      <div>
        <h1 className="text-xl font-semibold">交给管家一件事</h1>
        <p className="text-sm text-muted mt-1">用大白话说你要做什么，AI 会拆成流程并盯着每一步。</p>
      </div>

      <div className="panel p-5 space-y-4">
        <label className="block">
          <span className="text-xs text-muted">要做的事</span>
          <textarea
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            rows={3}
            placeholder="比如：下周要招一个前端工程师 / 把客厅重新装修一遍 / 筹备一场新品发布会"
            className="mt-1 w-full rounded-lg bg-ink/70 border hairline px-3 py-2.5 text-sm outline-none focus:border-cyan/60"
          />
        </label>

        <label className="block">
          <span className="text-xs text-muted">补充背景（可选）</span>
          <textarea
            value={context}
            onChange={(e) => setContext(e.target.value)}
            rows={2}
            placeholder="预算、时间限制、涉及的人、已经做了什么"
            className="mt-1 w-full rounded-lg bg-ink/70 border hairline px-3 py-2.5 text-sm outline-none focus:border-cyan/60"
          />
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="text-xs text-muted">希望完成时间（可选）</span>
            <input
              type="date"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className="mt-1 w-full rounded-lg bg-ink/70 border hairline px-3 py-2 text-sm outline-none focus:border-cyan/60"
            />
          </label>

          <div>
            <span className="text-xs text-muted">谁能看到</span>
            <div className="mt-1 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setVisibility('private')}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-lg border text-sm ${
                  visibility === 'private' ? 'border-cyan/50 bg-cyan/10 text-cyan' : 'hairline text-muted'
                }`}
              >
                <Lock className="h-3.5 w-3.5" /> 私人
              </button>
              <button
                type="button"
                onClick={() => setVisibility('shared')}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-lg border text-sm ${
                  visibility === 'shared' ? 'border-cyan/50 bg-cyan/10 text-cyan' : 'hairline text-muted'
                }`}
              >
                <Users className="h-3.5 w-3.5" /> 共享
              </button>
            </div>
          </div>
        </div>

        {error && <div className="text-sm text-amber">{error}</div>}

        <button
          onClick={decompose}
          disabled={busy || !goal.trim()}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-cyan text-ink text-sm font-medium disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          {plan ? '重新拆解' : '让 AI 拆解流程'}
        </button>
      </div>

      {plan && (
        <div className="panel p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">{plan.summary}</span>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-cyan/10 border border-cyan/30 text-cyan">
              {COMPLEXITY_LABEL[plan.complexity] ?? plan.complexity}
            </span>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-ink/70 border hairline text-muted">
              {plan.source === 'llm' ? 'AI 模型生成' : '规则引擎生成（未配置模型）'}
            </span>
          </div>
          <p className="text-xs text-muted">{plan.rationale}</p>

          <div className="space-y-3">
            {plan.stages.map((stage, index) => (
              <div key={index} className="rounded-lg border hairline bg-ink/40 p-3 space-y-2">
                <div className="flex items-center gap-2">
                  <span className="num text-xs text-cyan w-6">{String(index + 1).padStart(2, '0')}</span>
                  <input
                    value={stage.title}
                    onChange={(e) => updateStage(index, { title: e.target.value })}
                    className="flex-1 bg-transparent text-sm font-medium outline-none focus:text-cyan"
                  />
                  <span className="num text-[11px] text-muted">第 {stage.dueInDays} 天</span>
                  <button onClick={() => removeStage(index)} className="text-muted hover:text-amber" title="删掉这个阶段">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <input
                  value={stage.goal}
                  onChange={(e) => updateStage(index, { goal: e.target.value })}
                  placeholder="这一步要达成什么"
                  className="w-full bg-transparent text-xs text-muted outline-none"
                />
                <ul className="space-y-1">
                  {stage.tasks.map((task, taskIndex) => (
                    <li key={taskIndex} className="flex items-center gap-2 text-xs">
                      <span className="h-1 w-1 rounded-full bg-muted" />
                      <input
                        value={task}
                        onChange={(e) =>
                          updateStage(index, {
                            tasks: stage.tasks.map((t, i) => (i === taskIndex ? e.target.value : t)),
                          })
                        }
                        className="flex-1 bg-transparent outline-none focus:text-cyan"
                      />
                      <button
                        onClick={() => updateStage(index, { tasks: stage.tasks.filter((_, i) => i !== taskIndex) })}
                        className="text-muted hover:text-amber"
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
                <button
                  onClick={() => updateStage(index, { tasks: [...stage.tasks, '新的待办'] })}
                  className="text-[11px] text-muted hover:text-cyan"
                >
                  + 加一条待办
                </button>
              </div>
            ))}
          </div>

          <div className="flex items-center gap-3">
            <button onClick={addStage} className="inline-flex items-center gap-1 text-xs text-muted hover:text-cyan">
              <Plus className="h-3.5 w-3.5" /> 加一个阶段
            </button>
            <div className="flex-1" />
            <button
              onClick={create}
              disabled={busy || plan.stages.length === 0}
              className="px-4 py-2.5 rounded-lg bg-cyan text-ink text-sm font-medium disabled:opacity-50"
            >
              {busy ? '创建中…' : `按这个流程创建（${plan.stages.length} 步）`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
