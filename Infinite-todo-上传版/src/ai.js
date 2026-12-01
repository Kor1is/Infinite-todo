'use strict';

/* OpenAI-compatible model bridge.
   The renderer never sees the API key; requests are sent from the main process. */

const { safeStorage } = require('electron');

const DEFAULT_BASE = 'https://api.deepseek.com/v1';
const DEFAULT_MODEL = 'deepseek-chat';
const REQUEST_TIMEOUT = 30000;

class AiError extends Error {
  constructor(code, message, extra = {}) {
    super(message);
    this.name = 'AiError';
    this.code = code;
    this.extra = extra;
  }
}

function cleanText(value, max = 300) {
  return String(value == null ? '' : value).trim().slice(0, max);
}

function storedKey(store) {
  const settings = store && store.settings ? store.settings : {};
  const enc = typeof settings.aiApiKeyEnc === 'string' ? settings.aiApiKeyEnc : '';
  if (enc) {
    try {
      if (safeStorage.isEncryptionAvailable()) {
        const buf = Buffer.from(enc, 'base64');
        return safeStorage.decryptString(buf).trim();
      }
    } catch {
      // fall through to the legacy/local plain key
    }
  }
  return cleanText(settings.aiApiKey, 500);
}

function keyFor(store) {
  return storedKey(store);
}

function publicInfo(store) {
  const settings = store && store.settings ? store.settings : {};
  const baseUrl = cleanText(settings.aiBaseUrl, 500);
  const model = cleanText(settings.aiModel, 120);
  const key = keyFor(store);
  return {
    configured: Boolean(key && baseUrl && model),
    baseUrl,
    model,
    hasKey: Boolean(key),
    encryption: (() => {
      try { return Boolean(safeStorage.isEncryptionAvailable()); } catch { return false; }
    })(),
    defaultBaseUrl: DEFAULT_BASE,
    defaultModel: DEFAULT_MODEL,
  };
}

function saveConfig(store, patch) {
  if (!patch || typeof patch !== 'object') return publicInfo(store);
  const clean = {};
  if ('baseUrl' in patch) clean.aiBaseUrl = cleanText(patch.baseUrl, 500);
  if ('model' in patch) clean.aiModel = cleanText(patch.model, 120);

  for (const value of [clean.aiBaseUrl, clean.aiBaseUrl ? clean.aiBaseUrl : DEFAULT_BASE]) {
    if (value && !/^https?:\/\//i.test(value)) {
      throw new AiError('BAD_CONFIG', '模型地址需要以 http:// 或 https:// 开头');
    }
  }

  if ('apiKey' in patch || patch.clearKey) {
    const key = cleanText(patch.apiKey, 500);
    if (key) {
      let encrypted = false;
      try {
        if (safeStorage.isEncryptionAvailable()) {
          clean.aiApiKeyEnc = safeStorage.encryptString(key).toString('base64');
          clean.aiApiKey = '';
          encrypted = true;
        }
      } catch {
        encrypted = false;
      }
      if (!encrypted) {
        clean.aiApiKey = key;
        clean.aiApiKeyEnc = '';
      }
    } else if (patch.clearKey) {
      clean.aiApiKeyEnc = '';
      clean.aiApiKey = '';
    }
  }
  store.saveSettings(clean);
  return publicInfo(store);
}

function endpointFor(baseUrl) {
  let base = cleanText(baseUrl || DEFAULT_BASE, 500).replace(/\/+$/, '');
  if (/\/chat\/completions$/i.test(base)) return base;
  return base + '/chat/completions';
}

function parseJsonLoose(raw) {
  let text = String(raw == null ? '' : raw).trim();
  if (!text) throw new AiError('INVALID_JSON', '模型返回了空内容');
  text = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  const first = text.indexOf('{');
  const last = text.lastIndexOf('}');
  if (first >= 0 && last > first) {
    text = text.slice(first, last + 1);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new AiError('INVALID_JSON', '模型返回的不是合法 JSON，已自动重试一次');
  }
}

function typeOf(value) {
  if (Array.isArray(value)) return 'array';
  if (value === null) return 'null';
  if (Number.isInteger(value)) return 'integer';
  return typeof value;
}

function validate(schema, value, path = '$') {
  if (!schema || typeof schema !== 'object') return;
  const expected = schema.type;
  if (expected && expected !== 'any') {
    const actual = typeOf(value);
    if (expected === 'number') {
      if (actual !== 'number' && actual !== 'integer') return path + ' 应为数字';
    } else if (expected !== actual) {
      return path + ' 应为 ' + expected + '，实际是 ' + actual;
    }
  }
  if (schema.enum && !schema.enum.includes(value)) {
    return path + ' 不在允许的取值范围内';
  }
  if (typeof value === 'string') {
    if (schema.minLength != null && value.length < schema.minLength) return path + ' 太短';
    if (schema.maxLength != null && value.length > schema.maxLength) return path + ' 太长';
  }
  if (typeof value === 'number') {
    if (schema.minimum != null && value < schema.minimum) return path + ' 小于最小值';
    if (schema.maximum != null && value > schema.maximum) return path + ' 大于最大值';
  }
  if (Array.isArray(value)) {
    if (schema.minItems != null && value.length < schema.minItems) return path + ' 条目太少';
    if (schema.maxItems != null && value.length > schema.maxItems) return path + ' 条目太多';
    if (schema.items) {
      for (let i = 0; i < value.length; i += 1) {
        const err = validate(schema.items, value[i], path + '[' + i + ']');
        if (err) return err;
      }
    }
  }
  if (value && typeof value === 'object' && !Array.isArray(value) && schema.properties) {
    for (const key of schema.required || []) {
      if (!(key in value)) return path + '.' + key + ' 缺失';
    }
    for (const [key, childSchema] of Object.entries(schema.properties)) {
      if (!(key in value)) continue;
      const err = validate(childSchema, value[key], path + '.' + key);
      if (err) return err;
    }
  }
  return '';
}

async function fetchCompletion(config, body, deadline) {
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw new AiError('TIMEOUT', '模型响应超时，请稍后再试');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.min(REQUEST_TIMEOUT, remaining));
  let response;
  try {
    response = await fetch(endpointFor(config.baseUrl), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + config.apiKey,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw new AiError('TIMEOUT', '模型响应超过 30 秒，已停止。可以点「再试一次」');
    }
    throw new AiError('NETWORK', '连接模型失败：' + (err && err.message ? err.message : '网络不可用'));
  } finally {
    clearTimeout(timer);
  }

  let payload = null;
  const raw = await response.text();
  try {
    payload = JSON.parse(raw);
  } catch {
    payload = null;
  }
  if (!response.ok) {
    const providerMessage = payload && payload.error && payload.error.message
      ? String(payload.error.message)
      : raw.slice(0, 240);
    if (response.status === 401 || response.status === 403) {
      throw new AiError('AUTH', 'API Key 无效或无权限：' + providerMessage, { status: response.status });
    }
    if (response.status === 429) {
      throw new AiError('RATE_LIMIT', '模型调用太频繁，请稍后再试', { status: response.status });
    }
    if (response.status === 400 || response.status === 422) {
      throw new AiError('BAD_REQUEST', '模型不接受这次请求：' + providerMessage, { status: response.status });
    }
    throw new AiError('UPSTREAM', '模型服务出错（' + response.status + '）：' + providerMessage, { status: response.status });
  }
  const choice = payload && payload.choices && payload.choices[0];
  const content = choice && choice.message
    ? (choice.message.content || choice.message.reasoning_content || '')
    : '';
  if (!content) throw new AiError('EMPTY', '模型没有返回内容，请再试一次');
  return String(content);
}

function requestBody(config, messages, schema, name, temperature, maxTokens, jsonMode) {
  const body = {
    model: config.model,
    messages,
    temperature,
    max_tokens: maxTokens,
  };
  if (jsonMode === 'schema') {
    body.response_format = {
      type: 'json_schema',
      json_schema: { name: name || 'result', strict: true, schema },
    };
  } else if (jsonMode === 'object') {
    body.response_format = { type: 'json_object' };
  }
  return body;
}

async function completeJson(config, { messages, schema, name = 'result', temperature = 0.35, maxTokens = 2200 }) {
  const deadline = Date.now() + REQUEST_TIMEOUT;
  const attempts = [];
  try {
    const raw = await fetchCompletion(config, requestBody(config, messages, schema, name, temperature, maxTokens, 'schema'), deadline);
    attempts.push(raw);
  } catch (err) {
    if (!(err instanceof AiError) || err.code !== 'BAD_REQUEST') throw err;
    const raw = await fetchCompletion(config, requestBody(config, messages, schema, name, temperature, maxTokens, null), deadline);
    attempts.push(raw);
  }

  let lastError = null;
  for (let i = 0; i < attempts.length; i += 1) {
    try {
      const parsed = parseJsonLoose(attempts[i]);
      const invalid = validate(schema, parsed);
      if (invalid) throw new AiError('INVALID_JSON', '返回结构不符合要求：' + invalid);
      return parsed;
    } catch (err) {
      lastError = err;
    }
  }

  // Exactly one repair attempt, as specified.
  const repair = [
    ...messages,
    { role: 'assistant', content: attempts[0] || '' },
    {
      role: 'user',
      content: '上面的输出无法通过 JSON 结构校验（' + (lastError ? lastError.message : '格式错误') +
        '）。请只输出一个合法 JSON 对象，不要解释、不要 Markdown 代码块，并严格符合以下 JSON Schema：\n' +
        JSON.stringify(schema),
    },
  ];
  const fixed = await fetchCompletion(config, requestBody(config, repair, schema, name, temperature, maxTokens, 'object'), deadline);
  const parsed = parseJsonLoose(fixed);
  const invalid = validate(schema, parsed);
  if (invalid) {
    throw new AiError('INVALID_JSON', '模型连续两次没有返回可用结构，请点「再试一次」：' + invalid);
  }
  return parsed;
}

async function testConfig(config) {
  if (!config || !config.apiKey || !config.baseUrl || !config.model) {
    throw new AiError('NO_CONFIG', '还没有填完整模型地址、模型名和 API Key');
  }
  const started = Date.now();
  const deadline = Date.now() + REQUEST_TIMEOUT;
  const raw = await fetchCompletion(config, {
    model: config.model,
    messages: [
      { role: 'system', content: '你是连接测试助手。只回复两个汉字：正常。' },
      { role: 'user', content: 'ping' },
    ],
    temperature: 0,
    max_tokens: 12,
  }, deadline);
  return { message: String(raw).trim().slice(0, 80), latencyMs: Date.now() - started };
}

module.exports = {
  AiError,
  DEFAULT_BASE,
  DEFAULT_MODEL,
  publicInfo,
  saveConfig,
  keyFor,
  completeJson,
  validate,
  testConfig,
  endpointFor,
};