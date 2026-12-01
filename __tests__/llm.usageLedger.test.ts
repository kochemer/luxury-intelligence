import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installUsageLedger, parseUsage, priceFor, resetUsageLedger, setLlmStep, usageRows } from '../lib/llm/usageLedger';

test('parseUsage reads chat usage including cached and reasoning tokens', () => {
  const u = parseUsage({
    prompt_tokens: 1100,
    completion_tokens: 126,
    prompt_tokens_details: { cached_tokens: 1047 },
    completion_tokens_details: { reasoning_tokens: 48 },
  });
  assert.deepEqual(u, { calls: 1, inputTokens: 1100, cachedInputTokens: 1047, outputTokens: 126, reasoningTokens: 48 });
});

test('parseUsage reads image/responses-style usage and ignores empty blocks', () => {
  assert.equal(parseUsage({ input_tokens: 50, output_tokens: 4000 })?.outputTokens, 4000);
  assert.equal(parseUsage(undefined), null);
  assert.equal(parseUsage({ prompt_tokens: 0, completion_tokens: 0 }), null);
});

test('priceFor matches dated snapshots but not other models', () => {
  assert.deepEqual(priceFor('gpt-6.1-sol'), [2, 10]);
  assert.deepEqual(priceFor('gpt-6.1-sol-2026-09-30'), [2, 10]);
  assert.deepEqual(priceFor('gpt-6-luna'), [0.1, 0.5]);
  assert.equal(priceFor('gpt-6.1-solar'), null);
  assert.equal(priceFor('gpt-image-2.5-sunburst'), null);
});

test('the fetch wrapper records OpenAI usage under the step that made the call', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: any) => {
    const url = String(input);
    const body = url.includes('api.openai.com')
      ? { model: 'gpt-6-luna', usage: { prompt_tokens: 1000, completion_tokens: 200 } }
      : { usage: { prompt_tokens: 999, completion_tokens: 999 } };
    return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  try {
    resetUsageLedger();
    installUsageLedger();
    setLlmStep('digest:selection');
    await (await globalThis.fetch('https://api.openai.com/v1/chat/completions', { method: 'POST', body: '{"model":"gpt-6-luna"}' })).json();
    setLlmStep('podcast');
    await (await globalThis.fetch('https://example.com/feed')).json(); // not OpenAI: ignored
    await new Promise(r => setTimeout(r, 10)); // the clone is parsed asynchronously
    const rows = usageRows();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].step, 'digest:selection');
    assert.equal(rows[0].model, 'gpt-6-luna');
    assert.equal(rows[0].inputTokens, 1000);
    assert.equal(rows[0].estUsd, 0.0002); // 1000 × $0.10/M + 200 × $0.50/M
  } finally {
    globalThis.fetch = realFetch;
    resetUsageLedger();
  }
});
