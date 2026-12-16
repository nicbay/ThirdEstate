// Polite HTTP helpers with an on-disk cache (used by sync-communes.mjs).
//   - one User-Agent for every request
//   - retries on 429 / 5xx with back-off (honours Retry-After)
//   - cached(name, url) downloads once into the cache directory and reuses the file for `maxAgeH` hours
//   - downloadBytes(url) fetches a whole body with retries that also cover a body that dies mid-read
//   - throttle(ms) returns a function that spaces successive calls by at least `ms`

import { mkdir, readFile, stat, writeFile } from "node:fs/promises";

export const UA = "ThirdEstate/0.1 (github.com/nicbay/ThirdEstate)";
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function fetchRetry(url, opts = {}, tries = 8) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { ...opts, headers: { "User-Agent": UA, ...(opts.headers ?? {}) } });
      if (res.status === 429 || res.status >= 500) {
        const wait = Number(res.headers.get("retry-after")) || (res.status === 429 ? 30 * i : 0);
        if (wait) await sleep(Math.min(wait, 180) * 1000);
        throw new Error(`HTTP ${res.status} ${url}`);
      }
      if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status} ${url}`), { fatal: true });
      return res;
    } catch (e) {
      if (e.fatal || i >= tries) throw e;
      await sleep(4000 * i);
    }
  }
}

// Download a whole body as bytes, retrying the fetch AND the body read together: big open-data
// files (Assemblée nationale zips) sometimes die mid-stream with undici's "TypeError: terminated /
// SocketError: other side closed", which fetchRetry() cannot catch because it returns before the
// body is read. Retries network errors, timeouts, 429 and 5xx with exponential back-off; any other
// HTTP status fails at once. When every attempt failed for one of those transient reasons the error
// carries `sourceDown: true`, so a caller can skip the run cleanly (see sourceDownExit) while real
// errors still crash.
//   const { bytes, lastModified } = await downloadBytes(url);
export async function downloadBytes(url, { tries = 5, timeoutMs = 300e3, baseDelayMs = 5000 } = {}) {
  let last;
  for (let i = 1; i <= tries; i++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) {
        const transient = res.status === 429 || res.status >= 500;
        await res.body?.cancel().catch(() => {});
        throw Object.assign(new Error(`HTTP ${res.status} ${res.statusText} for ${url}`), { transient });
      }
      const bytes = new Uint8Array(await res.arrayBuffer());
      return { bytes, lastModified: res.headers.get("last-modified") };
    } catch (e) {
      // fetch() network failures and mid-body stream deaths are TypeErrors in undici; timeouts are TimeoutError.
      const transient = e.transient ?? (e.name === "TypeError" || e.name === "TimeoutError" || e.name === "AbortError");
      if (!transient) throw e;
      last = e;
      const why = e.cause?.message ? `${e.message} (${e.cause.message})` : e.message;
      console.warn(`  attempt ${i}/${tries} failed: ${why}`);
      if (i < tries) await sleep(baseDelayMs * 2 ** (i - 1));
    }
  }
  throw Object.assign(new Error(`${url} still unreachable after ${tries} attempts: ${last?.message}`, { cause: last }), { sourceDown: true });
}

// For sync scripts run by CI: if `e` is a downloadBytes() "source is down" error, print a GitHub
// Actions warning and exit 0 (nothing has been written yet, so nothing partial gets committed).
// Any other error is re-thrown so real bugs still fail the job.
export function sourceDownExit(e, what) {
  if (!e?.sourceDown) throw e;
  console.log(`::warning::${what} skipped: source unavailable (${e.message}). Keeping the previous data.`);
  process.exit(0);
}

export function makeCache(dirUrl, { refresh = false } = {}) {
  let made = false;
  const ensure = async () => {
    if (!made) await mkdir(dirUrl, { recursive: true });
    made = true;
  };
  const file = (name) => new URL(name, dirUrl);
  async function fresh(name, maxAgeH) {
    if (refresh) return false;
    try {
      const s = await stat(file(name));
      return maxAgeH == null || Date.now() - s.mtimeMs < maxAgeH * 3600e3;
    } catch {
      return false;
    }
  }
  // Download `url` to the cache (unless a fresh copy exists) and return its file URL.
  async function cached(name, url, { maxAgeH = 24 * 7, opts } = {}) {
    await ensure();
    if (await fresh(name, maxAgeH)) return file(name);
    console.log(`  ↓ ${url}`);
    const res = await fetchRetry(url, opts);
    await writeFile(file(name), Buffer.from(await res.arrayBuffer()));
    return file(name);
  }
  const cachedBuf = async (name, url, o) => readFile(await cached(name, url, o));
  const cachedText = async (name, url, o) => (await cachedBuf(name, url, o)).toString("utf8");
  const cachedJson = async (name, url, o) => JSON.parse(await cachedText(name, url, o));
  // JSON value memoised in the cache (for API calls made in many small requests)
  async function memo(name, fn, { maxAgeH = 24 * 30 } = {}) {
    await ensure();
    if (await fresh(name, maxAgeH)) return JSON.parse(await readFile(file(name), "utf8"));
    const v = await fn();
    await writeFile(file(name), JSON.stringify(v));
    return v;
  }
  return { cached, cachedBuf, cachedText, cachedJson, memo, file, fresh };
}

export function throttle(ms) {
  let next = 0;
  return async () => {
    const now = Date.now();
    const wait = Math.max(0, next - now);
    next = Math.max(now, next) + ms;
    if (wait) await sleep(wait);
  };
}
