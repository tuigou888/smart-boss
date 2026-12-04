import type { Advice, Complexity, Plan, PlanStage, ProjectSnapshot, Replan, ReplanOp, SnapshotStage } from './types.js';

const stage = (title: string, goal: string, tasks: string[], dueInDays: number): PlanStage => ({
  title,
  goal,
  tasks,
  dueInDays,
});

const TEMPLATES: { key: string; match: RegExp; stages: PlanStage[] }[] = [
  {
    key: 'recruit',
    match: /(招聘|面试|招人|录用|候选人|入职|猎头)/,
    stages: [
      stage('需求确认与画像', '把岗位、预算、到岗时间谈死', ['明确岗位职责与硬性条件', '确定薪资范围与招聘预算', '确定到岗时间与面试官'], 3),
      stage('渠道发布与筛选', '拿到足够多且合适的候选人', ['选择招聘渠道并发布职位', '收集并初筛简历', '与候选人约定面试时间'], 7),
      stage('面试与评估', '对候选人形成可比结论', ['安排初试', '组织复试与专业评估', '汇总面试评价并排序'], 12),
      stage('谈薪与录用', '把意向变成正式录用', ['与候选人沟通薪资与期望', '发起录用审批', '发放录用通知'], 16),
      stage('入职准备', '让新人第一天就能开工', ['准备合同与入职材料', '协调工位、账号与设备', '安排入职引导人'], 20),
      stage('试用期跟进', '确认人岗匹配', ['设定试用期目标', '定期沟通反馈', '试用期评估与转正'], 60),
    ],
  },
  {
    key: 'procure',
    match: /(采购|供应商|招标|询价|比价|询比价|选型)/,
    stages: [
      stage('需求与预算确认', '明确买什么、买多少、花多少', ['梳理规格与数量', '确认预算与审批路径', '明确交付时间与验收标准'], 3),
      stage('供应商寻源', '找到足够多的合格供应商', ['收集潜在供应商名单', '初步资质核查', '发出询价邀请'], 8),
      stage('询比价与评审', '选出性价比最优的方案', ['回收报价并做对比表', '组织评审或招标会', '确定中标供应商'], 15),
      stage('合同签署', '把口头条件落到纸面', ['起草合同与条款确认', '法务或财务审核', '双方签署'], 22),
      stage('到货与验收', '确认交付符合约定', ['跟进发货与到货', '组织验收并记录问题', '处理退换或整改'], 35),
      stage('付款与复盘', '收尾并沉淀供应商评价', ['提交付款申请', '归档合同与验收单', '更新供应商评价'], 45),
    ],
  },
  {
    key: 'delivery',
    match: /(上线|发布(?!会)|部署|开发|交付|迭代|系统|平台|迁移|重构|需求|改造|接入)/,
    stages: [
      stage('需求澄清与范围', '把要做和不做写清楚', ['梳理核心需求与使用场景', '确认范围边界与不做事项', '对齐验收标准'], 3),
      stage('方案与技术设计', '确定怎么做的路径', ['输出方案设计', '评估技术风险与依赖', '评审并定稿'], 8),
      stage('开发实现', '把方案变成可运行的东西', ['拆分开发任务并排期', '完成核心功能开发', '完成自测与代码评审'], 20),
      stage('联调与测试', '证明它是对的', ['准备测试环境与数据', '执行功能与回归测试', '修复缺陷并复测'], 27),
      stage('灰度上线与观察', '小范围验证后放量', ['制定上线与回滚方案', '灰度发布并监控指标', '全量上线'], 32),
      stage('验收与复盘', '交付确认并沉淀经验', ['组织验收并签署确认', '归档文档与配置', '复盘问题与改进项'], 38),
    ],
  },
  {
    key: 'event',
    match: /(活动|会议|发布会|团建|年会|沙龙|展会|庆典)/,
    stages: [
      stage('目标与预算', '明确要达成什么', ['明确活动目标与受众', '确定预算上限', '确定日期与形式'], 3),
      stage('方案与场地', '把框架和场地定下来', ['输出活动方案', '比选并预订场地', '确认流程与时间表'], 10),
      stage('物料与邀约', '让参与者和物料到位', ['设计并制作物料', '发出邀请并统计出席', '确认供应商与设备'], 18),
      stage('现场执行', '按时间表跑完流程', ['现场签到与引导', '按流程控场', '处理突发情况'], 21),
      stage('收尾与复盘', '收尾并总结', ['场地与物料清点', '费用结算', '输出复盘与改进项'], 25),
    ],
  },
  {
    key: 'travel',
    match: /(差旅|出差|出行|机票|酒店|签证|行程|度假)/,
    stages: [
      stage('行程与预算确认', '把时间地点和预算定下来', ['确认出差时间与地点', '确认预算与审批', '明确行程目标'], 2),
      stage('机票酒店预订', '把票和房锁住', ['比价并预订机票', '预订酒店', '确认接送与行程单'], 6),
      stage('出行准备', '材料齐备、家里安排好', ['准备证件与材料', '整理行李与设备', '安排工作交接'], 8),
      stage('行程中跟进', '确保行程按计划推进', ['确认每日安排', '处理临时变更', '记录费用凭证'], 12),
      stage('归来报销与复盘', '收尾闭环', ['整理票据并提交报销', '归档行程材料', '总结行程成果'], 16),
    ],
  },
  {
    key: 'home',
    match: /(装修|搬家|维修|保洁|家电|房屋|租房|买房)/,
    stages: [
      stage('需求与预算', '明确要改成什么样', ['梳理需求清单', '确定预算范围', '确定时间要求'], 3),
      stage('设计与选材', '把方案和材料定下来', ['对比方案与报价', '选定材料与品牌', '确认施工或搬运方'], 10),
      stage('施工或搬运', '按方案执行', ['确认施工时间表', '跟进施工进度', '处理现场问题'], 25),
      stage('验收与整改', '确认达到预期', ['逐项验收', '记录并整改问题', '复验确认'], 32),
      stage('结算与收尾', '付款并归档', ['核对费用并结算', '保留质保与凭证', '总结经验'], 36),
    ],
  },
  {
    key: 'study',
    match: /(学习|考试|论文|课程|读书|备考|证书|研究)/,
    stages: [
      stage('目标拆解与基线', '知道要达到什么水平', ['明确考试或学习目标', '评估当前水平', '确定可用时间'], 3),
      stage('资料收集', '把弹药备齐', ['收集教材与题库', '筛选高质量资料', '建立笔记结构'], 7),
      stage('计划执行', '按节奏推进', ['制定周计划', '完成每日学习任务', '定期整理笔记'], 30),
      stage('模拟与复盘', '检验真实水平', ['完成模拟题或演练', '分析错题与薄弱点', '调整计划'], 45),
      stage('冲刺与总结', '临门一脚', ['集中突破薄弱环节', '保持作息与状态', '总结方法与经验'], 55),
    ],
  },
  {
    key: 'admin',
    match: /(报销|审批|合同|法务|盖章|证件|落户|医保|社保|资质)/,
    stages: [
      stage('材料准备', '把材料一次备齐', ['确认所需材料清单', '收集并核对材料', '填写表单'], 2),
      stage('提交与审批跟进', '推动流程往前走', ['提交申请', '跟进审批人', '记录进度'], 5),
      stage('补件与反馈', '处理退回与补充', ['按反馈补齐材料', '重新提交', '确认受理'], 8),
      stage('归档与确认', '确认办结', ['确认结果', '归档凭证', '更新相关记录'], 12),
    ],
  },
  {
    key: 'life',
    match: /(缴费|体检|预约|取件|快递|宠物|保养|年检|理发|银行)/,
    stages: [
      stage('确认事项与时间', '搞清楚要办什么', ['确认办理内容', '确认截止时间', '确认所需材料'], 1),
      stage('预约或准备', '把前置条件解决', ['完成预约', '准备材料或费用', '确认办理地点'], 2),
      stage('办理', '把事办掉', ['按预约时间办理', '现场确认结果', '留存凭证'], 3),
      stage('确认结果', '确保真的办完了', ['核对办理结果', '处理遗留问题', '设置后续提醒'], 4),
    ],
  },
  {
    key: 'generic',
    match: /.*/,
    stages: [
      stage('明确目标与范围', '把目标和边界说清楚', ['明确最终要达成的结果', '确认范围与不做事项', '确定时间与预算'], 2),
      stage('制定计划与分工', '把路径和责任人定下来', ['拆解关键任务', '确定负责人与时间', '确认协作方式'], 5),
      stage('资源准备', '把需要的东西备齐', ['准备所需材料或资源', '确认外部依赖', '排除前置障碍'], 9),
      stage('执行推进', '按计划往前做', ['完成核心任务', '同步进展与问题', '处理偏差'], 18),
      stage('检查验收', '确认结果达标', ['对照标准自查', '组织验收或确认', '整改未达标项'], 22),
      stage('复盘收尾', '收尾并沉淀', ['归档成果与材料', '总结经验与问题', '确认后续动作'], 26),
    ],
  },
];

const COMPLEX_HINT = /(跨部门|大型|复杂|全流程|多方|招标|并购|上市|迁移|重构|合规|审计|年度|整体|集团)/;
const SIMPLE_HINT = /(买|订|缴|取|还|预约|提醒|顺手|简单|一下|帮我)/;

const TEMPLATE_LABEL: Record<string, string> = {
  recruit: '招聘',
  procure: '采购',
  delivery: '项目交付',
  event: '活动',
  travel: '差旅',
  home: '居家',
  study: '学习',
  admin: '行政',
  life: '生活',
  generic: '通用',
};

export function detectComplexity(goal: string, context = ''): Complexity {
  const text = `${goal} ${context}`;
  if (COMPLEX_HINT.test(text) || text.length > 90) return 'complex';
  if (goal.length <= 8 || (SIMPLE_HINT.test(goal) && goal.length <= 16)) return 'simple';
  return 'standard';
}

function pickTemplate(goal: string, context: string) {
  const text = `${goal} ${context}`;
  return TEMPLATES.find((t) => t.match.test(text)) ?? TEMPLATES[TEMPLATES.length - 1];
}

function compress(stages: PlanStage[]): PlanStage[] {
  const first = stages[0];
  const middle = stages[Math.floor(stages.length / 2)];
  const last = stages[stages.length - 1];
  return [
    { ...first, tasks: first.tasks.slice(0, 2), dueInDays: 1 },
    { ...middle, title: '办理与执行', tasks: middle.tasks.slice(0, 2), dueInDays: 2 },
    { ...last, title: '确认结果', tasks: last.tasks.slice(0, 2), dueInDays: 3 },
  ];
}

function expand(stages: PlanStage[]): PlanStage[] {
  const out: PlanStage[] = [];
  stages.forEach((s, i) => {
    out.push(s);
    if (i === 0) {
      out.push(
        stage(
          '风险预案与对齐',
          '提前想清楚会卡在哪、谁拍板',
          ['识别关键风险与依赖', '明确决策人与升级路径', '约定同步节奏与沟通方式'],
          s.dueInDays + 2,
        ),
      );
    }
    if (i === stages.length - 2) {
      out.push(
        stage(
          '阶段评审与里程碑',
          '中途确认方向没跑偏',
          ['组织阶段评审', '确认里程碑达成情况', '根据评审调整后续计划'],
          s.dueInDays + 2,
        ),
      );
    }
  });
  return out;
}

export function rulePlan(goal: string, context = ''): Plan {
  const tpl = pickTemplate(goal, context);
  const complexity = detectComplexity(goal, context);

  let stages = tpl.stages.map((s) => ({ ...s, tasks: [...s.tasks] }));
  if (complexity === 'simple') stages = compress(stages);
  if (complexity === 'complex') stages = expand(stages);

  const rationale =
    complexity === 'simple'
      ? '这件事比较直接，压缩成 3 步：先准备、再办掉、最后确认结果。'
      : complexity === 'complex'
        ? `按「${TEMPLATE_LABEL[tpl.key]}」类项目拆解，并额外加入风险预案与阶段评审两个环节，便于全程跟进。`
        : `按「${TEMPLATE_LABEL[tpl.key]}」类项目的常规流程拆解，共 ${stages.length} 步。`;

  return {
    summary: `将「${goal}」拆解为 ${stages.length} 个阶段`,
    complexity,
    rationale,
    stages,
    source: 'rules',
  };
}

const currentStage = (stages: SnapshotStage[]) =>
  stages.find((s) => s.status === 'active') ?? stages.find((s) => s.status !== 'done');

export function ruleReplan(snapshot: ProjectSnapshot, instruction: string): Replan {
  const ops: ReplanOp[] = [];
  const notes: string[] = [];
  const current = currentStage(snapshot.stages);
  const blocked = snapshot.stages.find((s) => s.status === 'blocked');

  if (blocked) {
    const open = blocked.tasks.filter((t) => t.status !== 'done').map((t) => t.title);
    ops.push({
      op: 'split',
      id: blocked.id,
      into: [
        {
          title: `排查阻塞：${blocked.title}`,
          goal: '找出卡点并给出可行方案',
          tasks: ['确认阻塞的真实原因', '列出可行方案并选定', '同步相关方并确认恢复时间'],
        },
        {
          title: `${blocked.title}（继续）`,
          goal: blocked.goal,
          tasks: open.length ? open : ['按新方案继续推进', '确认阻塞已解除'],
        },
      ],
    });
    notes.push(`把阻塞的「${blocked.title}」拆成"排查"和"继续"两段，先解卡再往下走`);
  }

  if (/(简化|精简|来不及|太快|压缩|减少|砍)/.test(instruction)) {
    const removable = snapshot.stages.filter(
      (s) => s.status === 'pending' && s.id !== current?.id && s.tasks.every((t) => t.status === 'todo'),
    );
    if (removable.length) {
      const drop = removable[removable.length - 1];
      ops.push({ op: 'remove', id: drop.id, reason: '按精简要求合并到相邻阶段' });
      notes.push(`去掉尚未启动的「${drop.title}」`);
    } else {
      notes.push('没有可安全合并的阶段，保持现有流程');
    }
  } else if (/(拆细|详细|细化|不够|太粗|再拆)/.test(instruction)) {
    const target = current ?? snapshot.stages[snapshot.stages.length - 1];
    if (target) {
      const open = target.tasks.filter((t) => t.status !== 'done').map((t) => t.title);
      const half = Math.max(1, Math.ceil(open.length / 2));
      ops.push({
        op: 'split',
        id: target.id,
        into: [
          {
            title: `${target.title}（一）`,
            goal: target.goal,
            tasks: open.slice(0, half).concat(open.length ? [] : ['明确本段具体产出', '完成前半段任务']),
          },
          {
            title: `${target.title}（二）`,
            goal: `${target.goal}（收尾）`,
            tasks: open.slice(half).concat(['确认前半段产出', '完成后半段任务', '输出本阶段结论']),
          },
        ],
      });
      notes.push(`把「${target.title}」拆细成两段`);
    }
  } else if (/(风险|预案|应急)/.test(instruction)) {
    ops.push({
      op: 'add',
      title: '风险预案',
      goal: '提前准备 Plan B',
      tasks: ['识别可能出问题的环节', '为高风险项准备替代方案', '明确触发预案的判断标准'],
      afterId: current?.id,
    });
    notes.push('新增风险预案阶段');
  } else if (/(增加|补充|加上|加个|还需要|加一)/.test(instruction)) {
    const title = /(测试|验收)/.test(instruction) ? '专项测试与验收' : /(培训|宣贯)/.test(instruction) ? '培训与宣贯' : '评审与对齐';
    ops.push({
      op: 'add',
      title,
      goal: `按要求补充「${title}」环节`,
      tasks: [`明确${title}的标准与范围`, `组织${title}`, '记录结论并跟踪改进项'],
      afterId: current?.id,
    });
    notes.push(`新增「${title}」阶段`);
  } else if (!ops.length) {
    if (!current) {
      ops.push({
        op: 'add',
        title: '复盘与沉淀',
        goal: '把经验留下来',
        tasks: ['回顾目标达成情况', '总结做得好的与要改的', '归档关键材料'],
      });
      notes.push('所有阶段已完成，追加复盘阶段');
    } else {
      ops.push({
        op: 'tasks',
        id: current.id,
        tasks: [`确认「${current.title}」的下一步具体动作`, '同步当前进展给相关人'],
      });
      notes.push(`为「${current.title}」补充下一步待办`);
    }
  }

  return { summary: notes.join('；') || '已根据当前进展调整流程', ops, source: 'rules' };
}

export function ruleAdvise(snapshot: ProjectSnapshot): Advice {
  const nowMs = Date.now();
  const total = snapshot.stages.length || 1;
  const done = snapshot.stages.filter((s) => s.status === 'done').length;
  const current = currentStage(snapshot.stages);
  const risks: string[] = [];

  for (const s of snapshot.stages) {
    if (s.status === 'done') continue;
    if (s.status === 'blocked') risks.push(`「${s.title}」处于阻塞状态，需要先解卡`);
    if (s.dueAt && new Date(s.dueAt).getTime() < nowMs) risks.push(`「${s.title}」已超过计划时间`);
  }
  if (current && !current.tasks.some((t) => t.status !== 'done')) {
    risks.push(`「${current.title}」还没有可执行的待办`);
  }

  const nextActions = current
    ? current.tasks.filter((t) => t.status !== 'done').slice(0, 3).map((t) => t.title)
    : [];

  const idleHours = snapshot.updatedAt ? (nowMs - new Date(snapshot.updatedAt).getTime()) / 3_600_000 : 0;
  const status: Advice['status'] = risks.length
    ? 'at_risk'
    : idleHours >= 24
      ? 'stalled'
      : 'on_track';

  const message = !current
    ? `全部 ${total} 个阶段已完成，可以收尾归档了。`
    : status === 'at_risk'
      ? `当前在「${current.title}」，进度 ${done}/${total}。有 ${risks.length} 个风险点需要处理，建议先解卡再往下推。`
      : status === 'stalled'
        ? `当前在「${current.title}」，已经 ${Math.round(idleHours)} 小时没有更新，建议推进一下或调整计划。`
        : `当前在「${current.title}」，进度 ${done}/${total}，节奏正常，继续保持。`;

  return {
    status,
    nextActions: nextActions.length ? nextActions : current ? [`为「${current.title}」补充具体待办`] : [],
    risks,
    message,
    source: 'rules',
  };
}
