// For the workflows that publish polls, odds or a comment on them: may they, right now? Prints two lines for
// $GITHUB_OUTPUT. No poll goes out on the eve and day of a round (law of 19 July 1977, art. 11), and the forecast and
// the daily brief stop with the first round, which they simulate. The dates: src/lib/election-clock.ts.
//
//   node scripts/election-guard.mjs >> "$GITHUB_OUTPUT"
import { CLOCK, NOW, state } from "./lib/election.mjs";

console.log(`silent=${state.phase === "silence"}`);
console.log(`campaign=${state.phase === "campaign"}`);
console.error(`${new Date(NOW).toISOString()}: ${state.phase}, round ${state.round} (first round ${CLOCK.firstRound}, second ${CLOCK.secondRound})`);
