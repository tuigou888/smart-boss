import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectComplexity, ruleAdvise, rulePlan, ruleReplan } from '../src/ai/rules.js';
import { parseWhen, ruleVoice } from '../src/ai/voice.js';

test('常规项目拆成 5-6 步', () => {
  const plan = rulePlan('招聘一个前端工程师');
  assert.equal(plan.complexity, 'standard');
  assert.ok(plan.stages.length >= 5 && plan.stages.length <= 6, `实际 ${plan.stages.length} 步`);
  assert.ok(plan.stages.every((s) => s.tasks.length >= 2));
});

test('简单的事压缩到 3 步', () => {
  const plan = rulePlan('买牛奶');
  assert.equal(plan.complexity, 'simple');
  assert.equal(plan.stages.length, 3);
});

test('复杂项目会加环节', () => {
  const plan = rulePlan('跨部门大型系统迁移全流程');
  assert.equal(plan.complexity, 'complex');
  assert.ok(plan.stages.length >= 7, `实际 ${plan.stages.length} 步`);
  assert.ok(plan.stages.some((s) => s.title.includes('风险')));
  assert.ok(plan.stages.some((s) => s.title.includes('评审')));
});

test('dueInDays 递增', () => {
  const plan = rulePlan('筹备一场新品发布会');
  const days = plan.stages.map((s) => s.dueInDays);
  assert.deepEqual(days, [...days].sort((a, b) => a - b));
});

test('复杂度判断', () => {
  assert.equal(detectComplexity('订机票'), 'simple');
  assert.equal(detectComplexity('组织一次团队建设活动'), 'standard');
  assert.equal(detectComplexity('年度合规审计，跨部门配合'), 'complex');
});

test('阻塞的阶段会被拆成排查和继续两段', () => {
  const snapshot = {
    title: '采购服务器',
    goal: '买到合适的服务器',
    description: '',
    stages: [
      { id: 'a', title: '需求确认', goal: '', status: 'done', tasks: [] },
      { id: 'b', title: '供应商评审', goal: '选出供应商', status: 'blocked', tasks: [{ title: '回收报价', status: 'todo' }] },
    ],
    members: [],
  };
  const result = ruleReplan(snapshot, '现在该怎么调整');
  const split = result.ops.find((op) => op.op === 'split');
  assert.ok(split && split.op === 'split');
  assert.equal(split.into.length, 2);
  assert.ok(split.into[0].title.includes('排查阻塞'));
});

test('要求精简时删掉未启动的阶段', () => {
  const snapshot = {
    title: '装修客厅',
    goal: '装好客厅',
    description: '',
    stages: [
      { id: 'a', title: '需求与预算', goal: '', status: 'active', tasks: [{ title: '梳理需求', status: 'doing' }] },
      { id: 'b', title: '设计与选材', goal: '', status: 'pending', tasks: [{ title: '对比方案', status: 'todo' }] },
      { id: 'c', title: '验收与整改', goal: '', status: 'pending', tasks: [{ title: '逐项验收', status: 'todo' }] },
    ],
    members: [],
  };
  const result = ruleReplan(snapshot, '时间来不及了，简化一下');
  const remove = result.ops.find((op) => op.op === 'remove');
  assert.ok(remove && remove.op === 'remove');
  assert.equal(remove.id, 'c');
});

test('进度建议会指出风险', () => {
  const past = new Date(Date.now() - 86_400_000).toISOString();
  const advice = ruleAdvise({
    title: '项目',
    goal: '目标',
    description: '',
    stages: [
      { id: 'a', title: '第一阶段', goal: '', status: 'active', dueAt: past, tasks: [{ title: '干活', status: 'todo' }] },
    ],
    members: [],
  });
  assert.equal(advice.status, 'at_risk');
  assert.ok(advice.risks.some((r) => r.includes('超过')));
  assert.deepEqual(advice.nextActions, ['干活']);
});

test('时间解析', () => {
  const base = new Date(2026, 11, 4, 10, 0, 0);

  const in30 = parseWhen('30分钟后提醒我', base)!;
  assert.equal(new Date(in30).getHours(), 10);
  assert.equal(new Date(in30).getMinutes(), 30);

  const tomorrow = parseWhen('明天上午9点提醒我交周报', base)!;
  assert.equal(new Date(tomorrow).getDate(), 5);
  assert.equal(new Date(tomorrow).getHours(), 9);

  const afternoon = parseWhen('今天下午3点开会', base)!;
  assert.equal(new Date(afternoon).getHours(), 15);

  const past = parseWhen('8点开会', base)!;
  assert.equal(new Date(past).getDate(), 5, '已经过去的时刻应落到明天');

  const nextMonday = parseWhen('下周一提醒我', base)!;
  assert.equal(new Date(nextMonday).getDay(), 1);
  assert.equal(new Date(nextMonday).getDate(), 7);
});

test('语音意图识别', () => {
  assert.equal(ruleVoice('明天上午九点提醒我交周报').action.type, 'create_reminder');
  assert.equal(ruleVoice('招聘项目进展怎么样').action.type, 'progress');
  assert.equal(ruleVoice('催一下老王').action.type, 'nudge');
  assert.equal(ruleVoice('把报价单交给小李').action.type, 'handover');
  assert.equal(ruleVoice('新建一个项目：筹备年会').action.type, 'create_project');
  assert.equal(ruleVoice('今天天气不错').action.type, 'none');
});

test('发布会走活动流程，不是软件交付流程', () => {
  const plan = rulePlan('筹备一场新品发布会');
  assert.ok(plan.stages.some((s) => s.title.includes('场地')), plan.stages.map((s) => s.title).join(' / '));
  assert.ok(plan.rationale.includes('活动'));
});
