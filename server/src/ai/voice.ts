import type { VoiceAction, VoiceResult } from './types.js';

const DAY_MS = 86_400_000;
const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

function at(base: Date, dayOffset: number, hour: number, minute: number): string {
  const d = new Date(base);
  d.setDate(d.getDate() + dayOffset);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function nextWeekday(base: Date, weekday: number, nextWeek: boolean): number {
  const current = base.getDay();
  if (nextWeek) {
    // "下周一" means Monday of the following week, not the nearest Monday.
    const mondayIndex = (current + 6) % 7;
    const targetIndex = (weekday + 6) % 7;
    return 7 - mondayIndex + targetIndex;
  }
  const delta = (weekday - current + 7) % 7;
  return delta === 0 ? 7 : delta;
}

/** Parses Chinese time expressions into an ISO timestamp, or null when absent. */
export function parseWhen(text: string, base = new Date()): string | null {
  const rel = text.match(/(\d+|半)\s*(分钟|分|小时|钟头|天|周)后/);
  if (rel) {
    const raw = rel[1] === '半' ? 0.5 : Number(rel[1]);
    const unit = rel[2];
    const ms =
      unit === '分钟' || unit === '分'
        ? raw * 60_000
        : unit === '小时' || unit === '钟头'
          ? raw * 3_600_000
          : unit === '天'
            ? raw * DAY_MS
            : raw * 7 * DAY_MS;
    return new Date(base.getTime() + ms).toISOString();
  }

  const dayMatch = text.match(/(今天|今晚|明天|后天|大后天|下周一|下周二|下周三|下周四|下周五|下周六|下周日|周[一二三四五六日天])/);
  let dayOffset = 0;
  let hasDay = false;
  if (dayMatch) {
    hasDay = true;
    const token = dayMatch[1];
    if (token === '今天' || token === '今晚') dayOffset = 0;
    else if (token === '明天') dayOffset = 1;
    else if (token === '后天') dayOffset = 2;
    else if (token === '大后天') dayOffset = 3;
    else {
      const isNext = token.startsWith('下');
      const name = token.replace(/^下?周/, '').replace('天', '日');
      const weekday = WEEKDAYS.indexOf(name);
      if (weekday >= 0) dayOffset = nextWeekday(base, weekday, isNext);
    }
  }

  const timeMatch = text.match(/(上午|早上|清晨|中午|下午|傍晚|晚上|夜里|凌晨)?\s*(\d{1,2})\s*(?:点|时|:|：)\s*(?:(\d{1,2})\s*分?)?/);
  if (timeMatch) {
    const period = timeMatch[1] ?? '';
    let hour = Number(timeMatch[2]);
    const minute = timeMatch[3] ? Number(timeMatch[3]) : 0;
    if ((period === '下午' || period === '傍晚' || period === '晚上' || period === '夜里') && hour < 12) hour += 12;
    if (period === '凌晨' && hour === 12) hour = 0;
    if (hour > 23 || minute > 59) return null;
    if (!hasDay) {
      // A time already past today means the user is talking about tomorrow.
      const candidate = new Date(at(base, 0, hour, minute));
      return (candidate.getTime() < base.getTime() ? at(base, 1, hour, minute) : candidate.toISOString());
    }
    return at(base, dayOffset, hour, minute);
  }

  if (hasDay) return at(base, dayOffset, 9, 0);

  const monthDay = text.match(/(\d{1,2})月(\d{1,2})[日号]/);
  if (monthDay) {
    const d = new Date(base);
    d.setMonth(Number(monthDay[1]) - 1, Number(monthDay[2]));
    d.setHours(9, 0, 0, 0);
    if (d.getTime() < base.getTime()) d.setFullYear(d.getFullYear() + 1);
    return d.toISOString();
  }

  return null;
}

function extractName(text: string, verb: RegExp): string {
  const m = text.match(new RegExp(`${verb.source}\\s*([^\\s，,。、的]{1,8})`));
  return m ? m[1] : '';
}

export function ruleVoice(text: string): VoiceResult {
  const t = text.trim();

  if (/(提醒我|记得|别忘了|记得要)/.test(t)) {
    const remindAt = parseWhen(t) ?? new Date(Date.now() + 3_600_000).toISOString();
    const message = t
      .replace(/(请)?(提醒我|记得|别忘了|记得要)/, '')
      .replace(/(\d+|半)\s*(分钟|分|小时|钟头|天|周)后/, '')
      .replace(/(今天|今晚|明天|后天|大后天|下?周[一二三四五六日天])/, '')
      .replace(/(上午|早上|清晨|中午|下午|傍晚|晚上|夜里|凌晨)?\s*\d{1,2}\s*(?:点|时|:|：)\s*(\d{1,2})?分?/, '')
      .replace(/^[，,。、\s的]+|[，,。、\s]+$/g, '')
      .trim();
    const action: VoiceAction = { type: 'create_reminder', message: message || t, remindAt };
    return {
      reply: `好，${formatWhen(remindAt)}提醒你：${action.type === 'create_reminder' ? action.message : ''}`,
      action,
      source: 'rules',
    };
  }

  if (/(交接|交给|转给|移交|接手)/.test(t)) {
    const toName = extractName(t, /(?:交接给|交给|转给|移交给|交接|交给|转给|移交)/);
    const action: VoiceAction = { type: 'handover', toName, projectQuery: t, summary: t, nextSteps: '' };
    return {
      reply: toName ? `好的，我来把这件事交接给${toName}。` : '要交接给谁？告诉我名字。',
      action,
      source: 'rules',
    };
  }

  if (/(催一下|催催|去催|提醒一下|问一下|催)/.test(t)) {
    const toName = extractName(t, /(?:催一下|催催|去催|提醒一下|问一下|催)/);
    const action: VoiceAction = { type: 'nudge', toName, projectQuery: t, message: t };
    return {
      reply: toName ? `好，我去催${toName}。` : '要催谁？告诉我名字。',
      action,
      source: 'rules',
    };
  }

  if (/(新建|创建|开始|启动|立项)/.test(t) && /(项目|任务|流程|计划|事情)/.test(t)) {
    const goal = t.replace(/^(请|帮我|我要)?(新建|创建|开始|启动|立项)(一个|一份)?(项目|任务|流程|计划)?[，,：:\s]*/, '').trim() || t;
    const visibility = /(公司|团队|大家|一起|公开|共享|同事)/.test(t) ? 'shared' : 'private';
    const action: VoiceAction = { type: 'create_project', goal, visibility };
    return { reply: `好，我来把「${goal}」拆成流程。`, action, source: 'rules' };
  }

  if (/(完成|搞定|做完了|已做完|做完了|弄完了)/.test(t)) {
    const action: VoiceAction = { type: 'complete_task', taskQuery: t, projectQuery: t };
    return { reply: '好的，我来标记完成。', action, source: 'rules' };
  }

  if (/(进展|进度|怎么样|到哪了|什么情况|状态|汇报)/.test(t)) {
    const action: VoiceAction = { type: 'progress', projectQuery: t };
    return { reply: '好的，我看一下进展。', action, source: 'rules' };
  }

  return {
    reply: '我可以帮你：把一件事拆成流程、查项目进展、催人、交接工作、设提醒。比如"明天上午九点提醒我交周报"。',
    action: { type: 'none' },
    source: 'rules',
  };
}

export function formatWhen(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
