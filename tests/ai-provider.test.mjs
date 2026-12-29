import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AI_PROVIDERS,
  askAssistant,
  buildEndpointUrl,
  canUseAi,
  explainAiError,
  extractJsonObject,
  isLocalEndpoint,
} from '../src/assistant/provider.mjs';
import { defaultJob } from '../src/engine/defaults.mjs';

test('AI_PROVIDERS exposes open multi-provider endpoints including OpenRouter, OpenAI, Gemini, Groq, DeepSeek, Claude, Ollama, and Custom', () => {
  const ids = AI_PROVIDERS.map(p => p.id);
  for (const want of ['openai', 'openrouter', 'gemini', 'groq', 'deepseek', 'anthropic', 'local', 'custom']) {
    assert.ok(ids.includes(want), `Missing provider ${want}`);
  }
});

test('isLocalEndpoint accepts loopback/LAN HTTP and rejects public hosts', () => {
  assert.equal(isLocalEndpoint('http://127.0.0.1:11434/v1'), true);
  assert.equal(isLocalEndpoint('http://localhost:1234/v1'), true);
  assert.equal(isLocalEndpoint('http://192.168.1.50:11434/v1'), true);
  assert.equal(isLocalEndpoint('http://api.openai.com/v1'), false);
  assert.equal(canUseAi({ provider: 'local', baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:7b', protocol: 'openai' }, ''), true);
  assert.equal(canUseAi({ provider: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', protocol: 'openai' }, ''), false);
  assert.equal(canUseAi({ provider: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', protocol: 'openai' }, 'sk-test'), true);
});

test('buildEndpointUrl resolves OpenAI and Anthropic paths cleanly', () => {
  assert.equal(buildEndpointUrl({ protocol: 'openai', baseUrl: 'https://openrouter.ai/api/v1/' }), 'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(buildEndpointUrl({ protocol: 'openai', baseUrl: 'https://example.com/v1/chat/completions' }), 'https://example.com/v1/chat/completions');
  assert.equal(buildEndpointUrl({ protocol: 'anthropic', baseUrl: 'https://api.anthropic.com' }), 'https://api.anthropic.com/v1/messages');
  assert.equal(buildEndpointUrl({ protocol: 'anthropic', baseUrl: 'https://proxy.example.com/v1' }), 'https://proxy.example.com/v1/messages');
});

test('askAssistant handles OpenAI-compatible response (including fenced JSON) and custom headers', async () => {
  let seen;
  const res = await askAssistant({
    config: { provider: 'openrouter', protocol: 'openai', baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini' },
    apiKey: 'sk-or-test',
    request: 'Cut right end at 45 deg',
    earlier: [],
    job: defaultJob(),
    checks: [],
    units: 'mm',
    transport: async (url, headers, body) => {
      seen = { url, headers, body };
      return {
        status: 200,
        text: JSON.stringify({
          choices: [{
            message: {
              content: '```json\n{"reply":"Set right miter to 45 deg.","ops":[{"op":"end","target":"right","type":"","numbers":[{"name":"angle","value":45}],"words":[{"name":"type","value":"miter"}]}]}\n```',
            },
          }],
        }),
      };
    },
  });
  assert.equal(seen.url, 'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(seen.headers.Authorization, 'Bearer sk-or-test');
  assert.equal(seen.body.model, 'openai/gpt-4o-mini');
  assert.equal(res.reply, 'Set right miter to 45 deg.');
  assert.deepEqual(res.ops, [{ op: 'end', target: 'right', type: '', set: { angle: 45, type: 'miter' } }]);
});

test('askAssistant handles Anthropic-compatible custom endpoint without SDK lock-in', async () => {
  let seen;
  const res = await askAssistant({
    config: { provider: 'custom', protocol: 'anthropic', baseUrl: 'https://gw.example.com', model: 'my-claude-proxy' },
    apiKey: 'sk-ant-proxy',
    request: 'Make length 600',
    earlier: [],
    job: defaultJob(),
    checks: [],
    units: 'mm',
    transport: async (url, headers, body) => {
      seen = { url, headers, body };
      return {
        status: 200,
        text: JSON.stringify({
          content: [{ type: 'text', text: '{"reply":"Length set to 600 mm.","ops":[{"op":"tube","target":"","type":"","numbers":[{"name":"length","value":600}],"words":[]}]}' }],
        }),
      };
    },
  });
  assert.equal(seen.url, 'https://gw.example.com/v1/messages');
  assert.equal(seen.headers['x-api-key'], 'sk-ant-proxy');
  assert.equal(res.ops[0].set.length, 600);
});

test('extractJsonObject and explainAiError handle edge cases cleanly', () => {
  assert.deepEqual(extractJsonObject('Sure! {"reply":"ok","ops":[]}'), { reply: 'ok', ops: [] });
  assert.match(explainAiError({ status: 401 }), /401/);
  assert.match(explainAiError({ status: 404 }), /404/);
  assert.match(explainAiError({ status: 429 }), /429/);
});
