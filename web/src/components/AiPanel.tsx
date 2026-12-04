import { useState } from 'react';
import { AlertTriangle, ArrowRight, Loader2, Sparkles } from 'lucide-react';
import { api } from '../api';
import type { Advice, ProjectDetail } from '../types';

const STATUS_BADGE: Record<string, { label: string; style: string }> = {
  on_track: { label: '节奏正常', style: 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10' },
  at_risk: { label: '有风险', style: 'text-amber border-amber/40 bg-amber/10' },
  stalled: { label: '停滞了', style: 'text-amber border-amber/40 bg-amber/10' },
};

const QUICK = ['时间紧，简化一下流程', '这一步太粗了，拆细一点', '加一个风险预案', '加一个评审环节'];

export function AiPanel({
  projectId,
  canEdit,
  onDetail,
}: {
  projectId: string;
  canEdit: boolean;
  onDetail: (detail: ProjectDetail) => void;
}) {
  const [advice, setAdvice] = useState<Advice | null>(null);
  const [instruction, setInstruction] = useState('');
  const [changes, setChanges] = useState<string[]>([]);
  const [busy, setBusy] = useState<'advise' | 'replan' | null>(null);
  const [error, setError] = useState('');

  const runAdvise = async () => {
    setBusy('advise');
    setError('');
    try {
      const res = await api.advise(projectId);
      setAdvice(res.advice);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const runReplan = async (text: string) => {
    if (!text.trim()) return;
    setBusy('replan');
    setError('');
    try {
      const res = await api.replan(projectId, text);
      setChanges(res.changes);
      onDetail(res.detail);
      setInstruction('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="panel p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-medium">
            <Sparkles className="h-4 w-4 text-cyan" /> AI 管家怎么看
          </div>
          <button
            onClick={runAdvise}
            disabled={busy !== null}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan/15 text-cyan border border-cyan/40 text-xs disabled:opacity-50"
          >
            {busy === 'advise' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            分析当前进展
          </button>
        </div>

        {!advice && <p className="text-xs text-muted">点一下，管家会告诉你现在卡在哪、下一步该做什么。</p>}

        {advice && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <span className={`text-[11px] px-2 py-0.5 rounded-full border ${STATUS_BADGE[advice.status].style}`}>
                {STATUS_BADGE[advice.status].label}
              </span>
              <span className="text-[11px] text-muted">{advice.source === 'llm' ? 'AI 模型' : '规则引擎'}</span>
            </div>
            <p className="text-sm leading-relaxed">{advice.message}</p>

            {advice.nextActions.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs text-muted">建议的下一步</div>
                {advice.nextActions.map((action, i) => (
                  <div key={i} className="flex items-start gap-2 text-sm">
                    <ArrowRight className="h-4 w-4 text-cyan shrink-0 mt-0.5" />
                    <span>{action}</span>
                  </div>
                ))}
              </div>
            )}

            {advice.risks.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs text-muted">风险点</div>
                {advice.risks.map((risk, i) => (
                  <div key={i} className="flex items-start gap-2 text-sm text-amber">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{risk}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {canEdit && (
        <div className="panel p-4 space-y-3">
          <div className="text-sm font-medium">让 AI 调整流程</div>
          <p className="text-xs text-muted">可以加环节、砍环节、把某一步拆细。已完成的阶段不会被改动。</p>

          <div className="flex flex-wrap gap-1.5">
            {QUICK.map((text) => (
              <button
                key={text}
                onClick={() => runReplan(text)}
                disabled={busy !== null}
                className="text-[11px] px-2.5 py-1 rounded-full border hairline text-muted hover:text-cyan hover:border-cyan/40 disabled:opacity-50"
              >
                {text}
              </button>
            ))}
          </div>

          <div className="flex gap-2">
            <input
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && runReplan(instruction)}
              placeholder="用大白话说想怎么改"
              className="flex-1 rounded-lg bg-ink/70 border hairline px-3 py-2 text-xs outline-none focus:border-cyan/60"
            />
            <button
              onClick={() => runReplan(instruction)}
              disabled={busy !== null || !instruction.trim()}
              className="px-3 py-2 rounded-lg bg-cyan text-ink text-xs font-medium disabled:opacity-50"
            >
              {busy === 'replan' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : '调整'}
            </button>
          </div>

          {changes.length > 0 && (
            <div className="rounded-lg border border-cyan/30 bg-cyan/5 p-3 space-y-1">
              <div className="text-xs text-cyan">这次改了：</div>
              {changes.map((change, i) => (
                <div key={i} className="text-xs text-ink-text">
                  · {change}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {error && <div className="text-xs text-amber">{error}</div>}
    </div>
  );
}
