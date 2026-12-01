'use strict';

/* 小步 · nine single-shot tools.
   AI is optional; every tool has a deterministic local fallback so the
   desktop app stays usable without an API key. */

const ai = require('./ai');

const MAX_INPUT = 4000;
const AI_CALLS_PER_MINUTE = 12;
let aiCallTimes = [];

const SYSTEM_BASE = [
  '你是「小步」，一个只做一件小事的桌面工具。',
  '硬规则：不编事实，不承诺，不评判用户人格，不说教。',
  '使用简体中文，语言克制、具体、可执行。',
  '不要输出 Markdown 代码块，不要寒暄，不要询问是否继续。',
  '严格返回调用方要求的 JSON 结构。',
].join('');

const TOOLS = {
  magic: {
    prompt: [
      '把用户给的任务拆成可执行的步骤树，只拆一层，每个步骤可以附带更小的子动作。',
      'spice 1 表示 3-4 个大步；spice 5 表示尽量拆到原子动作。',
      '步骤必须是动词开头的具体动作，不要写“保持积极”“相信自己”这类空话。',
      '如果 mode 是 expand，只拆 parent 这一项，不要重拆整棵树。',
      'steps 控制在 2-12 个；不是所有步骤都需要 subtasks，subtasks 可以为空数组。',
    ].join(''),
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        steps: {
          type: 'array',
          minItems: 1,
          maxItems: 12,
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              text: { type: 'string' },
              subtasks: { type: 'array', maxItems: 8, items: { type: 'string' } },
            },
            required: ['text', 'subtasks'],
          },
        },
      },
      required: ['steps'],
    },
  },
  formalizer: {
    prompt: [
      '按用户选择的语气改写输入。保留原意、事实、数字、日期和承诺边界。',
      '绝不能添加原文没有的数字、日期、人名、承诺或结论。',
      '若原意本身含糊，保持含糊，不要替用户补全事实。',
      '只返回改写后的文本。',
    ].join(''),
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: { text: { type: 'string' } },
      required: ['text'],
    },
  },
  judge: {
    prompt: [
      '读一段消息的语气。整体情绪只能从 neutral / friendly / cold / unhappy / hostile 中选一个。',
      '不要过度解读；证据不足时选 neutral。证据必须逐字引用原文中的 1-3 个短片段。',
      '回复要得体、低冲突，不替用户反击，也不怂恿焦虑。',
      'confidence 是 0 到 1 的数字。shortReply 不超过 40 字。',
    ].join(''),
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        label: { type: 'string', enum: ['neutral', 'friendly', 'cold', 'unhappy', 'hostile'] },
        confidence: { type: 'number', minimum: 0, maximum: 1 },
        evidence: { type: 'array', minItems: 1, maxItems: 3, items: { type: 'string' } },
        reply: { type: 'string' },
        shortReply: { type: 'string' },
      },
      required: ['label', 'confidence', 'evidence', 'reply', 'shortReply'],
    },
  },
  estimator: {
    prompt: [
      '估算完成一项活动所需时间。必须给区间，而不是单点。',
      'shortestMinutes < likelyMinutes <= longestMinutes，单位都是分钟。',
      '按普通成年人、正常状态估算，不假设最优状态。reason 用一句话说明主要变量。',
    ].join(''),
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        shortestMinutes: { type: 'number', minimum: 1 },
        likelyMinutes: { type: 'number', minimum: 1 },
        longestMinutes: { type: 'number', minimum: 1 },
        reason: { type: 'string' },
      },
      required: ['shortestMinutes', 'likelyMinutes', 'longestMinutes', 'reason'],
    },
  },
  compiler: {
    prompt: [
      '把用户脑内倾倒的内容整理成行动清单。',
      'now 是现在就能做的；prepare 是需要先准备或等待的；later 是可以拖到以后的。',
      'feelings 只放“其实是情绪、不需要行动”的句子。',
      '每条动作以动词开头、可执行、不超过 20 个字。不要编造用户没提到的任务。',
    ].join(''),
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        now: { type: 'array', maxItems: 12, items: { type: 'string' } },
        prepare: { type: 'array', maxItems: 12, items: { type: 'string' } },
        later: { type: 'array', maxItems: 12, items: { type: 'string' } },
        feelings: { type: 'array', maxItems: 12, items: { type: 'string' } },
      },
      required: ['now', 'prepare', 'later', 'feelings'],
    },
  },
  professor: {
    prompt: [
      '解释用户给的概念或文字。complexity 0 表示完全外行，用生活比喻；5 表示同行，直接上术语和边界条件。',
      '固定给出四部分：oneLine、expanded、example、counterexample。',
      'oneLine 必须是一句话。example 和 counterexample 要具体。',
      '如果 regenerate 为 true，必须换一个比喻或解释角度，不能复读上一版。',
    ].join(''),
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        oneLine: { type: 'string' },
        expanded: { type: 'string' },
        example: { type: 'string' },
        counterexample: { type: 'string' },
      },
      required: ['oneLine', 'expanded', 'example', 'counterexample'],
    },
  },
  consultant: {
    prompt: [
      '帮用户权衡 2-5 个候选选项，但绝不替用户做决定。',
      '每个选项给出 pros、cons、whenRight。最后给判断标准和还需要知道的信息。',
      '如果输入里没有清楚的选项，options 可以为空，并在 missingInfo 里明确让用户补充。',
      '语气中立，不评判用户人格。',
    ].join(''),
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        options: {
          type: 'array',
          maxItems: 5,
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              name: { type: 'string' },
              pros: { type: 'array', maxItems: 5, items: { type: 'string' } },
              cons: { type: 'array', maxItems: 5, items: { type: 'string' } },
              whenRight: { type: 'string' },
            },
            required: ['name', 'pros', 'cons', 'whenRight'],
          },
        },
        criteria: { type: 'string' },
        missingInfo: { type: 'array', maxItems: 6, items: { type: 'string' } },
      },
      required: ['options', 'criteria', 'missingInfo'],
    },
  },
  chef: {
    prompt: [
      '用用户现有食材给 2-3 个可执行方案。每个食材标明 have 是否已有。',
      '缺主料时在 missing 里明说，不要假装做得了。忌口食材绝不能出现。',
      '步骤编号由界面负责，你只要给动词开头的步骤文本。',
      'minutes 是总耗时，difficulty 是 1-3。',
    ].join(''),
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        dishes: {
          type: 'array',
          minItems: 1,
          maxItems: 3,
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              name: { type: 'string' },
              ingredients: {
                type: 'array',
                maxItems: 12,
                items: {
                  type: 'object',
                  additionalProperties: false,
                  properties: { name: { type: 'string' }, have: { type: 'boolean' } },
                  required: ['name', 'have'],
                },
              },
              missing: { type: 'array', maxItems: 8, items: { type: 'string' } },
              steps: { type: 'array', minItems: 1, maxItems: 10, items: { type: 'string' } },
              minutes: { type: 'number', minimum: 1 },
              difficulty: { type: 'number', minimum: 1, maximum: 3 },
            },
            required: ['name', 'ingredients', 'missing', 'steps', 'minutes', 'difficulty'],
          },
        },
      },
      required: ['dishes'],
    },
  },
};

function text(value, max = 4000) {
  return String(value == null ? '' : value).trim().slice(0, max);
}

function oneLine(value, max = 160) {
  return text(value, max).replace(/\s+/g, ' ');
}

function unique(list, max = 20) {
  const out = [];
  for (const item of list || []) {
    const value = oneLine(item, 200);
    if (value && !out.includes(value)) out.push(value);
    if (out.length >= max) break;
  }
  return out;
}

function cleanOptions(tool, raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  if (tool === 'magic') {
    return {
      spice: Math.max(1, Math.min(5, Math.round(Number(src.spice) || 3))),
      mode: src.mode === 'expand' ? 'expand' : 'add',
      parent: text(src.parent, 200),
      context: text(src.context, 300),
    };
  }
  if (tool === 'formalizer') {
    return { tone: text(src.tone, 40) || '更专业', custom: text(src.custom, 200) };
  }
  if (tool === 'judge') return { length: src.length === 'detail' ? 'detail' : 'short' };
  if (tool === 'professor') {
    return {
      complexity: Math.max(0, Math.min(5, Math.round(Number(src.complexity) || 1))),
      regenerate: Boolean(src.regenerate),
    };
  }
  if (tool === 'chef') {
    return {
      servings: Math.max(1, Math.min(8, Math.round(Number(src.servings) || 1))),
      avoid: text(src.avoid, 200),
      cookware: text(src.cookware, 80) || '一口锅',
      availableMinutes: Math.max(5, Math.min(240, Math.round(Number(src.availableMinutes) || 45))),
    };
  }
  if (tool === 'compiler') return {};
  return {};
}

function callBudget() {
  const now = Date.now();
  aiCallTimes = aiCallTimes.filter((t) => now - t < 60000);
  if (aiCallTimes.length >= AI_CALLS_PER_MINUTE) {
    throw new ai.AiError('LOCAL_RATE', '一分钟内调用太多次了，先歇一下，本地基础模式仍然可用。');
  }
  aiCallTimes.push(now);
}

function toolMessages(tool, input, options, nonce) {
  const meta = TOOLS[tool];
  const context = tool === 'magic' && options.mode === 'expand'
    ? `这是对单项「${options.parent}」的继续拆解；原任务是「${options.context || input}」。`
    : '';
  return [
    { role: 'system', content: SYSTEM_BASE + '\n\n当前工具：' + meta.prompt },
    {
      role: 'user',
      content: JSON.stringify({
        input,
        options,
        regenerate: Boolean(nonce && options.regenerate),
        note: context,
      }),
    },
  ];
}

function normalize(tool, raw) {
  if (!raw || typeof raw !== 'object') throw new Error('模型没有返回对象');
  if (tool === 'magic') {
    return {
      steps: (raw.steps || []).slice(0, 12).map((step) => ({
        text: oneLine(step && step.text, 200),
        subtasks: unique((step && step.subtasks) || [], 8).map((s) => oneLine(s, 160)),
      })).filter((step) => step.text),
    };
  }
  if (tool === 'formalizer') return { text: text(raw.text, 8000) };
  if (tool === 'judge') {
    const label = ['neutral', 'friendly', 'cold', 'unhappy', 'hostile'].includes(raw.label)
      ? raw.label : 'neutral';
    return {
      label,
      confidence: Math.max(0, Math.min(1, Number(raw.confidence) || 0.55)),
      evidence: unique(raw.evidence, 3),
      reply: text(raw.reply, 2000),
      shortReply: oneLine(raw.shortReply, 200),
    };
  }
  if (tool === 'estimator') {
    let shortest = Math.max(1, Math.round(Number(raw.shortestMinutes) || 10));
    let likely = Math.max(shortest, Math.round(Number(raw.likelyMinutes) || shortest));
    let longest = Math.max(likely, Math.round(Number(raw.longestMinutes) || likely));
    if (shortest === likely && likely === longest) {
      shortest = Math.max(1, Math.round(likely * 0.7));
    }
    return { shortestMinutes: shortest, likelyMinutes: likely, longestMinutes: longest, reason: text(raw.reason, 500) };
  }
  if (tool === 'compiler') {
    return {
      now: unique(raw.now, 12),
      prepare: unique(raw.prepare, 12),
      later: unique(raw.later, 12),
      feelings: unique(raw.feelings, 12),
    };
  }
  if (tool === 'professor') {
    return {
      oneLine: text(raw.oneLine, 500),
      expanded: text(raw.expanded, 4000),
      example: text(raw.example, 1500),
      counterexample: text(raw.counterexample, 1500),
    };
  }
  if (tool === 'consultant') {
    return {
      options: (raw.options || []).slice(0, 5).map((opt) => ({
        name: oneLine(opt && opt.name, 100),
        pros: unique((opt && opt.pros) || [], 5),
        cons: unique((opt && opt.cons) || [], 5),
        whenRight: text(opt && opt.whenRight, 500),
      })).filter((opt) => opt.name),
      criteria: text(raw.criteria, 1200),
      missingInfo: unique(raw.missingInfo, 6),
    };
  }
  if (tool === 'chef') {
    return {
      dishes: (raw.dishes || []).slice(0, 3).map((dish) => ({
        name: oneLine(dish && dish.name, 80),
        ingredients: ((dish && dish.ingredients) || []).slice(0, 12).map((i) => ({
          name: oneLine(i && i.name, 60),
          have: Boolean(i && i.have),
        })).filter((i) => i.name),
        missing: unique((dish && dish.missing) || [], 8),
        steps: unique((dish && dish.steps) || [], 10),
        minutes: Math.max(1, Math.round(Number(dish && dish.minutes) || 20)),
        difficulty: Math.max(1, Math.min(3, Math.round(Number(dish && dish.difficulty) || 1))),
      })).filter((dish) => dish.name),
    };
  }
  return raw;
}

async function runTool(store, payload) {
  const started = Date.now();
  const tool = text(payload && payload.tool, 40);
  if (!TOOLS[tool]) {
    return { error: { code: 'UNKNOWN_TOOL', message: '没有这个工具。' } };
  }
  const input = text(payload && payload.input, MAX_INPUT + 1);
  if (!input) return { error: { code: 'EMPTY_INPUT', message: '先写一句话，再点按钮。' } };
  if (input.length > MAX_INPUT) {
    return { error: { code: 'INPUT_TOO_LONG', message: `最多 ${MAX_INPUT} 个字符，先删掉一部分再试。` } };
  }
  const options = cleanOptions(tool, payload && payload.options);
  const nonce = Number(payload && payload.nonce) || 0;
  const local = () => normalize(tool, LOCAL[tool](input, options, nonce));

  const info = ai.publicInfo(store);
  if (!info.configured) {
    return { result: local(), meta: { mode: 'local', model: 'local', latencyMs: Date.now() - started } };
  }

  try {
    callBudget();
    const config = { baseUrl: info.baseUrl, model: info.model, apiKey: ai.keyFor(store) };
    const result = await ai.completeJson(config, {
      messages: toolMessages(tool, input, options, nonce),
      schema: TOOLS[tool].schema,
      name: 'smallstep_' + tool,
      temperature: tool === 'judge' ? 0.15 : tool === 'professor' ? 0.65 : 0.35,
      maxTokens: tool === 'formalizer' || tool === 'professor' ? 2600 : 2200,
    });
    return {
      result: normalize(tool, result),
      meta: { mode: 'ai', model: info.model, latencyMs: Date.now() - started },
    };
  } catch (err) {
    const message = err && err.message ? err.message : '模型调用失败';
    return {
      error: { code: (err && err.code) || 'AI_FAILED', message },
      fallback: {
        result: local(),
        meta: { mode: 'local', model: 'local', latencyMs: Date.now() - started },
      },
      meta: { mode: 'ai', model: info.model, latencyMs: Date.now() - started },
    };
  }
}

/* ------------------------------------------------------------------ */
/* Local fallbacks                                                     */
/* ------------------------------------------------------------------ */

const MAGIC_RECIPES = [
  {
    test: /洗碗|洗杯子|刷碗|餐具/,
    steps: [
      '把碗筷收到水槽',
      '倒掉残渣，冲掉大块油污',
      '给碗筷涂洗洁精',
      '逐件刷洗并冲净',
      '把碗筷沥干放回原位',
      '擦干台面和水槽',
      '倒掉垃圾，洗手',
      '检查有没有漏洗的角落',
      '把水池边缘也擦一遍',
    ],
  },
  {
    test: /报税|税务|发票|申报/,
    steps: [
      '新建一个文件夹放报税材料',
      '列出这次要申报的收入项目',
      '收集发票和扣除凭证',
      '打开申报页面，先登录',
      '按页面顺序填写一项',
      '核对数字和身份证件信息',
      '保存草稿，再整体复查一遍',
      '提交并截图留存回执',
      '把材料归档到明年也能找到的地方',
    ],
  },
  {
    test: /开题|论文|报告|写作|汇报|PPT|演示/,
    steps: [
      '写下最终交付物和截止时间',
      '用一句话写出核心问题',
      '列 3-5 个一级提纲',
      '只写第一段，不回头改',
      '给每个提纲补一条证据或例子',
      '把草稿连起来读一遍',
      '标出需要查证的地方',
      '补齐引用和格式',
      '导出文件并检查打开是否正常',
    ],
  },
  {
    test: /打扫|收拾|整理|房间|桌面/,
    steps: [
      '拿一个垃圾袋放在手边',
      '先清走桌面上的垃圾',
      '把不属于这里的东西归位',
      '把剩余物品分成“留下 / 待定 / 丢掉”',
      '擦一遍台面',
      '扫地或吸尘',
      '把待定物品装进一个盒子',
      '洗手，看一眼完成后的桌面',
    ],
  },
  {
    test: /邮件|回复|消息|微信|沟通/,
    steps: [
      '先把要回的消息读一遍',
      '用一句话写下你的核心意思',
      '补齐对方需要的信息',
      '删掉情绪化的句子',
      '检查称呼、数字和附件',
      '发送，并把这件事标记为已处理',
    ],
  },
  {
    test: /买菜|购物|超市| groceries/i,
    steps: [
      '打开冰箱看一眼现有食材',
      '写下这周要吃的 3 顿饭',
      '按货架分区列购物清单',
      '只买清单上的东西',
      '回家先放需要冷藏的',
      '把塑料袋收好或丢掉',
    ],
  },
  {
    test: /运动|跑步|健身|锻炼/,
    steps: [
      '换上能运动的衣服和鞋',
      '做 3 分钟热身',
      '完成第一组动作',
      '中间休息 60 秒',
      '完成剩余组数',
      '拉伸 3 分钟',
      '喝水，记录今天完成了什么',
    ],
  },
  {
    test: /学习|复习|看书|课程|考试/,
    steps: [
      '打开要学的那一页或那一节',
      '先看标题和目录，写下问题',
      '读 5 分钟，遇到不懂先标记',
      '合上书，用自己的话写一句总结',
      '只查一个最卡住的点',
      '做 2 道题或写 3 行笔记',
      '标出下次从这里继续',
    ],
  },
];

function localMagic(input, options) {
  const spice = options.spice;
  const source = options.mode === 'expand' ? options.parent || input : input;
  const recipe = MAGIC_RECIPES.find((r) => r.test.test(source));
  const count = [3, 4, 5, 7, 9][spice - 1];
  let steps;
  if (recipe) {
    steps = recipe.steps.slice(0, count);
  } else {
    const generic = [
      `写下「${oneLine(source, 42)}」完成后的样子`,
      '找出最小的第一步，只做 5 分钟',
      '把需要用到的东西放到手边',
      '做第一步，不追求做完',
      '设一个 15 分钟计时器',
      '完成一个可见的小结果',
      '检查还差哪一步',
      '收尾并把东西归位',
      '记下下次从哪里继续',
    ];
    steps = generic.slice(0, count);
  }
  return {
    steps: steps.map((step, index) => ({
      text: step,
      subtasks: spice >= 4 && index < Math.min(3, steps.length)
        ? atomicSubtasks(step, spice)
        : [],
    })),
  };
}

function atomicSubtasks(step, spice) {
  const base = [
    `准备：${step.replace(/^把|^给|^打开|^写|^做/, '').slice(0, 12)}所需的东西`,
    '打开或拿出第一步要用的东西',
    '只做这一步，不顺手做别的',
  ];
  if (spice >= 5) base.push('做完后停 10 秒，确认完成');
  return base;
}

const FORMALIZER_TONES = [
  '更专业', '更社交（更啰嗦）', '更直接（说重点）', '更好读（拆短句）',
  '更正式', '更随意', '更有情绪', '更冷静', '改成要点列表', '换个说法（同义改写）',
];

function splitSentences(input) {
  return String(input)
    .split(/(?<=[。！？!?；;\n])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function localFormalizer(input, options) {
  const tone = options.tone || FORMALIZER_TONES[0];
  const src = input.trim();
  const sentences = splitSentences(src);
  const lightPolish = (value) => value
    .replace(/我觉得/g, '我认为')
    .replace(/特别/g, '非常')
    .replace(/搞定/g, '处理完成')
    .replace(/弄一下/g, '处理')
    .replace(/有点/g, '略显');

  let out = src;
  if (tone === '更专业') {
    out = lightPolish(src).replace(/^其实[，,]?/, '').replace(/然后/g, '随后');
  } else if (tone === '更社交（更啰嗦）') {
    out = `你好，想和你同步一件事：\n\n${src}\n\n不着急，你方便的时候回复我就好，谢谢。`;
  } else if (tone === '更直接（说重点）') {
    out = src
      .replace(/其实|就是|稍微|有一点|可能|我觉得|我感觉/g, '')
      .replace(/[，,]\s*/g, '，')
      .replace(/。+/g, '。')
      .trim();
  } else if (tone === '更好读（拆短句）') {
    out = sentences
      .flatMap((s) => s.split(/[，,]/))
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => (/[。！？!?]$/.test(s) ? s : s + '。'))
      .join('\n');
  } else if (tone === '更正式') {
    out = `您好，\n\n${lightPolish(src)}\n\n感谢您的时间。`;
  } else if (tone === '更随意') {
    out = src
      .replace(/因此/g, '所以')
      .replace(/此外/g, '还有')
      .replace(/我认为/g, '我觉得')
      .replace(/非常感谢/g, '多谢');
  } else if (tone === '更有情绪') {
    out = `说实话，这件事对我来说挺重要的。\n\n${src}`;
  } else if (tone === '更冷静') {
    out = `我先把事实说清楚，不带情绪：\n\n${src.replace(/[！!]/g, '。').replace(/非常|特别|超级/g, '比较')}`;
  } else if (tone === '改成要点列表') {
    out = sentences.map((s) => '• ' + s.replace(/[。；;]$/, '')).join('\n');
  } else {
    out = src
      .replace(/需要/g, '需要')
      .replace(/完成/g, '做完')
      .replace(/进行/g, '做')
      .replace(/目前/g, '现在')
      .replace(/如果/g, '要是')
      .replace(/但是/g, '不过');
  }
  if (options.custom) {
    out += `\n\n（已参考你的自定义语气：${options.custom}）`;
  }
  return { text: out };
}

const HOSTILE = /滚|闭嘴|废物|没用|蠢|恶心|失望透顶|后果自负|最后警告|别再|你这种人|不想再看到|爱怎样怎样|随便你/;
const COLD = /随便|哦。|知道了|不用了|以后再说|再说吧|请勿|必须|立刻|自己看着办|没空/;
const UNHAPPY = /不满|失望|生气|怎么回事|为什么还没|又错|不应该|希望下次|有点问题/;
const FRIENDLY = /谢谢|感谢|辛苦|麻烦你|棒|很好|方便|期待|不急|慢慢来|没问题|好的呀|辛苦啦/;

function scoreLabel(value) {
  let hostile = 0;
  let cold = 0;
  let unhappy = 0;
  let friendly = 0;
  for (const m of value.matchAll(new RegExp(HOSTILE.source, 'g'))) hostile += 1;
  for (const m of value.matchAll(new RegExp(COLD.source, 'g'))) cold += 1;
  for (const m of value.matchAll(new RegExp(UNHAPPY.source, 'g'))) unhappy += 1;
  for (const m of value.matchAll(new RegExp(FRIENDLY.source, 'g'))) friendly += 1;
  if (hostile >= 2 || (hostile >= 1 && /你|你们/.test(value))) return { label: 'hostile', hostile, cold, unhappy, friendly };
  if (unhappy >= 1) return { label: 'unhappy', hostile, cold, unhappy, friendly };
  if (cold >= 1 && friendly === 0) return { label: 'cold', hostile, cold, unhappy, friendly };
  if (friendly >= 1 && hostile === 0) return { label: 'friendly', hostile, cold, unhappy, friendly };
  return { label: 'neutral', hostile, cold, unhappy, friendly };
}

function localJudge(input, options) {
  const scored = scoreLabel(input);
  const label = scored.label;
  const sentences = splitSentences(input);
  const patterns = { hostile: HOSTILE, cold: COLD, unhappy: UNHAPPY, friendly: FRIENDLY, neutral: null };
  const pattern = patterns[label];
  const evidence = [];
  for (const s of sentences) {
    if ((pattern && pattern.test(s)) || (!pattern && evidence.length === 0)) evidence.push(s.slice(0, 100));
    if (evidence.length >= 2) break;
  }
  if (!evidence.length) evidence.push(input.slice(0, 100));
  const confidence = label === 'neutral' ? 0.6 : Math.min(0.86, 0.56 + (Object.values(scored).reduce((a, b) => a + b, 0) * 0.08));
  const replies = {
    neutral: ['收到，我看一下，稍后回复你。', '收到，我先确认一下相关信息，再具体回复。'],
    friendly: ['谢谢你的消息，我收到了。', '谢谢，收到啦。我确认一下，稍后回复你。'],
    cold: ['收到，我会按你说的确认一下。', '收到。我先核对一下，之后再回复你。'],
    unhappy: ['我看到了，也理解你的在意。我先核对一下，再给你一个明确回复。', '收到。我先了解清楚具体问题，再和你一起解决。'],
    hostile: ['我先冷静一下，等我们都方便时再沟通。', '我先不继续争辩。等情绪缓下来，我们再具体说清楚。'],
  };
  const labels = {
    neutral: '中性', friendly: '友好', cold: '冷淡', unhappy: '不满', hostile: '敌意',
  };
  const scores = {
    neutral: label === 'neutral' ? confidence : 0.12,
    friendly: label === 'friendly' ? confidence : Math.min(0.4, scored.friendly * 0.16),
    cold: label === 'cold' ? confidence : Math.min(0.4, scored.cold * 0.16),
    unhappy: label === 'unhappy' ? confidence : Math.min(0.4, scored.unhappy * 0.18),
    hostile: label === 'hostile' ? confidence : Math.min(0.35, scored.hostile * 0.14),
  };
  return {
    label,
    labelText: labels[label],
    confidence,
    scores,
    evidence,
    reply: options.length === 'detail' ? replies[label][1] : replies[label][0],
    shortReply: replies[label][0],
  };
}

const ESTIMATE_RULES = [
  [/洗碗|洗杯子|刷碗/, [8, 15, 25], '主要取决于碗筷数量和是否立刻擦干台面'],
  [/报税|税务|申报/, [45, 90, 180], '找齐凭证和填写信息通常比预想更花时间'],
  [/开题|论文|报告|写作|汇报|PPT/, [90, 240, 480], '主要变量是资料是否齐全、是否需要反复修改'],
  [/打扫|收拾|整理|房间/, [20, 45, 90], '面积和杂物数量会让时间差很多'],
  [/邮件|回复|消息/, [4, 10, 20], '取决于需不需要查资料或反复措辞'],
  [/洗澡|洗漱|出门|换衣/, [15, 25, 45], '排队、找东西和收尾会拉长时间'],
  [/买菜|购物|超市/, [25, 50, 90], '路程、排队和临时加买会影响上限'],
  [/运动|跑步|健身/, [25, 45, 75], '包含换衣、热身和拉伸的完整时间'],
  [/学习|复习|看书|课程/, [20, 45, 90], '主要取决于是否需要做笔记和查资料'],
  [/打电话|预约|沟通/, [5, 12, 25], '等待接通和补充信息会增加时间'],
  [/做飯|做饭|炒菜|煮/, [25, 50, 90], '备菜和收拾厨房通常占一半时间'],
];

function localEstimator(input) {
  const rule = ESTIMATE_RULES.find(([re]) => re.test(input));
  let [shortest, likely, longest] = rule ? rule[1] : [10, 25, 60];
  const reason = rule ? rule[2] : '没有明显线索，按普通成年人正常状态下的一次尝试估算';
  if (/所有|全部|彻底|完整|一次/.test(input)) {
    shortest *= 1.2; likely *= 1.35; longest *= 1.6;
  }
  if (/简单|快速|随便|只/.test(input)) {
    shortest *= 0.7; likely *= 0.75; longest *= 0.9;
  }
  const round = (n) => {
    const v = Math.max(1, Math.round(n));
    if (v < 10) return v;
    if (v < 30) return Math.round(v / 5) * 5;
    if (v < 120) return Math.round(v / 10) * 10;
    return Math.round(v / 30) * 30;
  };
  shortest = round(shortest);
  likely = Math.max(shortest + 1, round(likely));
  longest = Math.max(likely + 1, round(longest));
  return { shortestMinutes: shortest, likelyMinutes: likely, longestMinutes: longest, reason };
}

const EMOTION_LINE = /烦|焦虑|崩溃|累|害怕|压力|讨厌|难过|生气|委屈|不想|怎么办|受不了|心累|慌/;
const PREP = /需要|准备|找|收集|整理|下载|申请|联系|等|预约|查一下|先/;
const LATER = /以后|有空|下周|改天|考虑|研究|计划|不着急|再说/;

function actionLine(value) {
  let s = oneLine(value, 40).replace(/^[-*•\d.、\s]+/, '').replace(/[。；;，,]$/, '');
  if (!s) return '';
  if (!/^(回|发|打|买|交|写|查|确认|预约|清理|洗|做|拿|放|打开|整理|列|找|准备|联系|预约|完成|删|改|看|读|填|导出|保存|下载)/.test(s)) {
    s = '处理' + (s.length > 16 ? '：' + s.slice(0, 16) : s);
  }
  if (s.length > 20) s = s.slice(0, 19) + '…';
  return s;
}

function localCompiler(input) {
  const parts = input
    .split(/[\n。；;！!？?]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const result = { now: [], prepare: [], later: [], feelings: [] };
  for (const part of parts) {
    if (EMOTION_LINE.test(part) && part.length < 60 && !/^(回|发|写|做|买|交|查|整理|预约|联系)/.test(part)) {
      result.feelings.push(oneLine(part, 40));
      continue;
    }
    const line = actionLine(part);
    if (!line) continue;
    if (LATER.test(part)) result.later.push(line);
    else if (PREP.test(part)) result.prepare.push(line);
    else result.now.push(line);
  }
  result.now = unique(result.now, 12);
  result.prepare = unique(result.prepare, 12);
  result.later = unique(result.later, 12);
  result.feelings = unique(result.feelings, 12);
  if (!result.now.length && !result.prepare.length && !result.later.length && !result.feelings.length) {
    result.now.push(actionLine(input) || '先写下最先要做的一步');
  }
  return result;
}

const KNOWN_CONCEPTS = {
  '复利': '复利就是“利息也会继续产生利息”的滚雪球效应。',
  'api': 'API 是两段程序之间约定好的传话窗口。',
  '机器学习': '机器学习是让程序从例子里找规律，而不是把每一步都写死。',
  '通货膨胀': '通货膨胀是同样一笔钱能买到的东西逐渐变少。',
  '光合作用': '光合作用是植物用光、水和二氧化碳做出糖并放出氧气的过程。',
  '区块链': '区块链是一本由很多人共同维护、很难偷偷改账的记录本。',
  '拖延': '拖延常常不是懒，而是任务太大、太模糊或太让人不舒服。',
};

function localProfessor(input, options, nonce) {
  const raw = input.trim();
  const lower = raw.toLowerCase();
  const known = Object.entries(KNOWN_CONCEPTS).find(([key]) => lower.includes(key));
  const analogies = ['做菜', '看地图', '整理抽屉', '交通规则', '工具箱', '滚雪球'];
  const analogy = analogies[(nonce + options.complexity) % analogies.length];
  const c = options.complexity;
  const oneLine = known
    ? known[1]
    : `简单说，「${oneLine(raw, 36)}」是解决某一类问题的一套约定或方法。`;
  let expanded;
  if (c <= 1) {
    expanded = `把它想成${analogy}：你不需要先懂所有原理，只要知道“先做什么、看到什么算完成”。${raw} 的核心，是帮你把一件复杂的事变成可以判断、可以重复的步骤。`;
  } else if (c <= 3) {
    expanded = `「${raw}」可以拆成三层理解：它要解决什么问题、靠什么机制起作用、在什么条件下会失效。先看输入和输出，再看中间规则，最后看边界。`;
  } else {
    expanded = `从较高复杂度看，「${raw}」需要同时看定义、适用边界和失败模式。关键不是记住术语，而是能说明它在什么假设下成立、和相邻概念的区别，以及换一个环境后哪些结论仍然成立。`;
  }
  if (known) expanded += `\n\n${known[1]}`;
  const example = c <= 1
    ? `例子：你第一次用${analogy}时，先照着最简单的流程走一遍，就能得到一个可用结果。`
    : `例子：在一个具体场景里，先写清输入、预期输出和判断标准，再观察「${raw}」是否真的带来可重复的改进。`;
  const counterexample = `反例：如果条件不满足，或者把「${raw}」当成万能答案，它就会给出看似正确、实际无法验证的结论。`;
  return { oneLine, expanded, example, counterexample };
}

function extractOptions(input) {
  const lines = input.split(/\n+/).map((s) => s.trim()).filter(Boolean);
  const bulleted = lines
    .filter((s) => /^([-*•]|\d+[.、)])\s*/.test(s))
    .map((s) => s.replace(/^([-*•]|\d+[.、)])\s*/, '').trim())
    .filter(Boolean);
  if (bulleted.length >= 2) return bulleted.slice(0, 5);
  const afterColon = input.split(/[：:]/).slice(1).join('：');
  if (afterColon) {
    const parts = afterColon
      .split(/[；;、]|还是|\n/)
      .map((s) => s.trim())
      .filter((s) => s && s.length <= 60);
    if (parts.length >= 2) return parts.slice(0, 5);
  }
  const vs = input.split(/还是|\bvs\.?\b|对比/).map((s) => s.trim()).filter(Boolean);
  if (vs.length >= 2) {
    return vs.map((s) => s.replace(/^.*?(?:纠结|选择|选)/, '').trim()).filter(Boolean).slice(0, 5);
  }
  return [];
}

function localConsultant(input) {
  const options = extractOptions(input).map((name) => {
    const stable = /留下|维持|不变|继续|保守|现有/.test(name);
    return {
      name: oneLine(name, 80),
      pros: stable
        ? ['已有信息和资源可以继续用', '风险和切换成本相对可控']
        : ['可能带来新的空间或结果', '能验证另一条路是否更适合'],
      cons: stable
        ? ['可能延续现在不满意的地方', '机会成本需要单独计算']
        : ['需要重新适应，前期成本更高', '结果存在不确定性'],
      whenRight: stable
        ? '当你现在最需要稳定、恢复精力，或另一个选项的代价还看不清时。'
        : '当你已经确认现有方案长期不可接受，并且能承受最坏结果时。',
    };
  });
  const missingInfo = [];
  if (options.length < 2) missingInfo.push('请再列出至少两个候选选项，每个用一行写清楚。');
  missingInfo.push('每个选项最坏的结果是什么，你能不能承受？');
  missingInfo.push('你愿意为这件事付出多少时间和金钱？');
  missingInfo.push('这个决定最晚什么时候必须做出？');
  return {
    options,
    criteria: '先排除不可逆且超出承受范围的选项；再比较一年后哪个更接近你想要的生活；最后看最坏情况是否可接受。判断标准比“当下感觉”更稳定。',
    missingInfo,
  };
}

const INGREDIENT_SPLIT = /[\s,，、;；/]+/;
const RECIPES = [
  {
    name: '番茄炒蛋',
    needs: ['番茄', '鸡蛋'],
    optional: ['葱', '盐'],
    steps: ['番茄切块，鸡蛋打散', '热锅放油，先炒鸡蛋到刚凝固', '盛出鸡蛋，下番茄炒出汁', '倒回鸡蛋，加盐翻匀', '关火装盘'],
    minutes: 15,
    difficulty: 1,
  },
  {
    name: '蛋炒饭',
    needs: ['米饭', '鸡蛋'],
    optional: ['葱', '胡萝卜'],
    steps: ['鸡蛋打散，米饭提前拨松', '热锅放油炒散鸡蛋', '倒入米饭翻炒到粒粒分开', '加盐和葱，翻匀出锅'],
    minutes: 12,
    difficulty: 1,
  },
  {
    name: '土豆丝',
    needs: ['土豆'],
    optional: ['醋', '辣椒', '葱'],
    steps: ['土豆去皮切细丝，泡水冲掉淀粉', '热锅放油，下土豆丝大火翻炒', '加醋和盐，炒到断生', '出锅前放葱段'],
    minutes: 18,
    difficulty: 2,
  },
  {
    name: '青菜蛋汤',
    needs: ['青菜', '鸡蛋'],
    optional: ['盐', '香油'],
    steps: ['青菜洗净切段，鸡蛋打散', '锅里烧水，水开后下青菜', '沿锅边淋入蛋液', '加盐和几滴香油，关火'],
    minutes: 12,
    difficulty: 1,
  },
  {
    name: '拌面',
    needs: ['面条'],
    optional: ['葱', '酱油', '鸡蛋', '青菜'],
    steps: ['烧水煮面', '碗里放酱油、葱和一点面汤', '面条捞进碗里拌匀', '有蛋或青菜就一起煮熟放上'],
    minutes: 15,
    difficulty: 1,
  },
  {
    name: '煎蛋吐司',
    needs: ['面包', '鸡蛋'],
    optional: ['生菜', '火腿', '芝士'],
    steps: ['面包放进平底锅或烤箱加热', '平底锅煎一个鸡蛋', '面包上放蛋和可选配料', '对折或盖上另一片面包'],
    minutes: 10,
    difficulty: 1,
  },
  {
    name: '微波炉蒸蛋',
    needs: ['鸡蛋'],
    optional: ['盐', '香油', '葱'],
    steps: ['鸡蛋加温水和盐打匀', '撇掉表面泡沫', '盖盘子，中火加热 1 分钟', '取出搅一下，再加热 30 秒', '淋香油撒葱'],
    minutes: 8,
    difficulty: 1,
  },
  {
    name: '蔬菜清炒',
    needs: [],
    optional: ['蒜', '盐'],
    steps: ['把现有蔬菜洗净切好', '热锅放油，下蒜或直接下菜', '大火翻炒到断生', '加盐，翻匀出锅'],
    minutes: 14,
    difficulty: 1,
  },
];

function localChef(input, options) {
  const have = unique(input.split(INGREDIENT_SPLIT).map((s) => s.replace(/[。.!！]/g, '')), 30);
  const avoid = unique(options.avoid.split(INGREDIENT_SPLIT), 20);
  const blocked = (name) => avoid.some((a) => a && (name.includes(a) || a.includes(name)));
  const scored = RECIPES.map((recipe) => {
    const matched = recipe.needs.filter((need) => have.some((h) => h.includes(need) || need.includes(h)));
    return { recipe, matched: matched.length, ratio: recipe.needs.length ? matched.length / recipe.needs.length : 0.5 };
  }).filter(({ recipe }) => !recipe.needs.some(blocked) && recipe.optional.every((o) => !blocked(o)));
  scored.sort((a, b) => b.ratio - a.ratio || b.matched - a.matched);
  const chosen = scored.filter((s) => s.matched > 0 || s.recipe.needs.length === 0).slice(0, 3);
  if (!chosen.length) {
    chosen.push({ recipe: RECIPES[7], matched: 0 });
  }
  const dishes = chosen.map(({ recipe }, index) => {
    const ingredients = recipe.needs.map((name) => ({
      name,
      have: have.some((h) => h.includes(name) || name.includes(h)),
    }));
    const missing = ingredients.filter((i) => !i.have).map((i) => i.name);
    const steps = recipe.steps.slice();
    if (options.cookware.includes('微波炉') && !options.cookware.includes('锅')) {
      steps.unshift('确认所有容器和食材都适合微波炉');
    }
    if (options.availableMinutes < recipe.minutes) {
      steps.unshift('先做能立刻吃的一部分，剩余分两次完成');
    }
    if (options.servings > 1) {
      steps.unshift(`按 ${options.servings} 人份把食材用量加倍`);
    }
    return {
      name: recipe.name,
      ingredients,
      missing,
      steps,
      minutes: recipe.minutes,
      difficulty: recipe.difficulty,
      blocked: index === 0 && missing.length > 0 ? `做不了完整版：缺 ${missing.join('、')}` : '',
    };
  });
  return { dishes };
}

const LOCAL = {
  magic: localMagic,
  formalizer: localFormalizer,
  judge: localJudge,
  estimator: localEstimator,
  compiler: localCompiler,
  professor: localProfessor,
  consultant: localConsultant,
  chef: localChef,
};

module.exports = {
  MAX_INPUT,
  TOOLS,
  runTool,
  cleanOptions,
  extractOptions,
};