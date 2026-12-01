/**
 * OpenAI usage ledger for the weekly pipeline.
 *
 * Wraps globalThis.fetch once and records the `usage` block of every JSON
 * response from api.openai.com, under the pipeline step that is running
 * (`setLlmStep`). No call site changes: the OpenAI SDK captures
 * globalThis.fetch when a client is constructed, so `installUsageLedger()`
 * must run before any `new OpenAI()` (import this module first).
 *
 * On process exit the totals go to data/weeks/<week>/llm-usage.json and a
 * summary is printed, on success and failure alike, so a run that dies
 * half-way still shows what it spent.
 *
 * Not captured: the podcast/Short voice (Realtime API over WebSocket) and
 * any streamed response. Prices are list prices for uncached input; OpenAI
 * bills cached input lower, so `estUsd` is an upper bound.
 */
import fs from 'fs';
import path from 'path';

export interface StepUsage {
  calls: number;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
}

/** USD per 1M tokens [input, output]. Prefix match on the response's model id. */
export const PRICES_PER_M: Record<string, [number, number]> = {
  'gpt-6.1-sol': [2, 10],
  'gpt-6-luna': [0.1, 0.5],
  'text-embedding-3-small': [0.02, 0],
};

export function priceFor(model: string): [number, number] | null {
  const key = Object.keys(PRICES_PER_M)
    .sort((a, b) => b.length - a.length)
    .find(k => model === k || model.startsWith(`${k}-`));
  return key ? PRICES_PER_M[key] : null;
}

const ledger = new Map<string, StepUsage>(); // key: `${step}\u0000${model}`
let currentStep = 'other';
let week: string | null = null;
let installed = false;

export function setLlmStep(step: string): void {
  currentStep = step;
}

export function setLlmWeek(w: string): void {
  week = w;
}

/** Pull token counts out of a chat, embeddings or images `usage` block. */
export function parseUsage(u: any): StepUsage | null {
  if (!u || typeof u !== 'object') return null;
  const input = u.prompt_tokens ?? u.input_tokens ?? 0;
  const output = u.completion_tokens ?? u.output_tokens ?? 0;
  if (!input && !output) return null;
  return {
    calls: 1,
    inputTokens: input,
    cachedInputTokens: u.prompt_tokens_details?.cached_tokens ?? u.input_tokens_details?.cached_tokens ?? 0,
    outputTokens: output,
    reasoningTokens: u.completion_tokens_details?.reasoning_tokens ?? u.output_tokens_details?.reasoning_tokens ?? 0,
  };
}

export function recordUsage(step: string, model: string, u: StepUsage): void {
  const key = `${step}\u0000${model}`;
  const cur = ledger.get(key) ?? { calls: 0, inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, reasoningTokens: 0 };
  cur.calls += u.calls;
  cur.inputTokens += u.inputTokens;
  cur.cachedInputTokens += u.cachedInputTokens;
  cur.outputTokens += u.outputTokens;
  cur.reasoningTokens += u.reasoningTokens;
  ledger.set(key, cur);
}

export function resetUsageLedger(): void {
  ledger.clear();
}

function modelFromBody(body: unknown): string | null {
  if (typeof body !== 'string') return null;
  try {
    const m = JSON.parse(body)?.model;
    return typeof m === 'string' ? m : null;
  } catch {
    return null;
  }
}

export function installUsageLedger(): void {
  if (installed || typeof globalThis.fetch !== 'function') return;
  installed = true;
  const original = globalThis.fetch;
  const wrapped: typeof fetch = async (input: any, init?: any) => {
    const res = await original(input, init);
    try {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input?.url ?? '';
      if (url.includes('api.openai.com') && (res.headers.get('content-type') ?? '').includes('application/json')) {
        const step = currentStep; // the step that made the call, not the one running when the body arrives
        const reqModel = modelFromBody(init?.body);
        res.clone().json().then(
          (j: any) => {
            const u = parseUsage(j?.usage);
            if (u) recordUsage(step, j?.model ?? reqModel ?? 'unknown', u);
          },
          () => {},
        );
      }
    } catch {
      // never let accounting break a request
    }
    return res;
  };
  globalThis.fetch = wrapped;
  process.on('exit', () => {
    try {
      writeUsageReportSync();
    } catch (err) {
      console.warn(`[LLM usage] could not write report: ${(err as Error).message}`);
    }
  });
}

export interface UsageRow extends StepUsage {
  step: string;
  model: string;
  estUsd: number | null;
}

export function usageRows(): UsageRow[] {
  return [...ledger.entries()].map(([key, u]) => {
    const [step, model] = key.split('\u0000');
    const p = priceFor(model);
    const estUsd = p ? Math.round(((u.inputTokens * p[0] + u.outputTokens * p[1]) / 1e6) * 10000) / 10000 : null;
    return { step, model, ...u, estUsd };
  });
}

export function writeUsageReportSync(): void {
  const rows = usageRows();
  if (!rows.length) return;
  const priced = rows.filter(r => r.estUsd !== null).reduce((s, r) => s + (r.estUsd ?? 0), 0);
  const unpriced = [...new Set(rows.filter(r => r.estUsd === null).map(r => r.model))];
  console.log(`\n[LLM usage] ${week ?? 'unknown week'} (list price, uncached; cached input bills lower):`);
  for (const r of rows) {
    const cost = r.estUsd === null ? 'unpriced' : `$${r.estUsd.toFixed(4)}`;
    console.log(
      `  ${r.step.padEnd(22)} ${r.model.padEnd(28)} calls ${String(r.calls).padStart(4)}  in ${r.inputTokens} (cached ${r.cachedInputTokens})  out ${r.outputTokens} (reasoning ${r.reasoningTokens})  ${cost}`,
    );
  }
  console.log(`  total priced: $${priced.toFixed(4)}${unpriced.length ? `; unpriced models: ${unpriced.join(', ')}` : ''}; not captured: Realtime voice`);
  if (!week) return;
  const file = path.join(process.cwd(), 'data', 'weeks', week, 'llm-usage.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // Re-runs of the same week append, so a failed run's spend stays visible.
  let runs: unknown[] = [];
  try {
    const prev = JSON.parse(fs.readFileSync(file, 'utf-8'));
    if (Array.isArray(prev?.runs)) runs = prev.runs;
  } catch {
    // first run of the week
  }
  runs.push({ at: new Date().toISOString(), runId: process.env.GITHUB_RUN_ID ?? null, estUsdPriced: Math.round(priced * 10000) / 10000, rows });
  fs.writeFileSync(file, JSON.stringify({ note: 'estUsd = list price, uncached input; Realtime voice not captured', runs }, null, 2));
}
