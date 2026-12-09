// Shared Claude client for every sync job, with a hard monthly spending cap.
//
// - Models: Claude Haiku 5.5 by default (the feed and other bulk jobs); Claude Opus 5.5 (STRONG_MODEL) for the
//   daily edition's research and writing, where quality matters more than cost (owner's choice, 2026-12-09).
// - Cap: CAP_USD per calendar month across ALL jobs (owner raised it from $15 to $75 on 2026-12-09 for the
//   Opus daily edition). CLAUDE_RUN_CAP_USD, when set, also caps what one process (one job run) may spend. Spend is recorded in data/usage/claude-<YYYY-MM>.json,
//   which the GitHub jobs commit, so the cap holds across runs.
// - A call is refused BEFORE it is sent if its worst-case cost would cross the cap.
// - The API key comes from the ANTHROPIC_API_KEY environment variable (a GitHub secret);
//   it is never written to the repository.
//
// This is a backstop. The real hard limit should also be set in the Claude Console
// (a dedicated workspace with a monthly spend limit).
//
// Usage:
//   import { ask, remainingBudget } from "./lib/claude.mjs";
//   const res = await ask({ system, messages, max_tokens: 1024, output_config: { effort: "low" } }, "feed");
//   const res = await ask({ system, messages, max_tokens: 16000 }, "daily", { model: STRONG_MODEL });

import Anthropic from "@anthropic-ai/sdk";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export const MODEL = "claude-haiku-5-5";
export const STRONG_MODEL = "claude-opus-5-5";
export const CAP_USD = 75;
// optional ceiling for one run of a job (the daily brief sets $5 in its workflow)
const RUN_CAP_USD = Number(process.env.CLAUDE_RUN_CAP_USD) || Infinity;
let runSpent = 0;
// List prices per million tokens. Haiku 5.5: prompts up to 100K tokens (we never send more).
const PRICES = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01 },
  "claude-opus-5-5": { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 },
};
// a model we have no price for (a server-side fallback) is counted at Opus prices, the dearest we use
const priceOf = (model) => PRICES[model] ?? PRICES[STRONG_MODEL];
// Server-side web search: $10 per 1,000 searches, on top of tokens (search results are billed as input tokens).
const WEB_SEARCH_USD = 0.01;
// worst-case input tokens one search can add to the context (results are fed back to the model)
const SEARCH_RESULT_TOKENS = 25000;

// From the working directory (every job runs from the repository root), not from this file: the daily brief is
// bundled into .cache/, where a path relative to import.meta.url pointed outside the repository and its spend
// was never recorded.
const USAGE_DIR = new URL("data/usage/", pathToFileURL(process.cwd() + "/"));
const month = () => new Date().toISOString().slice(0, 7);
const ledgerUrl = () => new URL(`claude-${month()}.json`, USAGE_DIR);

async function readLedger() {
  try {
    return JSON.parse(await readFile(ledgerUrl(), "utf8"));
  } catch {
    return { month: month(), capUsd: CAP_USD, spentUsd: 0, calls: 0, byJob: {} };
  }
}
async function writeLedger(l) {
  await mkdir(USAGE_DIR, { recursive: true });
  await writeFile(ledgerUrl(), JSON.stringify(l, null, 2) + "\n");
}

export class BudgetExceededError extends Error {}

export async function remainingBudget() {
  const l = await readLedger();
  return Math.max(0, CAP_USD - l.spentUsd);
}

const costOf = (u, PRICE) =>
  ((u.input_tokens ?? 0) * PRICE.input +
    (u.cache_creation_input_tokens ?? 0) * PRICE.cacheWrite +
    (u.cache_read_input_tokens ?? 0) * PRICE.cacheRead +
    (u.output_tokens ?? 0) * PRICE.output) /
    1e6 +
  (u.server_tool_use?.web_search_requests ?? 0) * WEB_SEARCH_USD;

let client;
/**
 * One Messages API call, refused if it could push the month over the cap.
 * `params` is a normal messages.create body without `model`. `job` labels the spend in the ledger.
 * `opts.model`: MODEL (Haiku 5.5, the default) or STRONG_MODEL (Opus 5.5).
 */
export async function ask(params, job, opts = {}) {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not set");
  const model = opts.model ?? MODEL;
  const strong = model === STRONG_MODEL;
  const PRICE = priceOf(model);
  // Both models think by default (adaptive, effort "medium") and thinking counts against max_tokens: with a
  // few hundred tokens a model could think them all away and return no text at all ("Unexpected end of JSON input").
  // Haiku's jobs are short rewrites: low effort. Opus writes the daily edition: high effort, and far more room.
  params = { ...params, max_tokens: Math.max(params.max_tokens ?? 1024, strong ? 16000 : 4000), output_config: { effort: strong ? "high" : "low", ...params.output_config } };
  client ??= new Anthropic();
  const ledger = await readLedger();
  // worst case: count input generously (~3 chars per token) and assume max_tokens are all used
  const approxInput = JSON.stringify([params.system ?? "", params.messages, params.tools ?? []]).length / 3;
  const searches = (params.tools ?? []).filter((t) => t.type?.startsWith("web_search")).reduce((n, t) => n + (t.max_uses ?? 5), 0);
  // web fetch has no per-use fee: the page it reads is billed as input tokens
  const fetched = (params.tools ?? []).filter((t) => t.type?.startsWith("web_fetch")).reduce((n, t) => n + (t.max_uses ?? 5) * (t.max_content_tokens ?? 25000), 0);
  const worst =
    ((approxInput + searches * SEARCH_RESULT_TOKENS + fetched) * PRICE.input + (params.max_tokens ?? 1024) * PRICE.output) / 1e6 + searches * WEB_SEARCH_USD;
  if (ledger.spentUsd + worst > CAP_USD) {
    throw new BudgetExceededError(`Monthly Claude budget reached: $${ledger.spentUsd.toFixed(2)} of $${CAP_USD} spent in ${ledger.month}`);
  }
  if (runSpent + worst > RUN_CAP_USD) {
    throw new BudgetExceededError(`This run's Claude budget reached: $${runSpent.toFixed(2)} spent, the next call could cost up to $${worst.toFixed(2)}, cap $${RUN_CAP_USD}`);
  }
  // Opus: if its safety classifiers decline (a news story about violence, say), the API re-runs the request on a
  // fallback model inside the same call instead of returning nothing (server-side fallback, beta).
  const res = strong
    // streamed: the SDK refuses a non-streamed request whose max_tokens could take over 10 minutes (web research)
    ? await client.beta.messages.stream({ ...params, model, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" }).finalMessage()
    : await client.messages.create({ ...params, model });
  const cost = costOf(res.usage, priceOf(res.model ?? model));
  runSpent += cost;
  ledger.capUsd = CAP_USD;
  ledger.spentUsd = Math.round((ledger.spentUsd + cost) * 1e6) / 1e6;
  ledger.calls += 1;
  ledger.byJob[job] = Math.round(((ledger.byJob[job] ?? 0) + cost) * 1e6) / 1e6;
  ledger.updatedAt = new Date().toISOString();
  await writeLedger(ledger);
  return res;
}
