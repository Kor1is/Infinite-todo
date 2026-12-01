'use strict';

/* 小步 · nine single-shot tools for Infinite Todo 1.0 */

(() => {
  const MAGIC_KEY = 'moonTools.magicTree.v1';
  const TASK_KEY = 'moonTools.taskmaster.v1';
  const RESULT_KEY = 'moonTools.results.v1';
  const MAX_INPUT = 4000;

  const TOOLS = [
    { id: 'magic', code: '01', name: '拆一下', eyebrow: 'BREAK IT DOWN', title: '拆一下', subtitle: '把一件大到不敢开始的事，拆成今天愿意动手的一小步。', samples: ['洗碗', '报税', '写开题报告'] },
    { id: 'formalizer', code: '02', name: '换个语气', eyebrow: 'SAY IT DIFFERENTLY', title: '换个语气', subtitle: '同一句话，换一种说法。事实、数字和承诺边界都不动。', samples: ['这版方案我觉得还有点问题，能再改一下吗？', '项目已延期到 11 月 28 日，需要周五前确认。'] },
    { id: 'judge', code: '03', name: '读读语气', eyebrow: 'READ THE ROOM', title: '读读语气', subtitle: '把一条消息拆开看：它大概是什么情绪，依据在哪里，怎么回比较稳。', samples: ['收到，我晚点看一下。', '这件事已经说过两次了，希望下次不要再出现。'] },
    { id: 'estimator', code: '04', name: '估个时间', eyebrow: 'HOW LONG', title: '估个时间', subtitle: '不给一个假装精确的数字，只给最短、最可能、最长。', samples: ['洗碗', '整理一份报销材料', '写 8 页汇报 PPT'] },
    { id: 'compiler', code: '05', name: '倒倒脑子', eyebrow: 'BRAIN DUMP', title: '倒倒脑子', subtitle: '把脑子里的一团线倒出来，分成现在能做、要先准备、可以以后再说。', samples: ['明天要交报告还没写，快递没取，房间很乱，猫粮快没了，烦死了'] },
    { id: 'professor', code: '06', name: '讲明白', eyebrow: 'MAKE IT CLEAR', title: '讲明白', subtitle: '从“完全没听过”讲到“同行也能讨论”，你可以自己选停在哪一层。', samples: ['复利', 'API', '为什么人会拖延'] },
    { id: 'consultant', code: '07', name: '帮我权衡', eyebrow: 'WEIGH IT UP', title: '帮我权衡', subtitle: '把选项摊开，看见好处、代价和适用条件。决定仍然由你来做。', samples: ['要不要换工作：\n- 留在现在公司\n- 去新公司', '纠结租房：\n- 继续住现在的\n- 搬到公司附近'] },
    { id: 'taskmaster', code: '08', name: '只做一件', eyebrow: 'ONE THING', title: '只做一件', subtitle: '现在只看一条。开始计时，做完，再看下一条。', samples: [] },
    { id: 'chef', code: '09', name: '冰箱出菜', eyebrow: 'WHAT CAN I MAKE', title: '冰箱出菜', subtitle: '把手头有的东西写下来，看看今天能做什么，缺什么也直说。', samples: ['鸡蛋 番茄 米饭 葱', '土豆 青椒 面条'] },
  ];

  const TONES = ['更专业', '更社交（更啰嗦）', '更直接（说重点）', '更好读（拆短句）', '更正式', '更随意', '更有情绪', '更冷静', '改成要点列表', '换个说法（同义改写）'];
  const COOKWARE = ['只有一口锅', '有烤箱', '只有微波炉', '锅和烤箱都有'];
  const EMOTIONS = { neutral: '中性', friendly: '友好', cold: '冷淡', unhappy: '不满', hostile: '敌意' };
  const EMOTION_ORDER = ['neutral', 'friendly', 'cold', 'unhappy', 'hostile'];
  const COMPLEXITY = ['完全外行', '生活比喻', '基础概念', '能讲清机制', '接近同行', '同行讨论'];
  const CHEERS = ['做完这一件就够了。', '好，一步一步来。', '这一小步已经落地。', '先停一下，喝口水。'];

  const INPUT_CONFIG = {
    formalizer: { index: 1, label: '要改写的话', placeholder: '粘贴一段话，或者直接写下来…', chips: { key: 'tone', label: '选择语气', options: TONES }, text: { key: 'custom', label: '自定义语气（可选）', placeholder: '例如：像给导师写邮件，客气但不要太卑微' }, action: '换个语气', retry: '再生成', hint: 'Ctrl / Cmd + Enter 也可以提交' },
    judge: { index: 2, label: '把那条消息粘贴进来', placeholder: '邮件、微信、绩效反馈……都可以。', chips: { key: 'length', label: '建议回复长度', options: [['short', '简短'], ['detail', '详细']] }, action: '读一读', retry: '再读一版', hint: '判断只是参考，不是读心术' },
    estimator: { index: 3, label: '要估什么？', placeholder: '例如：整理一份报销材料', action: '估个时间', retry: '重新估一次', hint: '会给区间，不给假精确的单点' },
    compiler: { index: 4, label: '现在脑子里有什么，全部倒出来', placeholder: '不用整理，想到什么写什么，一行一件也行。', action: '整理一下', retry: '重新整理', hint: 'Ctrl / Cmd + Enter 也可以提交' },
    professor: { index: 5, label: '想弄懂什么？', placeholder: '一个词、一段话、一篇看不懂的说明都可以。', slider: { key: 'complexity', min: 0, max: 5, label: '讲给谁听' }, action: '讲明白', retry: '再换个说法', hint: '第二次一定换比喻，不复读' },
    consultant: { index: 6, label: '你在纠结什么？把选项也写出来', placeholder: '例如：要不要换工作？\n- 留在现在公司\n- 去新公司', action: '帮我权衡', retry: '重新分析', hint: '不替你做决定，只把条件摊开' },
    chef: { index: 8, label: '冰箱里有什么？', placeholder: '例如：鸡蛋 番茄 米饭 葱', fields: [{ key: 'avoid', label: '忌口 / 过敏', placeholder: '没有就留空' }, { key: 'servings', label: '人数', type: 'number', min: 1, max: 8 }, { key: 'minutes', label: '可用时间（分钟）', type: 'number', min: 5, max: 240, step: 5 }], chips: { key: 'cookware', label: '厨具', options: COOKWARE.map((item) => [item, item]) }, action: '看看能做什么', retry: '换两道菜', hint: '缺主料会直接说，不硬编' },
  };

  const state = {
    open: false,
    active: 'magic',
    busy: '',
    ai: { configured: false, model: '', hasKey: false },
    magic: loadMagic(),
    task: loadTask(),
    forms: {
      formalizer: { input: '', tone: TONES[0], custom: '' },
      judge: { input: '', length: 'short' },
      estimator: { input: '' },
      compiler: { input: '' },
      professor: { input: '', complexity: 1 },
      consultant: { input: '' },
      chef: { input: '', avoid: '', servings: 1, minutes: 45, cookware: COOKWARE[0] },
      taskmaster: { input: '' },
    },
    nonces: {},
    results: loadResults(),
  };

  let view = null;
  let host = null;
  let ticker = null;
  let dragId = '';
  let flashTimer = null;
  let keyGuard = null;

  const q = (sel, root = document) => root.querySelector(sel);
  const qa = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function make(tag, cls, value) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (value !== undefined && value !== null) node.textContent = value;
    return node;
  }

  function esc(value) {
    return String(value == null ? '' : value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function escAttr(value) {
    return esc(value).replace(/\n/g, '&#10;');
  }

  function pad2(n) { return String(n).padStart(2, '0'); }

  function todayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function uid(prefix = 'n') {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function clamp(value, min, max, fallback) {
    const n = Number(value);
    return Math.max(min, Math.min(max, Number.isFinite(n) ? n : fallback));
  }

  function readJson(key, fallback) {
    try {
      const value = JSON.parse(localStorage.getItem(key) || 'null');
      return value && typeof value === 'object' ? value : fallback;
    } catch {
      return fallback;
    }
  }

  function writeJson(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
  }

  function normalizeNode(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const textValue = String(raw.text || '').replace(/\s+/g, ' ').trim().slice(0, 240);
    if (!textValue) return null;
    return {
      id: typeof raw.id === 'string' && raw.id ? raw.id : uid(),
      text: textValue,
      done: Boolean(raw.done),
      estimate: String(raw.estimate || '').slice(0, 80),
      children: Array.isArray(raw.children) ? raw.children.map(normalizeNode).filter(Boolean).slice(0, 80) : [],
    };
  }

  function loadMagic() {
    const saved = readJson(MAGIC_KEY, {});
    return {
      roots: Array.isArray(saved.roots) ? saved.roots.map(normalizeNode).filter(Boolean) : [],
      selectedId: typeof saved.selectedId === 'string' ? saved.selectedId : '',
      collapsed: Array.isArray(saved.collapsed) ? saved.collapsed.filter((id) => typeof id === 'string') : [],
      spice: clamp(saved.spice, 1, 5, 3),
      meta: saved.meta || null,
    };
  }

  function loadTask() {
    const saved = readJson(TASK_KEY, {});
    const queue = Array.isArray(saved.queue) ? saved.queue.map((item) => ({
      id: typeof item.id === 'string' && item.id ? item.id : uid('t'),
      text: String(item.text || '').replace(/\s+/g, ' ').trim().slice(0, 240),
      estimate: String(item.estimate || '').slice(0, 80),
      done: Boolean(item.done),
    })).filter((item) => item.text).slice(0, 120) : [];
    const timer = saved.timer && typeof saved.timer === 'object' ? {
      taskId: String(saved.timer.taskId || ''),
      running: Boolean(saved.timer.running),
      startedAt: Number(saved.timer.startedAt) || 0,
      accumulated: Math.max(0, Number(saved.timer.accumulated) || 0),
    } : { taskId: '', running: false, startedAt: 0, accumulated: 0 };
    return {
      queue,
      currentId: queue.some((item) => item.id === saved.currentId) ? saved.currentId : (queue[0] ? queue[0].id : ''),
      timer,
      cheer: typeof saved.cheer === 'string' ? saved.cheer : '',
    };
  }

  function loadResults() {
    const saved = readJson(RESULT_KEY, {});
    return saved.results && typeof saved.results === 'object' ? saved.results : {};
  }

  function saveMagic() {
    writeJson(MAGIC_KEY, { roots: state.magic.roots, selectedId: state.magic.selectedId, collapsed: state.magic.collapsed, spice: state.magic.spice, meta: state.magic.meta });
  }

  function saveTask() { writeJson(TASK_KEY, state.task); }
  function saveResults() { writeJson(RESULT_KEY, { results: state.results }); }

  function flash(message, duration = 1900) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => { toast.hidden = true; }, duration);
  }

  function formatMinutes(value) {
    const n = Math.max(1, Math.round(Number(value) || 0));
    if (n < 60) return `${n} 分钟`;
    if (n < 1440) {
      const h = n / 60;
      return `${Number.isInteger(h) ? h : h.toFixed(1)} 小时`;
    }
    const d = n / 1440;
    return `${Number.isInteger(d) ? d : d.toFixed(1)} 天`;
  }

  function formatElapsed(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return h ? `${pad2(h)}:${pad2(m)}:${pad2(s)}` : `${pad2(m)}:${pad2(s)}`;
  }

  function metaLabel(meta) {
    if (!meta) return '';
    const mode = meta.mode === 'ai' ? 'AI' : '本地基础模式';
    const model = meta.mode === 'ai' && meta.model ? ` · ${meta.model}` : '';
    const ms = Number(meta.latencyMs);
    return `${mode}${model}${Number.isFinite(ms) ? ` · ${ms < 1000 ? ms + 'ms' : (ms / 1000).toFixed(1) + 's'}` : ''}`;
  }
  function copyText(value) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(value);
    return new Promise((resolve, reject) => {
      const area = document.createElement('textarea');
      area.value = value;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      try { document.execCommand('copy') ? resolve() : reject(new Error('copy failed')); }
      catch (err) { reject(err); }
      finally { area.remove(); }
    });
  }

  function downloadText(content, name, ext) {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${name}.${ext}`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2500);
  }

  function flattenNodes(list = state.magic.roots, depth = 0, result = []) {
    for (const node of list) {
      result.push({ node, depth });
      flattenNodes(node.children, depth + 1, result);
    }
    return result;
  }

  function findNode(id, list = state.magic.roots) {
    for (let index = 0; index < list.length; index += 1) {
      const node = list[index];
      if (node.id === id) return { node, list, index };
      const found = findNode(id, node.children);
      if (found) return found;
    }
    return null;
  }

  function containsNode(node, id) {
    if (!node) return false;
    if (node.id === id) return true;
    return node.children.some((child) => containsNode(child, id));
  }

  function setDone(node, value) {
    node.done = value;
    for (const child of node.children) setDone(child, value);
  }

  function treeText() {
    return flattenNodes().map(({ node, depth }) => `${'  '.repeat(depth)}${node.done ? '[x]' : '[ ]'} ${node.text}${node.estimate ? `  (${node.estimate})` : ''}`).join('\n');
  }

  function parseTree(value) {
    const roots = [];
    const stack = [];
    for (const raw of String(value || '').split(/\r?\n/)) {
      if (!raw.trim()) continue;
      const tabs = (raw.match(/^\t+/) || [''])[0].length;
      const spaces = (raw.match(/^ +/) || [''])[0].length;
      const depth = Math.max(0, tabs + Math.floor(spaces / 2));
      const done = /^\s*\[[xX]\]/.test(raw);
      let body = raw.trim().replace(/^\[[ xX]\]\s*/, '').replace(/^[-*•+]\s+/, '').trim();
      let estimate = '';
      const tail = body.match(/\s*\(([^()]{1,60})\)\s*$/);
      if (tail) { estimate = tail[1]; body = body.slice(0, tail.index).trim(); }
      if (!body) continue;
      const node = { id: uid(), text: body.slice(0, 240), done, estimate, children: [] };
      while (stack.length && stack[stack.length - 1].depth >= depth) stack.pop();
      if (!stack.length || depth === 0) roots.push(node);
      else stack[stack.length - 1].node.children.push(node);
      stack.push({ depth, node });
    }
    return roots;
  }

  function treeNode(textValue, children = []) {
    return { id: uid(), text: String(textValue || '').slice(0, 240), done: false, estimate: '', children };
  }

  function stepsToNodes(list) {
    return (Array.isArray(list) ? list : []).map((step) => treeNode(
      step && step.text,
      (Array.isArray(step && step.subtasks) ? step.subtasks : []).map((sub) => treeNode(sub)),
    )).filter((node) => node.text);
  }

  function serialize(tool, data, format = 'txt') {
    if (tool === 'magic') return treeText();
    if (!data) return '';
    if (tool === 'formalizer') {
      const original = state.results.formalizer ? state.results.formalizer.input : '';
      return format === 'md' ? `## 原文\n\n${original}\n\n## 改写\n\n${data.text || ''}` : `原文：\n${original}\n\n改写：\n${data.text || ''}`;
    }
    if (tool === 'judge') {
      const scores = Object.entries(data.scores || {}).map(([key, value]) => `- ${EMOTIONS[key] || key}：${Math.round(Number(value) * 100)}%`).join('\n');
      return [
        `整体情绪：${EMOTIONS[data.label] || data.label}（置信度 ${Math.round(Number(data.confidence) * 100)}%）`,
        scores ? `\n分布：\n${scores}` : '',
        `\n依据：\n${(data.evidence || []).map((line) => `- “${line}”`).join('\n')}`,
        `\n建议回复：\n${data.reply || data.shortReply || ''}`,
        '\n提示：这是模型判断，不是读心术。',
      ].join('\n');
    }
    if (tool === 'estimator') {
      return `最短：${formatMinutes(data.shortestMinutes)}\n最可能：${formatMinutes(data.likelyMinutes)}\n最长：${formatMinutes(data.longestMinutes)}\n\n为什么这么估：${data.reason || ''}`;
    }
    if (tool === 'compiler') {
      const group = (title, list) => `${title}\n${(list || []).map((line) => `- ${line}`).join('\n') || '- 无'}`;
      return [group('现在就能做', data.now), '', group('需要先准备', data.prepare), '', group('可以拖到以后', data.later), '', group('只是情绪，不用行动', data.feelings)].join('\n');
    }
    if (tool === 'professor') {
      return [`一句话版本\n${data.oneLine || ''}`, '', `展开讲\n${data.expanded || ''}`, '', `一个例子\n${data.example || ''}`, '', `一个反例\n${data.counterexample || ''}`].join('\n');
    }
    if (tool === 'consultant') {
      const opts = (data.options || []).map((opt) => `${opt.name}\n  好处：${(opt.pros || []).join('；') || '无'}\n  代价：${(opt.cons || []).join('；') || '无'}\n  何时是对的：${opt.whenRight || ''}`).join('\n\n');
      return `${opts || '还没有清楚的候选选项。'}\n\n判断标准：${data.criteria || ''}\n\n还需要知道：\n${(data.missingInfo || []).map((line) => `- ${line}`).join('\n') || '- 无'}`;
    }
    if (tool === 'chef') {
      return (data.dishes || []).map((dish) => [
        `【${dish.name}】约 ${formatMinutes(dish.minutes)} · 难度 ${dish.difficulty}/3`,
        `食材：${(dish.ingredients || []).map((item) => `${item.name}${item.have ? '' : '（缺）'}`).join('、')}`,
        dish.missing && dish.missing.length ? `缺少：${dish.missing.join('、')}` : '',
        ...(dish.steps || []).map((step, index) => `${index + 1}. ${step}`),
      ].filter(Boolean).join('\n')).join('\n\n');
    }
    return JSON.stringify(data, null, 2);
  }

  function copyResult(tool) {
    const textValue = serialize(tool, state.results[tool] && state.results[tool].data);
    if (!textValue) { flash('还没有可复制的内容'); return; }
    copyText(textValue).then(() => flash('已复制')).catch(() => flash('复制失败，请手动选择文本'));
  }

  function exportResult(tool, format = 'txt') {
    const data = tool === 'magic' ? {} : state.results[tool] && state.results[tool].data;
    if (tool !== 'magic' && !data) { flash('还没有可导出的内容'); return; }
    const stamp = new Date();
    const label = `${stamp.getFullYear()}${pad2(stamp.getMonth() + 1)}${pad2(stamp.getDate())}-${pad2(stamp.getHours())}${pad2(stamp.getMinutes())}`;
    downloadText(serialize(tool, data, format), `小步-${tool}-${label}`, format);
    flash(`已导出 .${format}`);
  }

  function action(label, handler, primary = false) {
    const button = make('button', `result-action${primary ? ' is-primary' : ''}`, label);
    button.type = 'button';
    button.addEventListener('click', handler);
    return button;
  }

  function noticeBox(error, retry) {
    if (!error || !error.message) return null;
    const wrap = make('div', 'result-notice');
    wrap.appendChild(make('span', '', error.fallback ? `AI 没接通，已自动换成本地基础模式。${error.message}` : error.message));
    if (retry) {
      const button = make('button', '', '再试一次');
      button.type = 'button';
      button.addEventListener('click', retry);
      wrap.appendChild(button);
    }
    return wrap;
  }

  function resultBar(tool, record, retry) {
    const bar = make('div', 'result-bar');
    const label = make('span', 'result-bar-label');
    label.innerHTML = `${tool === 'magic' ? '步骤树' : '结果'} <em>${esc(metaLabel(record && record.meta))}</em>`;
    bar.appendChild(label);
    bar.appendChild(action('复制', () => copyResult(tool)));
    if (retry) bar.appendChild(action(tool === 'professor' ? '换一种说法' : '再生成', retry, true));
    bar.appendChild(action('导出 .txt', () => exportResult(tool, 'txt')));
    bar.appendChild(action('导出 .md', () => exportResult(tool, 'md')));
    return bar;
  }

  function lineList(lines, empty = '没有需要单独列出的项目') {
    const list = make('ul', 'task-lines');
    if (!lines || !lines.length) {
      list.appendChild(make('li', 'group-empty', empty));
      return list;
    }
    for (const line of lines) list.appendChild(make('li', '', line));
    return list;
  }

  function block(title, content) {
    const section = make('section', 'section-block');
    section.appendChild(make('h3', '', title));
    section.appendChild(make('p', '', content || '—'));
    return section;
  }

  function emptyResult(tool) {
    const hints = {
      magic: '还没有步骤。上面写下一件事，按回车，就会长出第一层。',
      formalizer: '先粘贴一段话，再选一个语气。',
      judge: '粘贴一条消息，看看它的语气和依据。',
      estimator: '写下一件要估时间的事，会给出一个区间。',
      compiler: '把脑子里现在想到的，全部倒出来。',
      professor: '写一个概念，或一段看不懂的话。',
      consultant: '写下在纠结什么，再把候选项分成几行。',
      chef: '写下冰箱里有的食材，用空格或逗号分开。',
    };
    return make('div', 'result-empty', hints[tool] || '先写一句话，再点按钮。');
  }

  async function runTool(tool, input, options, nonce = 0) {
    if (!window.moon || typeof window.moon.aiRunTool !== 'function') {
      return { error: { message: 'AI 桥接不可用，请从桌面版打开。' } };
    }
    try { return await window.moon.aiRunTool({ tool, input, options, nonce }); }
    catch (err) { return { error: { message: err && err.message ? err.message : '工具调用失败' } }; }
  }

  function readResponse(response) {
    if (!response || typeof response !== 'object') return { data: null, error: { message: '没有收到结果' } };
    if (response.result) return { data: response.result, meta: response.meta || null, error: null };
    if (response.fallback && response.fallback.result) {
      return { data: response.fallback.result, meta: response.fallback.meta || null, error: { message: (response.error && response.error.message) || '模型调用失败', fallback: true } };
    }
    return { data: null, meta: response.meta || null, error: { message: (response.error && response.error.message) || '没有收到结果' } };
  }

  function updateAiPill() {
    const pill = q('#toolsAiPill', view || document);
    if (!pill) return;
    pill.classList.toggle('is-ai', state.ai.configured);
    pill.title = state.ai.configured ? `AI 已配置：${state.ai.model}` : '当前为本地基础模式，点此配置 AI';
    const label = pill.querySelector('span');
    if (label) label.textContent = state.ai.configured ? 'AI 已连接' : '本地模式';
  }

  function applyAi(info) {
    if (!info || typeof info !== 'object') return;
    state.ai = { configured: Boolean(info.configured), model: String(info.model || ''), hasKey: Boolean(info.hasKey) };
    updateAiPill();
  }

  async function refreshAi() {
    if (window.moon && typeof window.moon.aiGetConfig === 'function') {
      try { applyAi(await window.moon.aiGetConfig()); } catch { /* ignore */ }
    }
  }

  function ensureShell() {
    view = document.getElementById('toolsView');
    if (!view) return false;
    if (view.dataset.ready === '1') { host = q('#toolsPage', view); return true; }
    view.innerHTML = `
      <header class="tools-head">
        <div class="tools-brand">
          <p class="tools-eyebrow"><i></i>SMALL STEPS</p>
          <h1>小步</h1>
          <p>把太大的事，拆成一小步。</p>
        </div>
        <div class="tools-head-actions">
          <button id="toolsAiPill" class="ai-pill" type="button"><span>本地模式</span></button>
          <button id="toolsExit" class="tools-exit" type="button">返回月历</button>
        </div>
      </header>
      <nav class="tools-nav" role="tablist" aria-label="小步工具"></nav>
      <div class="tools-scroll" id="toolsScroll"><div id="toolsPage"></div></div>`;
    host = q('#toolsPage', view);
    const nav = q('.tools-nav', view);
    for (const tool of TOOLS) {
      const tab = make('button', 'tools-tab');
      tab.type = 'button';
      tab.dataset.tool = tool.id;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', 'false');
      tab.appendChild(make('b', '', tool.code));
      tab.appendChild(make('span', '', tool.name));
      tab.addEventListener('click', () => open(tool.id));
      nav.appendChild(tab);
    }
    nav.addEventListener('keydown', (event) => {
      const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      event.preventDefault();
      const index = TOOLS.findIndex((tool) => tool.id === state.active);
      const next = TOOLS[(index + step + TOOLS.length) % TOOLS.length];
      open(next.id);
      const focus = q('.tools-tab[data-tool="' + next.id + '"]', view);
      if (focus) focus.focus({ preventScroll: true });
    });
    q('#toolsExit', view).addEventListener('click', () => document.dispatchEvent(new CustomEvent('moon:request-tools-close')));
    q('#toolsAiPill', view).addEventListener('click', () => {
      const settings = document.getElementById('openSettings');
      if (settings) settings.click();
    });
    view.dataset.ready = '1';
    view.hidden = true;
    return true;
  }

  function syncTabs() {
    if (!view) return;
    for (const tab of qa('.tools-tab', view)) {
      tab.setAttribute('aria-selected', tab.dataset.tool === state.active ? 'true' : 'false');
      tab.tabIndex = tab.dataset.tool === state.active ? 0 : -1;
    }
  }

  function pageHead(def) {
    return `<div class="tool-page-head"><p class="tools-eyebrow">${def.eyebrow}</p><h2>${def.title}</h2><p>${def.subtitle}</p></div>`;
  }

  function sampleChips(def) {
    if (!def.samples || !def.samples.length) return '';
    return `<div class="tool-samples"><span>试试：</span>${def.samples.map((item, index) => `<button class="sample-chip" type="button" data-sample="${index}">${esc(item)}</button>`).join('')}</div>`;
  }

  function resultShell(tool, record, body, retry, extraBar = null) {
    const wrap = make('div', 'tool-result');
    wrap.appendChild(resultBar(tool, record, retry));
    if (extraBar) wrap.appendChild(extraBar);
    const notice = noticeBox(record && record.error, retry);
    if (notice) wrap.appendChild(notice);
    const surface = make('div', 'result-surface');
    surface.appendChild(body);
    wrap.appendChild(surface);
    return wrap;
  }

  function loading(label) {
    const box = make('div', 'tool-loading');
    box.appendChild(make('i'));
    box.appendChild(make('span', '', label || '想一下…'));
    return box;
  }

  function emotionBody(data) {
    const wrap = make('div');
    const label = EMOTIONS[data.label] || '中性';
    wrap.appendChild(make('span', `result-badge is-${data.label || 'neutral'}`, label));
    wrap.appendChild(make('div', 'result-headline', `${label} · ${Math.round(Number(data.confidence) * 100)}%`));
    wrap.appendChild(make('p', 'result-subline', '整体情绪'));
    const scores = make('div', 'score-list');
    for (const key of EMOTION_ORDER) {
      const value = data.scores && data.scores[key] !== undefined
        ? Number(data.scores[key])
        : key === data.label ? Number(data.confidence) : 0.1;
      const row = make('div', 'score-row');
      row.appendChild(make('span', '', EMOTIONS[key]));
      const track = make('span', 'score-track');
      const fill = make('i', `score-fill${key === data.label ? ' is-top' : ''}`);
      fill.style.width = `${Math.round(clamp(value, 0, 1, 0) * 100)}%`;
      track.appendChild(fill);
      row.appendChild(track);
      row.appendChild(make('span', 'score-value', `${Math.round(clamp(value, 0, 1, 0) * 100)}%`));
      scores.appendChild(row);
    }
    wrap.appendChild(scores);
    wrap.appendChild(make('p', 'result-col-label', '依据（引用原文）'));
    const quotes = make('ul', 'quote-list');
    for (const line of data.evidence || []) quotes.appendChild(make('li', '', line));
    if (!quotes.children.length) quotes.appendChild(make('li', '', '没有找到明显情绪词，按中性看更稳妥。'));
    wrap.appendChild(quotes);
    const reply = make('div', 'reply-box');
    reply.appendChild(make('p', 'result-col-label', '建议回复'));
    reply.appendChild(make('p', 'reply-text', data.reply || data.shortReply || ''));
    wrap.appendChild(reply);
    wrap.appendChild(make('p', 'result-disclaimer', '这是模型判断，不是读心术。请把它当作一个第三方视角，不要只根据它做重大决定。'));
    return wrap;
  }

  function estimatorBody(data) {
    const wrap = make('div');
    const band = make('div', 'estimate-band');
    for (const [title, minutes, note, likely] of [
      ['最短', data.shortestMinutes, '理想情况', false],
      ['最可能', data.likelyMinutes, '正常状态', true],
      ['最长', data.longestMinutes, '遇到阻碍', false],
    ]) {
      const cell = make('div', `estimate-cell${likely ? ' is-likely' : ''}`);
      cell.appendChild(make('span', '', title));
      cell.appendChild(make('b', '', formatMinutes(minutes)));
      cell.appendChild(make('em', '', note));
      band.appendChild(cell);
    }
    wrap.appendChild(band);
    wrap.appendChild(make('p', 'result-subline', `为什么这么估：${data.reason || ''}`));
    const jump = make('button', 'task-btn', '拆成几步，去「拆一下」');
    jump.type = 'button';
    jump.style.marginTop = '12px';
    jump.addEventListener('click', () => {
      const source = state.results.estimator && state.results.estimator.input;
      open('magic');
      if (source) addMagicRoot(source, { force: true });
    });
    wrap.appendChild(jump);
    return wrap;
  }

  function compilerBody(data) {
    const wrap = make('div');
    const grid = make('div', 'group-grid');
    for (const [title, items, note, feeling] of [
      ['现在就能做', data.now, '立刻可动', false],
      ['需要先准备', data.prepare, '先补齐条件', false],
      ['可以拖到以后', data.later, '不必现在做', false],
      ['只是情绪，不用行动', data.feelings, '看见就好', true],
    ]) {
      const card = make('div', `group-card${feeling ? ' feeling-card' : ''}`);
      const head = make('h3');
      head.appendChild(make('span', '', title));
      head.appendChild(make('span', '', note));
      card.appendChild(head);
      card.appendChild(lineList(items));
      grid.appendChild(card);
    }
    wrap.appendChild(grid);
    const jump = make('button', 'task-btn', '一键放进「拆一下」');
    jump.type = 'button';
    jump.style.marginTop = '12px';
    jump.addEventListener('click', () => {
      const lines = [...(data.now || []), ...(data.prepare || []), ...(data.later || [])];
      const existing = new Set(state.magic.roots.map((node) => node.text));
      let count = 0;
      for (const line of lines) {
        if (existing.has(line)) continue;
        state.magic.roots.push(treeNode(line));
        existing.add(line);
        count += 1;
      }
      saveMagic();
      open('magic');
      flash(count ? `已放进 ${count} 条` : '这些行动已经在树里了');
    });
    wrap.appendChild(jump);
    return wrap;
  }

  function consultantBody(data) {
    const wrap = make('div');
    if (data.options && data.options.length) {
      const grid = make('div', 'option-card-grid');
      for (const opt of data.options) {
        const card = make('div', 'option-card');
        card.appendChild(make('h4', '', opt.name));
        const pair = make('div', 'pros-cons');
        for (const [title, items] of [['好处', opt.pros], ['代价', opt.cons]]) {
          const column = make('div');
          column.appendChild(make('h5', '', title));
          const list = make('ul');
          for (const item of items || []) list.appendChild(make('li', '', item));
          column.appendChild(list);
          pair.appendChild(column);
        }
        card.appendChild(pair);
        card.appendChild(make('p', 'option-when', `什么情况下它是对的：${opt.whenRight || ''}`));
        grid.appendChild(card);
      }
      wrap.appendChild(grid);
    } else {
      wrap.appendChild(make('p', 'result-subline', '还没有看清候选项。先补充至少两个选项，再看利弊。'));
    }
    wrap.appendChild(block('如果只能选一个，按什么标准选', data.criteria));
    if (data.missingInfo && data.missingInfo.length) wrap.appendChild(block('还需要知道什么', data.missingInfo.map((line) => `· ${line}`).join('\n')));
    return wrap;
  }

  function chefBody(data) {
    const wrap = make('div');
    for (const dish of data.dishes || []) {
      const card = make('div', 'dish-card');
      const head = make('div', 'dish-head');
      head.appendChild(make('h4', '', dish.name));
      head.appendChild(make('span', 'dish-meta', `约 ${formatMinutes(dish.minutes)} · 难度 ${dish.difficulty}/3`));
      card.appendChild(head);
      const row = make('div', 'ingredient-row');
      for (const item of dish.ingredients || []) row.appendChild(make('span', `ingredient${item.have ? '' : ' is-missing'}`, item.name));
      card.appendChild(row);
      if (dish.missing && dish.missing.length) card.appendChild(make('p', 'dish-warning', `缺 ${dish.missing.join('、')}，这个完整版做不了。`));
      const steps = make('ol', 'step-list');
      for (const step of dish.steps || []) steps.appendChild(make('li', '', step));
      card.appendChild(steps);
      wrap.appendChild(card);
    }
    if (!wrap.children.length) wrap.appendChild(make('p', 'result-subline', '没有找到能直接做的方案，先补一两样主料再试。'));
    return wrap;
  }

  function resultBody(tool, data) {
    if (tool === 'formalizer') {
      const wrap = make('div', 'result-two-col');
      const left = make('div');
      left.appendChild(make('p', 'result-col-label', '原文'));
      left.appendChild(make('div', 'result-original', state.results.formalizer.input || ''));
      const right = make('div');
      right.appendChild(make('p', 'result-col-label', '改写'));
      right.appendChild(make('div', 'result-prose', data.text || ''));
      wrap.appendChild(left);
      wrap.appendChild(right);
      return wrap;
    }
    if (tool === 'judge') return emotionBody(data);
    if (tool === 'estimator') return estimatorBody(data);
    if (tool === 'compiler') return compilerBody(data);
    if (tool === 'professor') {
      const wrap = make('div');
      wrap.appendChild(block('一句话版本', data.oneLine));
      wrap.appendChild(block('展开讲', data.expanded));
      wrap.appendChild(block('一个例子', data.example));
      wrap.appendChild(block('一个反例', data.counterexample));
      return wrap;
    }
    if (tool === 'consultant') return consultantBody(data);
    if (tool === 'chef') return chefBody(data);
    return make('div', 'result-prose', JSON.stringify(data, null, 2));
  }

  function renderResult(tool, root = document) {
    const target = q('#toolResult', root);
    if (!target) return;
    if (state.busy === tool) { target.replaceChildren(loading(tool === 'professor' ? '正在换一种说法…' : '正在处理…')); return; }
    const record = state.results[tool];
    if (!record || !record.data) {
      if (record && record.error) {
        const wrap = make('div', 'tool-result');
        wrap.appendChild(noticeBox(record.error, () => regenerate(tool)));
        wrap.appendChild(emptyResult(tool));
        target.replaceChildren(wrap);
        return;
      }
      target.replaceChildren(emptyResult(tool));
      return;
    }
    target.replaceChildren(resultShell(tool, record, resultBody(tool, record.data), () => regenerate(tool)));
    if (tool === 'professor') {
      const extra = make('button', 'task-btn', '还是没懂，再换个说法');
      extra.type = 'button';
      extra.style.marginTop = '9px';
      extra.addEventListener('click', () => regenerate('professor'));
      target.appendChild(extra);
    }
  }

  function regenerate(tool) {
    if (state.busy) return;
    state.nonces[tool] = (state.nonces[tool] || 0) + 1;
    runShot(tool);
  }

  function optionsFor(tool) {
    const form = state.forms[tool] || {};
    if (tool === 'formalizer') return { tone: form.tone, custom: form.custom };
    if (tool === 'judge') return { length: form.length };
    if (tool === 'professor') return { complexity: form.complexity, regenerate: (state.nonces.professor || 0) > 0 };
    if (tool === 'chef') return { avoid: form.avoid, servings: form.servings, cookware: form.cookware, availableMinutes: form.minutes };
    return {};
  }

  async function runShot(tool) {
    if (state.busy) return;
    const form = state.forms[tool];
    const input = String(form && form.input || '').trim();
    if (!input) { flash('先写一句话'); const node = q('[data-input]'); if (node) node.focus(); return; }
    if (input.length > MAX_INPUT) { flash(`最多 ${MAX_INPUT} 个字符，先删掉一部分`); return; }
    state.busy = tool;
    renderCurrent();
    const result = readResponse(await runTool(tool, input, optionsFor(tool), state.nonces[tool] || 0));
    state.busy = '';
    state.results[tool] = { data: result.data, meta: result.meta, error: result.error, input };
    saveResults();
    renderCurrent();
  }

  function genericPage(def) {
    const tool = def.id;
    const cfg = INPUT_CONFIG[tool];
    const form = state.forms[tool];
    const page = make('div', 'tool-page');
    page.innerHTML = `
      ${pageHead(def)}
      <section class="tool-card">
        <label class="tool-field">
          <span class="tool-label">${cfg.label} <span class="tool-counter" data-counter></span></span>
          <textarea class="tool-area" data-input maxlength="4000" placeholder="${escAttr(cfg.placeholder)}">${escAttr(form.input)}</textarea>
        </label>
        ${sampleChips(def)}
        ${cfg.chips ? `<div class="tool-options"><p class="option-label">${cfg.chips.label}</p><div class="chip-group" data-chip-group>${cfg.chips.options.map((option) => { const value = Array.isArray(option) ? option[0] : option; const text = Array.isArray(option) ? option[1] : option; return `<button class="tool-chip" type="button" data-chip-value="${escAttr(value)}" aria-pressed="${String(form[cfg.chips.key]) === String(value) ? 'true' : 'false'}">${esc(text)}</button>`; }).join('')}</div></div>` : ''}
        ${cfg.text ? `<div class="tool-options"><label class="tool-field"><span class="tool-label">${cfg.text.label}</span><input class="tool-small-input" data-text-field type="text" maxlength="200" placeholder="${escAttr(cfg.text.placeholder)}" value="${escAttr(form[cfg.text.key])}" /></label></div>` : ''}
        ${cfg.slider ? `<div class="tool-options"><p class="option-label">${cfg.slider.label}</p><div class="slider-row"><input data-slider type="range" min="${cfg.slider.min}" max="${cfg.slider.max}" step="1" value="${form[cfg.slider.key]}" aria-label="${cfg.slider.label}" /><span class="slider-value" data-slider-value></span></div></div>` : ''}
        ${cfg.fields ? `<div class="tool-options"><div class="option-grid">${cfg.fields.map((field) => `<label class="option-field"><span>${field.label}</span><input class="tool-small-input" data-field="${field.key}" type="${field.type || 'text'}" ${field.type === 'number' ? `min="${field.min}" max="${field.max}" step="${field.step || 1}"` : 'maxlength="200"'} placeholder="${escAttr(field.placeholder || '')}" value="${escAttr(form[field.key])}" /></label>`).join('')}</div></div>` : ''}
        <div class="tool-submit-row">
          <button class="tool-primary" type="button" data-submit>${cfg.action}</button>
          <span class="tool-submit-hint">${cfg.hint}</span>
          <button class="tool-clear" type="button" data-clear>清空</button>
        </div>
      </section>
      <div id="toolResult"></div>`;

    const input = q('[data-input]', page);
    const counter = q('[data-counter]', page);
    const updateCounter = () => {
      counter.textContent = `${input.value.length} / ${MAX_INPUT}`;
      counter.classList.toggle('is-over', input.value.length > MAX_INPUT);
    };
    input.addEventListener('input', () => { form.input = input.value; updateCounter(); });
    updateCounter();
    for (const chip of qa('[data-sample]', page)) {
      chip.addEventListener('click', () => { input.value = def.samples[Number(chip.dataset.sample)] || ''; form.input = input.value; updateCounter(); input.focus(); });
    }
    const submit = () => runShot(tool);
    q('[data-submit]', page).addEventListener('click', submit);
    q('[data-clear]', page).addEventListener('click', () => clearTool(tool));
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); submit(); }
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); input.blur(); }
    });
    if (cfg.chips) {
      q('[data-chip-group]', page).addEventListener('click', (event) => {
        const chip = event.target.closest('[data-chip-value]');
        if (!chip) return;
        form[cfg.chips.key] = chip.dataset.chipValue;
        for (const item of qa('[data-chip-value]', page)) item.setAttribute('aria-pressed', item === chip ? 'true' : 'false');
      });
    }
    if (cfg.text) q('[data-text-field]', page).addEventListener('input', (event) => { form[cfg.text.key] = event.target.value; });
    if (cfg.fields) {
      for (const field of qa('[data-field]', page)) {
        field.addEventListener('input', () => {
          form[field.dataset.field] = field.type === 'number' ? Number(field.value) : field.value;
        });
      }
    }
    if (cfg.slider) {
      const slider = q('[data-slider]', page);
      const value = q('[data-slider-value]', page);
      const update = () => {
        form[cfg.slider.key] = Number(slider.value);
        value.textContent = COMPLEXITY[form[cfg.slider.key]] || '';
      };
      slider.addEventListener('input', update);
      update();
    }
    if (state.busy === tool) {
      const button = q('[data-submit]', page);
      button.disabled = true;
      button.textContent = '正在处理…';
    }
    renderResult(tool, page);
    return page;
  }

  function clearTool(tool) {
    const form = state.forms[tool];
    if (form) form.input = '';
    delete state.results[tool];
    saveResults();
    renderCurrent();
  }

  /* ---------------- Magic ---------------- */

  function magicPage() {
    const def = TOOLS[0];
    const page = make('div', 'tool-page');
    page.innerHTML = `
      ${pageHead(def)}
      <section class="tool-card">
        <label class="tool-field">
          <span class="tool-label">现在卡在哪件事上？ <span class="tool-counter" id="magicCount"></span></span>
          <div class="magic-root-row">
            <input class="tool-input" id="magicRootInput" type="text" maxlength="4000" autocomplete="off" placeholder="例如：洗碗、报税、写开题报告" />
            <button class="tool-primary" id="magicRootAdd" type="button">拆成小步</button>
          </div>
        </label>
        ${sampleChips(def)}
        <div class="tool-options">
          <p class="option-label">辣度：要拆到多细？</p>
          <div class="slider-row">
            <input id="magicSpice" type="range" min="1" max="5" step="1" value="${state.magic.spice}" aria-label="拆分辣度" />
            <span class="slider-value" id="magicSpiceValue"></span>
          </div>
        </div>
      </section>
      <section class="tool-card" style="margin-top:11px">
        <div class="result-bar">
          <span class="result-bar-label">步骤树 <em id="magicMeta">${esc(metaLabel(state.magic.meta))}</em></span>
          <button class="result-action" type="button" id="magicCopy">复制</button>
          <button class="result-action" type="button" id="magicExportTxt">导出 .txt</button>
          <button class="result-action" type="button" id="magicImport">导入文本</button>
          <button class="result-action" type="button" id="magicFold">全部折叠</button>
          <button class="result-action" type="button" id="magicClearDone">清空已完成</button>
        </div>
        <div id="magicImportBox" class="magic-import" hidden>
          <textarea class="tool-area" id="magicImportText" placeholder="每行一条，用两个空格缩进表示下一层。"></textarea>
          <div class="magic-import-actions">
            <button class="magic-ghost" type="button" id="magicImportCancel">取消</button>
            <button class="tool-primary" type="button" id="magicImportGo">导入</button>
          </div>
        </div>
        <div class="magic-progress-row">
          <div class="magic-progress"><i id="magicProgressBar"></i></div>
          <span class="magic-progress-text" id="magicProgressText"></span>
        </div>
        <div id="magicTree"></div>
      </section>`;
    const rootInput = q('#magicRootInput', page);
    const count = q('#magicCount', page);
    const updateCount = () => { count.textContent = `${rootInput.value.length} / ${MAX_INPUT}`; };
    rootInput.addEventListener('input', updateCount);
    for (const chip of qa('[data-sample]', page)) {
      chip.addEventListener('click', () => { rootInput.value = def.samples[Number(chip.dataset.sample)] || ''; updateCount(); rootInput.focus(); });
    }
    const spice = q('#magicSpice', page);
    const spiceValue = q('#magicSpiceValue', page);
    const updateSpice = () => {
      state.magic.spice = Number(spice.value);
      spiceValue.textContent = ['3–4 个大步', '4–5 步', '5–7 步', '7–9 步', '拆到原子动作'][state.magic.spice - 1];
    };
    spice.addEventListener('input', updateSpice);
    updateSpice();
    const submit = () => {
      const value = rootInput.value;
      rootInput.value = '';
      updateCount();
      addMagicRoot(value);
    };
    q('#magicRootAdd', page).addEventListener('click', submit);
    rootInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); submit(); }
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); rootInput.blur(); }
    });
    if (state.busy === 'magic') {
      const button = q('#magicRootAdd', page);
      button.disabled = true;
      button.textContent = '正在拆…';
    }
    q('#magicCopy', page).addEventListener('click', () => copyResult('magic'));
    q('#magicExportTxt', page).addEventListener('click', () => exportResult('magic', 'txt'));
    q('#magicImport', page).addEventListener('click', () => {
      const box = q('#magicImportBox', page);
      box.hidden = !box.hidden;
      if (!box.hidden) q('#magicImportText', page).value = treeText();
    });
    q('#magicImportCancel', page).addEventListener('click', () => { q('#magicImportBox', page).hidden = true; });
    q('#magicImportGo', page).addEventListener('click', () => {
      const roots = parseTree(q('#magicImportText', page).value);
      if (!roots.length) { flash('没有识别到可导入的步骤'); return; }
      state.magic.roots = roots;
      state.magic.selectedId = roots[0] ? roots[0].id : '';
      state.magic.collapsed = [];
      saveMagic();
      renderCurrent();
      flash('已导入步骤树');
    });
    q('#magicFold', page).addEventListener('click', () => {
      const ids = flattenNodes().filter(({ node }) => node.children.length).map(({ node }) => node.id);
      state.magic.collapsed = state.magic.collapsed.length >= ids.length ? [] : ids;
      saveMagic();
      renderTree();
    });
    q('#magicClearDone', page).addEventListener('click', () => {
      const before = flattenNodes().length;
      const prune = (list) => list.filter((node) => {
        if (node.done) return false;
        node.children = prune(node.children);
        return true;
      });
      state.magic.roots = prune(state.magic.roots);
      const after = flattenNodes().length;
      if (before === after) { flash('没有已完成的步骤'); return; }
      if (!findNode(state.magic.selectedId)) state.magic.selectedId = '';
      saveMagic();
      renderTree();
      flash(`已清空 ${before - after} 个完成项`);
    });
    renderTree(page);
    return page;
  }

  async function addMagicRoot(value, { force = false } = {}) {
    if (state.busy) return;
    const input = String(value || '').trim();
    if (!input) { flash('先写下一件事'); return; }
    const duplicate = !force && state.magic.roots.some((node) => node.text === input);
    if (duplicate) { flash('已经在树里了'); return; }
    state.busy = 'magic';
    renderCurrent();
    const result = readResponse(await runTool('magic', input, { spice: state.magic.spice, mode: 'add' }, 0));
    state.busy = '';
    if (!result.data) { renderCurrent(); flash(result.error && result.error.message ? result.error.message : '拆分失败，再试一次'); return; }
    const root = treeNode(input, stepsToNodes(result.data.steps));
    state.magic.roots.push(root);
    state.magic.selectedId = root.id;
    state.magic.meta = result.meta;
    saveMagic();
    renderCurrent();
    if (result.error) flash(`AI 没接通，已用本地模式。${result.error.message}`, 2600);
  }

  async function splitNode(id) {
    if (state.busy) return;
    const found = findNode(id);
    if (!found) return;
    state.busy = 'magic';
    renderCurrent();
    const root = flattenNodes().find(({ node }) => containsNode(node, id));
    const result = readResponse(await runTool('magic', found.node.text, {
      spice: state.magic.spice,
      mode: 'expand',
      parent: found.node.text,
      context: root ? root.node.text : found.node.text,
    }, 0));
    state.busy = '';
    if (!result.data) { renderCurrent(); flash(result.error && result.error.message ? result.error.message : '拆解失败'); return; }
    found.node.children = stepsToNodes(result.data.steps);
    state.magic.selectedId = found.node.id;
    state.magic.collapsed = state.magic.collapsed.filter((item) => item !== found.node.id);
    state.magic.meta = result.meta;
    saveMagic();
    renderCurrent();
    flash(`已按辣度 ${state.magic.spice} 拆开这一项`);
  }

  async function estimateNode(id) {
    if (state.busy) return;
    const found = findNode(id);
    if (!found) return;
    state.busy = 'magic';
    renderCurrent();
    const result = readResponse(await runTool('estimator', found.node.text, {}, 0));
    state.busy = '';
    if (result.data) {
      found.node.estimate = `${formatMinutes(result.data.shortestMinutes)}–${formatMinutes(result.data.longestMinutes)}`;
      saveMagic();
      renderCurrent();
      flash(`估好了：${found.node.estimate}`);
    } else {
      renderCurrent();
      flash(result.error && result.error.message ? result.error.message : '估算失败');
    }
  }

  function renderTree(root = document) {
    const target = q('#magicTree', root);
    if (!target) return;
    const tree = make('div', 'magic-tree');
    if (!state.magic.roots.length) {
      tree.appendChild(make('div', 'magic-empty', '还没有步骤。上面写下一件事，按回车，就会长出第一层。'));
    } else {
      for (const node of state.magic.roots) tree.appendChild(renderNode(node, 0));
    }
    target.replaceChildren(tree);
    const nodes = flattenNodes().map(({ node }) => node);
    const done = nodes.filter((node) => node.done).length;
    const bar = q('#magicProgressBar', root);
    const text = q('#magicProgressText', root);
    if (bar) bar.style.width = `${nodes.length ? Math.round((done / nodes.length) * 100) : 0}%`;
    if (text) text.textContent = nodes.length ? `${done} / ${nodes.length} 完成` : '还没有步骤';
  }

  function renderNode(node, depth) {
    const wrap = make('div', 'magic-node');
    const row = make('div', `magic-row${node.done ? ' is-done' : ''}${state.magic.selectedId === node.id ? ' is-selected' : ''}`);
    row.dataset.nodeId = node.id;
    row.style.paddingLeft = `${6 + depth * 18}px`;

    const handle = make('button', 'magic-drag', '⋮⋮');
    handle.type = 'button';
    handle.draggable = true;
    handle.title = '拖动排序；拖到行中间会变成子步骤';
    handle.addEventListener('dragstart', (event) => {
      dragId = node.id;
      row.classList.add('is-dragging');
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', node.id);
      }
    });
    handle.addEventListener('dragend', () => {
      dragId = '';
      row.classList.remove('is-dragging');
      for (const item of qa('.magic-row', document)) item.classList.remove('is-drop-before', 'is-drop-after', 'is-drop-target');
    });
    row.appendChild(handle);

    const twist = make('button', 'magic-twist', node.children.length ? (state.magic.collapsed.includes(node.id) ? '▸' : '▾') : '');
    twist.type = 'button';
    twist.setAttribute('aria-label', '展开或折叠');
    if (!node.children.length) twist.classList.add('is-empty');
    twist.addEventListener('click', (event) => {
      event.stopPropagation();
      if (!node.children.length) return;
      state.magic.collapsed = state.magic.collapsed.includes(node.id)
        ? state.magic.collapsed.filter((id) => id !== node.id)
        : [...state.magic.collapsed, node.id];
      saveMagic();
      renderTree();
    });
    row.appendChild(twist);

    const check = make('button', 'magic-check');
    check.type = 'button';
    check.setAttribute('aria-pressed', node.done ? 'true' : 'false');
    check.setAttribute('aria-label', node.done ? '标记为未完成' : '标记完成');
    check.addEventListener('click', () => {
      if (!node.done) setDone(node, true);
      else {
        node.done = false;
        if (node.children.some((child) => child.done)) flash('子步骤的完成状态已保留');
      }
      saveMagic();
      renderTree();
    });
    row.appendChild(check);

    const input = make('input', 'magic-text');
    input.type = 'text';
    input.maxLength = 240;
    input.value = node.text;
    input.setAttribute('aria-label', '步骤文字');
    input.addEventListener('focus', () => {
      state.magic.selectedId = node.id;
      for (const item of qa('.magic-row', document)) item.classList.toggle('is-selected', item.dataset.nodeId === node.id);
    });
    input.addEventListener('input', () => { node.text = input.value; saveMagic(); });
    input.addEventListener('blur', () => {
      const clean = input.value.replace(/\s+/g, ' ').trim();
      if (!clean) input.value = node.text;
      else node.text = clean;
      saveMagic();
    });
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') { event.preventDefault(); input.blur(); splitNode(node.id); }
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); input.blur(); }
    });
    row.appendChild(input);

    if (node.estimate) row.appendChild(make('span', 'magic-estimate', node.estimate));

    const actions = make('div', 'magic-actions');
    const split = make('button', 'magic-action', '拆解');
    split.type = 'button';
    split.addEventListener('click', () => splitNode(node.id));
    actions.appendChild(split);
    const estimate = make('button', 'magic-action', node.estimate ? '重估' : '估算');
    estimate.type = 'button';
    estimate.addEventListener('click', () => estimateNode(node.id));
    actions.appendChild(estimate);
    if (!node.children.length) {
      const add = make('button', 'magic-action', '加入今日');
      add.type = 'button';
      add.addEventListener('click', () => addNodeToToday(node.id));
      actions.appendChild(add);
    }
    const remove = make('button', 'magic-action is-danger', '删除');
    remove.type = 'button';
    remove.addEventListener('click', () => {
      const found = findNode(node.id);
      if (!found) return;
      found.list.splice(found.index, 1);
      if (!findNode(state.magic.selectedId)) state.magic.selectedId = '';
      saveMagic();
      renderTree();
    });
    actions.appendChild(remove);
    row.appendChild(actions);

    row.addEventListener('dragover', (event) => {
      if (!dragId || dragId === node.id) return;
      const dragged = findNode(dragId);
      if (dragged && containsNode(dragged.node, node.id)) return;
      event.preventDefault();
      const rect = row.getBoundingClientRect();
      const ratio = (event.clientY - rect.top) / Math.max(1, rect.height);
      for (const item of qa('.magic-row', document)) item.classList.remove('is-drop-before', 'is-drop-after', 'is-drop-target');
      row.classList.add(ratio < 0.3 ? 'is-drop-before' : ratio > 0.7 ? 'is-drop-after' : 'is-drop-target');
    });
    row.addEventListener('dragleave', () => row.classList.remove('is-drop-before', 'is-drop-after', 'is-drop-target'));
    row.addEventListener('drop', (event) => {
      if (!dragId) return;
      event.preventDefault();
      const rect = row.getBoundingClientRect();
      const ratio = (event.clientY - rect.top) / Math.max(1, rect.height);
      moveNode(dragId, node.id, ratio < 0.3 ? 'before' : ratio > 0.7 ? 'after' : 'inside');
      dragId = '';
    });
    wrap.appendChild(row);

    if (node.children.length && !state.magic.collapsed.includes(node.id)) {
      const children = make('div', 'magic-children');
      for (const child of node.children) children.appendChild(renderNode(child, depth + 1));
      wrap.appendChild(children);
    }
    return wrap;
  }

  function moveNode(sourceId, targetId, placement) {
    if (sourceId === targetId) return;
    const source = findNode(sourceId);
    const target = findNode(targetId);
    if (!source || !target || containsNode(source.node, targetId)) { flash('不能把步骤放进它自己的子步骤里'); return; }
    const copy = JSON.parse(JSON.stringify(state.magic.roots));
    const locate = (list, id) => {
      for (let index = 0; index < list.length; index += 1) {
        if (list[index].id === id) return { node: list[index], list, index };
        const found = locate(list[index].children, id);
        if (found) return found;
      }
      return null;
    };
    const src = locate(copy, sourceId);
    if (!src) return;
    const [moving] = src.list.splice(src.index, 1);
    const dst = locate(copy, targetId);
    if (!dst) return;
    if (placement === 'inside') { dst.node.children.push(moving); dst.node.done = false; }
    else dst.list.splice(dst.index + (placement === 'after' ? 1 : 0), 0, moving);
    state.magic.roots = copy;
    saveMagic();
    renderTree();
  }
  /* ---------------- Taskmaster ---------------- */

  function currentTask() {
    const queue = state.task.queue;
    if (!queue.length) return null;
    const selected = queue.find((item) => item.id === state.task.currentId);
    if (selected && !selected.done) return selected;
    return queue.find((item) => !item.done) || null;
  }

  function pickNextUndone(afterId) {
    const queue = state.task.queue;
    if (!queue.length) return null;
    let start = queue.findIndex((item) => item.id === afterId);
    if (start < 0) start = queue.length - 1;
    for (let i = 1; i <= queue.length; i += 1) {
      const item = queue[(start + i) % queue.length];
      if (!item.done && item.id !== afterId) return item;
    }
    return null;
  }

  function taskElapsed(task) {
    const timer = state.task.timer;
    if (!task || timer.taskId !== task.id) return 0;
    return timer.accumulated + (timer.running ? Math.max(0, Date.now() - timer.startedAt) : 0);
  }

  function addNodeToToday(id) {
    const found = findNode(id);
    if (!found) return;
    const node = found.node;
    let item = state.task.queue.find((entry) => entry.text === node.text && !entry.done);
    if (!item) {
      item = { id: uid('t'), text: node.text, estimate: node.estimate || '', done: false };
      state.task.queue.unshift(item);
    }
    state.task.currentId = item.id;
    state.task.timer = { taskId: '', running: false, startedAt: 0, accumulated: 0 };
    state.task.cheer = '';
    saveTask();
    open('taskmaster');
    flash('已加入今日 · 现在只看这一件');
  }

  function importMagicLeaves() {
    const leaves = flattenNodes().filter(({ node }) => !node.children.length && !node.done);
    let count = 0;
    for (const { node } of leaves) {
      if (state.task.queue.some((entry) => entry.text === node.text && !entry.done)) continue;
      state.task.queue.push({ id: uid('t'), text: node.text, estimate: node.estimate || '', done: false });
      count += 1;
    }
    if (!state.task.queue.some((entry) => entry.id === state.task.currentId && !entry.done)) {
      const next = state.task.queue.find((entry) => !entry.done);
      state.task.currentId = next ? next.id : '';
    }
    saveTask();
    renderCurrent();
    flash(count ? `从步骤树带了 ${count} 条过来` : '没有可导入的新小步');
  }

  function addTaskManually() {
    const input = document.getElementById('taskAddInput');
    const textValue = String(input && input.value || '').replace(/\s+/g, ' ').trim().slice(0, 240);
    if (!textValue) { flash('先写一条要做的'); return; }
    const item = { id: uid('t'), text: textValue, estimate: '', done: false };
    state.task.queue.unshift(item);
    const active = currentTask();
    if (!active || active.done) state.task.currentId = item.id;
    state.task.cheer = '';
    saveTask();
    renderCurrent();
    const next = document.getElementById('taskAddInput');
    if (next) next.focus();
  }

  function startTaskTimer() {
    const task = currentTask();
    if (!task) return;
    const timer = state.task.timer;
    if (timer.taskId !== task.id) {
      timer.taskId = task.id;
      timer.accumulated = 0;
    }
    timer.running = true;
    timer.startedAt = Date.now();
    saveTask();
    renderCurrent();
  }

  function pauseTaskTimer() {
    const timer = state.task.timer;
    if (timer.running) {
      timer.accumulated += Math.max(0, Date.now() - timer.startedAt);
      timer.running = false;
      timer.startedAt = 0;
    }
    saveTask();
    renderCurrent();
  }

  function completeTask() {
    const task = currentTask();
    if (!task) return;
    const timer = state.task.timer;
    if (timer.taskId === task.id && timer.running) {
      timer.accumulated += Math.max(0, Date.now() - timer.startedAt);
    }
    timer.running = false;
    timer.startedAt = 0;
    task.done = true;
    const next = pickNextUndone(task.id);
    state.task.currentId = next ? next.id : '';
    state.task.cheer = CHEERS[Math.floor(Math.random() * CHEERS.length)];
    saveTask();
    renderCurrent();
  }

  function switchTask() {
    const task = currentTask();
    const next = pickNextUndone(task ? task.id : '');
    if (!next) { flash('队列里没有别的未完成任务了'); return; }
    state.task.currentId = next.id;
    state.task.cheer = '';
    saveTask();
    renderCurrent();
  }

  async function breakCurrentTask() {
    const task = currentTask();
    if (!task) return;
    let root = state.magic.roots.find((node) => node.text === task.text);
    open('magic');
    if (!root) {
      await addMagicRoot(task.text, { force: true });
      root = state.magic.roots.find((node) => node.text === task.text);
    }
    if (root) {
      state.magic.selectedId = root.id;
      saveMagic();
      renderTree();
      flash('已经放进「拆一下」，点这一项的「拆解」继续拆');
    }
  }

  function taskStats() {
    const queue = state.task.queue;
    const done = queue.filter((item) => item.done).length;
    return { total: queue.length, done, left: queue.length - done };
  }

  function taskmasterPage() {
    const def = TOOLS[7];
    const page = make('div', 'tool-page');
    page.innerHTML = `
      ${pageHead(def)}
      <section class="tool-card">
        <div class="task-add-row">
          <input class="tool-input" id="taskAddInput" type="text" maxlength="240" autocomplete="off" placeholder="手里还有什么，一条一条加…" />
          <button class="tool-primary" id="taskAddBtn" type="button">加入</button>
        </div>
        <div class="task-add-row">
          <button class="magic-ghost" id="taskImportBtn" type="button">从「拆一下」导入未完成的小步</button>
        </div>
      </section>
      <section class="task-stage" id="taskStage"></section>
      <p class="task-queue-note" id="taskQueueNote"></p>`;
    const input = q('#taskAddInput', page);
    const submit = () => addTaskManually();
    q('#taskAddBtn', page).addEventListener('click', submit);
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); submit(); }
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); input.blur(); }
    });
    q('#taskImportBtn', page).addEventListener('click', importMagicLeaves);
    renderTaskStage(q('#taskStage', page), q('#taskQueueNote', page));
    return page;
  }

  function renderTaskStage(stage, note) {
    if (!stage) return;
    const task = currentTask();
    const stats = taskStats();
    const allDone = stats.total > 0 && stats.done === stats.total;
    if (note) {
      note.textContent = allDone
        ? `今天加进来的 ${stats.total} 条都做完了。不用再加一条来证明什么。`
        : stats.total
          ? `队列 ${stats.total} 条 · 已完成 ${stats.done} 条 · 剩下的都在这里，做完一条自动跳到下一条。`
          : '队列还是空的。加一条，或者去「拆一下」把一件大事拆开。';
    }
    stage.replaceChildren();
    const count = make('p', 'task-count');
    if (!task) {
      count.textContent = allDone ? 'ALL DONE · 今天到这里' : 'NOW · ONE THING';
      stage.appendChild(count);
      const empty = make('p', 'task-current', allDone ? '今天的都做完了' : '先加一条');
      empty.style.fontSize = '26px';
      stage.appendChild(empty);
      stage.appendChild(make('p', 'task-estimate', allDone
        ? '不用再加一件来证明。先歇一会儿，想加的时候上面随时能加。'
        : '不用一次想完全部，只放一件现在要做的。'));
      const buttons = make('div', 'task-buttons');
      if (allDone) {
        const cheer = make('button', 'task-btn', '再歇一分钟');
        cheer.type = 'button';
        cheer.addEventListener('click', () => flash('好，就一分钟。'));
        buttons.appendChild(cheer);
      }
      const add = make('button', 'task-btn is-primary', '从「拆一下」带一条过来');
      add.type = 'button';
      add.addEventListener('click', () => open('magic'));
      buttons.appendChild(add);
      stage.appendChild(buttons);
      const input = document.getElementById('taskAddInput');
      if (input) setTimeout(() => input.focus({ preventScroll: true }), 40);
      return;
    }
    count.textContent = `还剩 ${stats.left} 条 · 已完成 ${stats.done} / ${stats.total}`;
    stage.appendChild(count);
    stage.appendChild(make('p', 'task-current', task.text));
    stage.appendChild(make('p', 'task-estimate', task.estimate ? `预计 ${task.estimate}` : '还没估时间 · 可以先做 5 分钟'));
    const timerLabel = make('div', `task-timer${state.task.timer.running && state.task.timer.taskId === task.id ? ' is-running' : ''}`);
    timerLabel.id = 'taskTimer';
    timerLabel.textContent = formatElapsed(taskElapsed(task));
    stage.appendChild(timerLabel);
    const buttons = make('div', 'task-buttons');
    const running = state.task.timer.running && state.task.timer.taskId === task.id;
    const timerBtn = make('button', 'task-btn', running ? '暂停' : (taskElapsed(task) ? '继续计时' : '开始计时'));
    timerBtn.type = 'button';
    timerBtn.addEventListener('click', () => (running ? pauseTaskTimer() : startTaskTimer()));
    buttons.appendChild(timerBtn);
    const doneBtn = make('button', 'task-btn is-done', '完成');
    doneBtn.type = 'button';
    doneBtn.addEventListener('click', completeTask);
    buttons.appendChild(doneBtn);
    const smaller = make('button', 'task-btn', '拆小一点');
    smaller.type = 'button';
    smaller.addEventListener('click', breakCurrentTask);
    buttons.appendChild(smaller);
    const another = make('button', 'task-btn', '换一条');
    another.type = 'button';
    another.addEventListener('click', switchTask);
    buttons.appendChild(another);
    stage.appendChild(buttons);
    if (state.task.cheer) {
      const cheer = make('p', 'task-encourage', state.task.cheer);
      cheer.id = 'taskCheer';
      stage.appendChild(cheer);
    }
    const paint = () => { timerLabel.textContent = formatElapsed(taskElapsed(task)); };
    paint();
    ticker = setInterval(paint, 500);
  }
  /* ---------------- routing ---------------- */

  function toolDef(toolId) {
    return TOOLS.find((tool) => tool.id === toolId) || TOOLS[0];
  }

  function pageFor(toolId) {
    if (toolId === 'magic') return magicPage();
    if (toolId === 'taskmaster') return taskmasterPage();
    return genericPage(toolDef(toolId));
  }

  function renderCurrent({ reset = false } = {}) {
    clearInterval(ticker);
    ticker = null;
    if (!host) return;
    const scroll = view ? q('#toolsScroll', view) : null;
    const offset = reset || !scroll ? 0 : scroll.scrollTop;
    host.replaceChildren(pageFor(state.active));
    if (state.active === 'magic') renderTree(host);
    else if (state.active !== 'taskmaster') renderResult(state.active, host);
    syncTabs();
    if (!scroll) return;
    scroll.scrollTop = offset;
  }

  function open(toolId = '', options = {}) {
    if (!ensureShell()) return;
    if (toolId && TOOLS.some((tool) => tool.id === toolId)) state.active = toolId;
    state.open = true;
    view.hidden = false;
    document.body.classList.add('is-tools-mode');
    renderCurrent({ reset: true });
    if (options.settings) {
      const settings = document.getElementById('openSettings');
      if (settings) settings.click();
    }
    const first = q('[data-input], #magicRootInput, #taskAddInput', view);
    if (first && options.focus !== false) {
      setTimeout(() => { try { first.focus({ preventScroll: true }); } catch { /* ignore */ } }, 60);
    }
  }

  function close() {
    clearInterval(ticker);
    ticker = null;
    state.open = false;
    document.body.classList.remove('is-tools-mode');
    if (view) view.hidden = true;
  }

  function setTool(toolId) {
    if (!TOOLS.some((tool) => tool.id === toolId)) return;
    state.active = toolId;
    if (!state.open) open(toolId);
    else renderCurrent({ reset: true });
  }

  function getState() {
    return {
      open: state.open,
      active: state.active,
      busy: state.busy,
      ai: { ...state.ai },
      magic: state.magic,
      task: state.task,
    };
  }

  /* ---------------- boot ---------------- */

  ensureShell();
  refreshAi();

  document.addEventListener('moon:state-applied', (event) => {
    const detail = event && event.detail;
    if (detail && detail.meta && detail.meta.ai) applyAi(detail.meta.ai);
  });

  window.MoonTools = { open, close, setTool, getState, refreshAi };
  window.__moonOpenTools = open;
  window.__moonExitTools = () => document.dispatchEvent(new CustomEvent('moon:request-tools-close'));
  window.__moonToolsState = getState;
  window.__moonToolsRun = (tool, input, options) => runTool(tool, input, options || {}, 0);
})();