import { chatJson } from './llm.js';
import { detectComplexity, ruleAdvise, rulePlan, ruleReplan } from './rules.js';
import { ruleVoice } from './voice.js';
import type { Advice, Complexity, Plan, PlanStage, ProjectSnapshot, Replan, ReplanOp, VoiceResult } from './types.js';

const clampInt = (value: unknown, min: number, max: number, fallback: number) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
};

const cleanText = (value: unknown, max = 120): string =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

function normalizeStages(raw: unknown): PlanStage[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const stages: PlanStage[] = [];
  for (const item of raw.slice(0, 10)) {
    const title = cleanText(item?.title, 40);
    if (!title) continue;
    const tasks = Array.isArray(item?.tasks)
      ? item.tasks.map((t: unknown) => cleanText(t, 60)).filter(Boolean).slice(0, 6)
      : [];
    stages.push({
      title,
      goal: cleanText(item?.goal, 120),
      tasks: tasks.length ? tasks : [`完成「${title}」`],
      dueInDays: clampInt(item?.dueInDays, 1, 365, 7),
    });
  }
  return stages.length ? stages : null;
}

export async function planGoal(goal: string, context = '', deadline?: string | null): Promise<Plan> {
  const complexity = detectComplexity(goal, context);
  const raw = await chatJson(
    `你是个人管家 AI，把用户的目标拆解成可执行的工作流。
规则：
- 常规项目拆成 5-6 个阶段；事情简单就压缩到 2-3 个阶段；事情复杂（跨部门、多方、周期长）就增加到 7-9 个阶段。
- 每个阶段给出 2-5 条具体、可执行的待办，动宾开头，不要空话。
- dueInDays 表示从今天起该阶段建议完成的第几天，必须递增。
- 全部用简体中文。
只返回 JSON：{"summary":"一句话","complexity":"simple|standard|complex","rationale":"为什么这样拆","stages":[{"title":"","goal":"","tasks":[""],"dueInDays":3}]}`,
    `目标：${goal}\n补充背景：${context || '无'}\n期望完成时间：${deadline || '未指定'}\n我的判断：复杂度 ${complexity}`,
  );

  if (raw) {
    const stages = normalizeStages(raw.stages);
    if (stages) {
      return {
        summary: cleanText(raw.summary, 120) || `将「${goal}」拆解为 ${stages.length} 个阶段`,
        complexity: (['simple', 'standard', 'complex'].includes(raw.complexity) ? raw.complexity : complexity) as Complexity,
        rationale: cleanText(raw.rationale, 300) || '由 AI 根据目标复杂度拆解。',
        stages,
        source: 'llm',
      };
    }
  }
  return rulePlan(goal, context);
}

export async function replan(snapshot: ProjectSnapshot, instruction: string): Promise<Replan> {
  const stageLines = snapshot.stages
    .map(
      (s) =>
        `- id=${s.id} 「${s.title}」 status=${s.status} 目标=${s.goal || '无'} 待办=${s.tasks
          .map((t) => `${t.title}(${t.status})`)
          .join('、') || '无'}`,
    )
    .join('\n');

  const raw = await chatJson(
    `你是个人管家 AI，负责根据项目进展调整工作流。
可用操作：
- {"op":"update","id":"","title":"","goal":"","dueInDays":n} 修改阶段
- {"op":"add","title":"","goal":"","tasks":[""],"afterId":"阶段id"} 新增阶段
- {"op":"remove","id":"","reason":""} 删除阶段
- {"op":"split","id":"","into":[{"title":"","goal":"","tasks":[""]}]} 把一个阶段拆成多个
- {"op":"tasks","id":"","tasks":[""]} 给已有阶段追加待办
要求：不要删除已完成（status=done）的阶段；改动要贴合用户指令；简体中文。
只返回 JSON：{"summary":"这次改了什么","ops":[...]}`,
    `项目：${snapshot.title}\n目标：${snapshot.goal}\n现有阶段：\n${stageLines}\n用户指令：${instruction}`,
  );

  if (raw && Array.isArray(raw.ops) && raw.ops.length) {
    const ops = raw.ops
      .map((op: any): ReplanOp | null => {
        const id = cleanText(op?.id, 60);
        switch (op?.op) {
          case 'update':
            return id ? { op: 'update', id, title: cleanText(op.title, 40) || undefined, goal: cleanText(op.goal, 120) || undefined, dueInDays: Number.isFinite(Number(op.dueInDays)) ? clampInt(op.dueInDays, 1, 365, 7) : undefined } : null;
          case 'add': {
            const title = cleanText(op.title, 40);
            if (!title) return null;
            return {
              op: 'add',
              title,
              goal: cleanText(op.goal, 120),
              tasks: Array.isArray(op.tasks) ? op.tasks.map((t: unknown) => cleanText(t, 60)).filter(Boolean).slice(0, 6) : [],
              afterId: cleanText(op.afterId, 60) || undefined,
            };
          }
          case 'remove':
            return id ? { op: 'remove', id, reason: cleanText(op.reason, 120) || '按指令移除' } : null;
          case 'split': {
            const into = Array.isArray(op.into) ? normalizeStages(op.into) : null;
            return id && into && into.length >= 2 ? { op: 'split', id, into: into.map(({ title, goal, tasks }) => ({ title, goal, tasks })) } : null;
          }
          case 'tasks':
            return id && Array.isArray(op.tasks)
              ? { op: 'tasks', id, tasks: op.tasks.map((t: unknown) => cleanText(t, 60)).filter(Boolean).slice(0, 6) }
              : null;
          default:
            return null;
        }
      })
      .filter((op: ReplanOp | null): op is ReplanOp => op !== null);

    if (ops.length) return { summary: cleanText(raw.summary, 300) || '已调整流程', ops, source: 'llm' };
  }
  return ruleReplan(snapshot, instruction);
}

export async function advise(snapshot: ProjectSnapshot): Promise<Advice> {
  const stageLines = snapshot.stages
    .map((s) => `- 「${s.title}」 status=${s.status} 截止=${s.dueAt || '未设'} 待办=${s.tasks.map((t) => `${t.title}(${t.status})`).join('、') || '无'}`)
    .join('\n');

  const raw = await chatJson(
    `你是个人管家 AI，负责盯项目进度并推动它往前走。
判断当前状态，给出最多 3 条最该做的下一步动作，以及风险点。简体中文，直说重点。
只返回 JSON：{"status":"on_track|at_risk|stalled","nextActions":[""],"risks":[""],"message":"两三句点评"}`,
    `项目：${snapshot.title}\n目标：${snapshot.goal}\n阶段：\n${stageLines}\n参与人：${snapshot.members.map((m) => m.name).join('、') || '仅自己'}`,
  );

  if (raw && Array.isArray(raw.nextActions)) {
    const nextActions = raw.nextActions.map((t: unknown) => cleanText(t, 80)).filter(Boolean).slice(0, 3);
    const risks = Array.isArray(raw.risks) ? raw.risks.map((t: unknown) => cleanText(t, 120)).filter(Boolean).slice(0, 5) : [];
    const status = ['on_track', 'at_risk', 'stalled'].includes(raw.status) ? raw.status : 'on_track';
    if (nextActions.length || risks.length) {
      return { status, nextActions, risks, message: cleanText(raw.message, 300) || '已分析当前进展。', source: 'llm' };
    }
  }
  return ruleAdvise(snapshot);
}

export async function interpretVoice(text: string, hint: { now: string; projects: string[]; contacts: string[] }): Promise<VoiceResult> {
  const raw = await chatJson(
    `你是个人管家 AI，把用户的一句话变成一个动作。简体中文。
可选动作：
- {"type":"create_reminder","message":"","remindAt":"ISO 时间"}
- {"type":"progress","projectQuery":""}
- {"type":"nudge","toName":"","projectQuery":"","message":""}
- {"type":"handover","toName":"","projectQuery":"","summary":"","nextSteps":""}
- {"type":"create_project","goal":"","visibility":"private|shared"}
- {"type":"complete_task","taskQuery":"","projectQuery":""}
- {"type":"none"}
reply 是你要对用户说的话（会被语音播报，一两句）。
只返回 JSON：{"reply":"","action":{...}}`,
    `当前时间：${hint.now}\n我的项目：${hint.projects.join('、') || '无'}\n联系人：${hint.contacts.join('、') || '无'}\n用户说：${text}`,
  );

  if (raw && raw.action && typeof raw.action.type === 'string') {
    const action = raw.action;
    const reply = cleanText(raw.reply, 300) || '好的。';
    switch (action.type) {
      case 'create_reminder': {
        const remindAt = Number.isFinite(Date.parse(action.remindAt)) ? new Date(action.remindAt).toISOString() : null;
        if (remindAt) return { reply, action: { type: 'create_reminder', message: cleanText(action.message, 200) || text, remindAt }, source: 'llm' };
        break;
      }
      case 'progress':
        return { reply, action: { type: 'progress', projectQuery: cleanText(action.projectQuery, 60) }, source: 'llm' };
      case 'nudge':
        return {
          reply,
          action: { type: 'nudge', toName: cleanText(action.toName, 40), projectQuery: cleanText(action.projectQuery, 60), message: cleanText(action.message, 200) || text },
          source: 'llm',
        };
      case 'handover':
        return {
          reply,
          action: {
            type: 'handover',
            toName: cleanText(action.toName, 40),
            projectQuery: cleanText(action.projectQuery, 60),
            summary: cleanText(action.summary, 300) || text,
            nextSteps: cleanText(action.nextSteps, 300),
          },
          source: 'llm',
        };
      case 'create_project':
        return {
          reply,
          action: { type: 'create_project', goal: cleanText(action.goal, 200) || text, visibility: action.visibility === 'shared' ? 'shared' : 'private' },
          source: 'llm',
        };
      case 'complete_task':
        return {
          reply,
          action: { type: 'complete_task', taskQuery: cleanText(action.taskQuery, 80), projectQuery: cleanText(action.projectQuery, 60) },
          source: 'llm',
        };
      case 'none':
        return { reply, action: { type: 'none' }, source: 'llm' };
    }
  }
  return ruleVoice(text);
}
