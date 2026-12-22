import { defineConfig } from "vite";

// NEXT_PUBLIC_* is what Vercel's Supabase integration sets; VITE_* is what you'd set by hand.
// Both carry only public values (the Supabase URL and anon key).
export default defineConfig({
  envPrefix: ["VITE_", "NEXT_PUBLIC_"],
  // public/data holds ~100k generated files written by sync jobs, and .claude/worktrees holds whole copies of the
  // repo: don't watch them in dev (the watcher took a full core and the server stopped answering).
  server: { watch: { ignored: ["**/public/data/**", "**/.cache/**", "**/data/**", "**/.claude/**", "**/dist/**", "**/docs/**", "**/video/**"] } },
  // The one real entry. By default Vite scans every .html under the root, worktrees and design mock-ups included.
  optimizeDeps: { entries: ["index.html"] },
});
