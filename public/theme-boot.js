// Runs before first paint (loaded synchronously in <head>): light is the default; a reader who picked dark keeps it
// (kept in localStorage), so the other theme never flashes.
try { const t = localStorage.getItem("te-theme"); document.documentElement.dataset.theme = t === "dark" ? "dark" : "light"; } catch { document.documentElement.dataset.theme = "light"; }
// data-until, written on <html> by scripts/prerender.mjs from src/lib/election-clock.ts, is the next time the election
// changes what may be said of the polls (the eve of a round at midnight, the Sunday at 20:00). From then on the served
// text that talks of them stays hidden, and the app draws the page as it should be. The stored shift is the ?at= preview
// of a developer's own machine (src/lib/election-state.ts).
try {
  const until = Date.parse(document.documentElement.dataset.until);
  const shift = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) ? Number(sessionStorage.getItem("te-election-at")) || 0 : 0;
  if (Date.now() + shift >= until) document.documentElement.classList.add("is-outdated");
} catch { /* no storage */ }
