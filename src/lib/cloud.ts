// Optional backend (Supabase): accounts, saved scenarios, live visitors.
// Configured with VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (the anon key is public by design;
// access is restricted by row-level security, see supabase/schema.sql). Without them the site
// works offline: scenarios are saved in the browser and the live map shows only this visit.
// The client library is large and nothing on a first screen needs it: it is loaded on demand (getCloud), right
// away only when a sign-in is under way or remembered, otherwise once the page has settled. `cloud` is the loaded
// client (a live binding: null until then); code reached only after a sign-in can use it directly.
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { rememberAsked, verdict } from "./account-gate";

const env = import.meta.env;
const url = (env.VITE_SUPABASE_URL ?? env.NEXT_PUBLIC_SUPABASE_URL) as string | undefined;
const key = (env.VITE_SUPABASE_ANON_KEY ?? env.VITE_SUPABASE_PUBLISHABLE_KEY ?? env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) as string | undefined;
const configured = !!(url && key);
export let cloud: SupabaseClient | null = null;
let loading: Promise<SupabaseClient | null> | null = null;
export function getCloud(): Promise<SupabaseClient | null> {
  if (!configured) return Promise.resolve(null);
  return (loading ??= import("@supabase/supabase-js")
    .then((m) => (cloud = m.createClient(url!, key!)))
    .catch(() => { loading = null; return null; }));
}
export const cloudEnabled = () => configured;
/** Where the library keeps the session. */
const SESSION_KEY = /^sb-.+-auth-token$/;
/** A sign-in link being opened, or a session kept from a previous visit: the account is needed at once. */
const authPending = () => {
  if (/access_token=|[?&]code=|error_description=/.test(location.href)) return true;
  try { return Object.keys(localStorage).some((k) => SESSION_KEY.test(k)); } catch { return false; }
};
/** Runs fn once the page has settled (or at once when an account is involved). */
const whenSettled = (fn: () => void) => {
  if (authPending()) return fn();
  const idle = (window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
  setTimeout(() => (idle ? idle(fn, { timeout: 3000 }) : fn()), 1500);
};

// ---------- where the visitor is from (asked, never inferred from the IP) ----------
/** Where the reader lives: the department (shared anonymously with live presence) and, once chosen, their town. */
export interface Home { dep: string; depName: string; commune?: string; code?: string }
const HOME_KEY = "pv-home";
export function getHome(): Home | null {
  try {
    // re-validate what comes back from storage: these values end up in links and regexes
    const h = JSON.parse(localStorage.getItem(HOME_KEY) ?? "null") as Home | null;
    if (!h || typeof h.dep !== "string" || !/^(\d{2,3}|2[AB])$/.test(h.dep)) return null;
    return {
      dep: h.dep, depName: String(h.depName ?? h.dep).slice(0, 80),
      ...(typeof h.commune === "string" ? { commune: h.commune.slice(0, 80) } : {}),
      ...(typeof h.code === "string" && /^(\d{5}|2[AB]\d{3})$/.test(h.code) ? { code: h.code } : {}),
    };
  } catch {
    return null;
  }
}
export function setHome(h: Home | null) {
  try {
    h ? localStorage.setItem(HOME_KEY, JSON.stringify(h)) : localStorage.removeItem(HOME_KEY);
  } catch {
    /* private mode */
  }
  presence?.track(presencePayload());
  void logVisit(); // the department may have just been set
  for (const fn of homeListeners) fn(h);
}
const homeListeners = new Set<(h: Home | null) => void>();
export const onHome = (fn: (h: Home | null) => void) => (homeListeners.add(fn), () => homeListeners.delete(fn));

// ---------- live visitors (Realtime Presence: anonymous; a department, and the town only if the reader set it) ----------
type Counts = Map<string, number>;
/** towns readers marked as theirs, among those online now: code → { name, n } */
export type TownCounts = Map<string, { name: string; dep: string; n: number }>;
let presence: ReturnType<SupabaseClient["channel"]> | null = null;
const presenceListeners = new Set<(c: Counts, total: number, towns: TownCounts) => void>();
let lastTowns: TownCounts = new Map();
/** What a visitor shares while online: their department and, if they chose it, their town's INSEE code (never a name). */
const presencePayload = () => { const h = getHome(); return { dep: h?.dep ?? null, code: h?.code ?? null }; };
// A town's name is never taken from another visitor (anyone can join the channel and send any text): it is looked
// up from its INSEE code at geo.api.gouv.fr, once per code, and a town shows only once its name is known. At most
// 40 lookups a visit, so a flood of made-up codes can't turn this browser into a request loop.
const townNames = new Map<string, string | null>();
let townLookups = 0;
function townName(code: string, then: () => void): string | null {
  const own = getHome();
  if (own?.code === code && own.commune) return own.commune;
  if (townNames.has(code)) return townNames.get(code)!;
  if (townLookups >= 40) return null;
  townLookups++;
  townNames.set(code, null);
  fetch(`https://geo.api.gouv.fr/communes/${encodeURIComponent(code)}?fields=nom&format=json`)
    .then((r) => (r.ok ? r.json() : null))
    .then((j: { nom?: unknown } | null) => { if (typeof j?.nom === "string" && j.nom.length <= 60) { townNames.set(code, j.nom); then(); } })
    .catch(() => {});
  return null;
}

export function joinPresence() {
  if (!configured) return;
  whenSettled(() => void startPresence());
}
async function startPresence() {
  const c = await getCloud();
  if (!c || presence) return;
  void logVisit();
  const id = crypto.randomUUID();
  presence = c.channel("visitors", { config: { presence: { key: id } } });
  const sync = () => {
    const state = presence!.presenceState<{ dep: string | null; code?: string | null }>();
    const counts: Counts = new Map();
    const towns: TownCounts = new Map();
    let total = 0;
    for (const metas of Object.values(state)) {
      total++;
      const m = metas[0];
      if (m?.dep && /^(\d{2,3}|2[AB])$/.test(m.dep)) counts.set(m.dep, (counts.get(m.dep) ?? 0) + 1);
      // other visitors' payloads are untrusted: a town is kept only with a valid code, under the name we look up ourselves
      const name = m?.code && /^(\d{5}|2[AB]\d{3})$/.test(m.code) ? townName(m.code, sync) : null;
      if (m?.code && name) {
        const t = towns.get(m.code) ?? { name, dep: m.dep ?? "", n: 0 };
        t.n++;
        towns.set(m.code, t);
      }
    }
    lastTowns = towns;
    for (const fn of presenceListeners) fn(counts, total, towns);
  };
  presence
    .on("presence", { event: "sync" }, sync)
    .subscribe((status) => {
      if (status === "SUBSCRIBED") presence!.track(presencePayload());
    });
}
// ---------- readers this week (supabase/migrations/2026-11-14-weekly-readers.sql) ----------
const VISITOR_KEY = "pv-visitor", VISIT_DAY_KEY = "pv-visit-day";
/** Logs this browser's visit once a day: a random id, and the department if the reader chose one. */
async function logVisit() {
  const cloud = await getCloud();
  if (!cloud) return;
  try {
    const day = new Date().toISOString().slice(0, 10), dep = getHome()?.dep ?? null;
    const stamp = `${day}|${dep ?? ""}`;
    if (localStorage.getItem(VISIT_DAY_KEY) === stamp) return;
    let id = localStorage.getItem(VISITOR_KEY);
    if (!id || !/^[0-9a-f-]{36}$/.test(id)) localStorage.setItem(VISITOR_KEY, (id = crypto.randomUUID()));
    const { error } = await cloud.rpc("log_visit", { v: id, d: dep });
    if (!error) localStorage.setItem(VISIT_DAY_KEY, stamp);
  } catch {
    /* private mode, or the migration isn't applied yet */
  }
}
/** Distinct readers over the last 7 days, in total and per department; null without the backend or the migration. */
export async function weeklyReaders(): Promise<{ readers: number; deps: Map<string, number> } | null> {
  const cloud = await getCloud();
  if (!cloud) return null;
  const { data, error } = await cloud.rpc("weekly_readers");
  if (error || !data || typeof data.readers !== "number") return null;
  const deps = new Map<string, number>();
  for (const [d, n] of Object.entries((data.deps ?? {}) as Record<string, unknown>)) if (/^(\d{2,3}|2[AB])$/.test(d) && typeof n === "number") deps.set(d, n);
  return { readers: data.readers, deps };
}

export function onPresence(fn: (c: Counts, total: number, towns: TownCounts) => void) {
  presenceListeners.add(fn);
  if (!configured) {
    // offline: only this visit
    const h = getHome();
    fn(new Map(h ? [[h.dep, 1]] : []), 1, h?.code ? new Map([[h.code, { name: h.commune ?? h.code, dep: h.dep, n: 1 }]]) : new Map());
  }
  void lastTowns;
  return () => presenceListeners.delete(fn);
}

// ---------- accounts ----------
/** The signed-in reader, or null: also null while the account is held, that is signed in but not known to be this
 *  browser's (account-gate.ts), so that no caller can save to it or read from it. */
export async function currentUser(): Promise<User | null> {
  const cloud = await getCloud();
  if (!cloud) return null;
  const u = (await cloud.auth.getUser()).data.user;
  return u && verdict(u) === "own" ? u : null;
}
/** For readers who already have an account: a new one is made on the account page only, where its terms are accepted.
 *  The link comes back to the account page, so the address never carries the reader's scenario. */
export async function sendLoginLink(email: string) {
  const cloud = await getCloud();
  if (!cloud) throw new Error("offline");
  const { error } = await cloud.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: `${location.origin}/compte` } });
  if (error) throw error;
  rememberAsked(email);
}
/** Ends the session: everywhere, or in this browser only ("local"). Leaving an account for good is leaveAccount (profile.ts). */
export async function signOut(scope: "global" | "local" = "global") {
  await (await getCloud())?.auth.signOut({ scope }).catch(() => {});
  // when the library could not renew an expired session first (offline), it keeps it: on a shared computer it has to go
  try { for (const k of Object.keys(localStorage)) if (SESSION_KEY.test(k)) localStorage.removeItem(k); } catch { /* storage blocked: nothing was kept */ }
}
/** The account signed in, whoever it belongs to: only profile.ts decides whether to use it. */
export const onAuth = (fn: (u: User | null) => void) => {
  if (configured) whenSettled(() => void getCloud().then((c) => c?.auth.onAuthStateChange((_e, s) => fn(s?.user ?? null))));
};

// ---------- scenarios: cloud when signed in, browser storage otherwise ----------
export interface SavedScenario<T = unknown> { id: string; name: string; data: T; updated_at: string; cloud: boolean }
export const LOCAL_KEY = "pv-scenarios";
const readLocal = (): SavedScenario[] => {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "[]");
  } catch {
    return [];
  }
};
const writeLocal = (list: SavedScenario[]) => {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
};

/** Scenarios saved in this browser only: no account has a copy. */
export const localScenarioCount = () => { const l = readLocal(); return Array.isArray(l) ? l.length : 0; };
export async function listScenarios<T>(): Promise<SavedScenario<T>[]> {
  const local = readLocal() as SavedScenario<T>[];
  const user = await currentUser();
  if (!cloud || !user) return local;
  const { data } = await cloud.from("scenarios").select("id,name,data,updated_at").eq("user_id", user.id).order("updated_at", { ascending: false });
  return [...(data ?? []).map((r) => ({ ...(r as Omit<SavedScenario<T>, "cloud">), cloud: true })), ...local];
}
export async function saveScenario<T>(name: string, data: T): Promise<SavedScenario<T>> {
  const user = await currentUser();
  const now = new Date().toISOString();
  if (cloud && user) {
    const { data: row, error } = await cloud.from("scenarios").insert({ user_id: user.id, name, data }).select("id,name,data,updated_at").single();
    if (error) throw error;
    return { ...(row as Omit<SavedScenario<T>, "cloud">), cloud: true };
  }
  const item: SavedScenario<T> = { id: crypto.randomUUID(), name, data, updated_at: now, cloud: false };
  writeLocal([item, ...readLocal()]);
  return item;
}
export async function deleteScenario(s: SavedScenario) {
  if (s.cloud && cloud) await cloud.from("scenarios").delete().eq("id", s.id);
  else writeLocal(readLocal().filter((x) => x.id !== s.id));
}
