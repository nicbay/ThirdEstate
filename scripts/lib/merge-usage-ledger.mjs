// Three-way merge of a Claude usage ledger (data/usage/claude-<YYYY-MM>.json, written by scripts/lib/claude.mjs)
// when two jobs both added spend to it: the result is the remote version plus what this run added on top of the
// common base, so neither job's spend is lost. Used by scripts/lib/push-main.sh when a rebase stops on a ledger.
//
//   node scripts/lib/merge-usage-ledger.mjs <base> <remote> <mine> <out>     (a missing/empty base counts as zero)
import { readFile, writeFile } from "node:fs/promises";

const [basePath, remotePath, minePath, outPath] = process.argv.slice(2);
if (!outPath) { console.error("usage: merge-usage-ledger.mjs <base> <remote> <mine> <out>"); process.exit(2); }
const load = async (p) => { try { return JSON.parse(await readFile(p, "utf8")); } catch { return null; } };
const [base0, remote, mine] = await Promise.all([load(basePath), load(remotePath), load(minePath)]);
if (!remote || !mine) { console.error("merge-usage-ledger: cannot read the remote or local ledger"); process.exit(1); }
const base = base0 ?? { spentUsd: 0, calls: 0, byJob: {} };
const r6 = (x) => Math.round(x * 1e6) / 1e6;
const added = (k) => (mine[k] ?? 0) - (base[k] ?? 0);

const byJob = { ...(remote.byJob ?? {}) };
for (const [job, v] of Object.entries(mine.byJob ?? {})) {
  const d = v - (base.byJob?.[job] ?? 0);
  if (d) byJob[job] = r6((byJob[job] ?? 0) + d);
}
const merged = {
  ...remote,
  capUsd: mine.capUsd ?? remote.capUsd,
  spentUsd: r6((remote.spentUsd ?? 0) + added("spentUsd")),
  calls: (remote.calls ?? 0) + added("calls"),
  byJob,
  updatedAt: [remote.updatedAt, mine.updatedAt].filter(Boolean).sort().at(-1),
};
await writeFile(outPath, JSON.stringify(merged, null, 2) + "\n");
console.log(`merged ledger: $${merged.spentUsd} over ${merged.calls} calls`);
