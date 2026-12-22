// The election clock (src/lib/election-clock.ts) for the Node scripts: the same file as the site, read directly where
// Node understands TypeScript (24, the workflows), bundled first where it does not.
// ELECTION_AT=silence (or campaign, between, silence2, over, or a date and time) runs a script as if at that moment.
import { pathToFileURL } from "node:url";

const load = async () => {
  try { return await import("../../src/lib/election-clock.ts"); } catch (err) {
    if (!["ERR_UNKNOWN_FILE_EXTENSION", "ERR_NO_TYPESCRIPT"].includes(err.code) && !(err instanceof SyntaxError)) throw err;
    const { buildSync } = await import("esbuild");
    buildSync({ entryPoints: ["src/lib/election-clock.ts"], bundle: true, platform: "node", format: "esm", outfile: ".cache/election-clock.mjs", logLevel: "warning" });
    return import(pathToFileURL(".cache/election-clock.mjs").href);
  }
};
export const election = await load();
export const { CLOCK, DECREE, OTHER_CLOCK } = election;

const at = process.env.ELECTION_AT;
const asked = at ? election.momentOf(at) : null;
if (at && asked == null) throw new Error(`ELECTION_AT: "${at}" is neither a state nor a date`);
/** The moment the script runs at. */
export const NOW = asked ?? Date.now();
export const state = election.stateAt(NOW);
