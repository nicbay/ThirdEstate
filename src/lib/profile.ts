// The reader's profile: what the site remembers about them, in this browser and — once they sign in — in their
// account (Supabase table `profiles`, supabase/migrations/2026-11-27-profiles.sql), so it follows them across devices.
//
//   home       their town (cloud.ts getHome/setHome, key pv-home)
//   household  their figures in the budget simulator (views/household.ts, key te-household)
//   candidate  the candidate they follow            } political opinions: saved to the account only with the
//   quiz       their quiz result (top match, code)   } separate consent below; otherwise they stay in this browser
//
// Browser storage stays the source while signed out. On sign-in the two are merged field by field: a field edited
// in this browser since the account was last saved wins; otherwise the account fills the browser.
//
// Two rules keep these data out of someone else's account (account-gate.ts):
//   - an account this browser did not ask for is held: nothing is read or saved until the reader says yes (acceptHeld);
//   - leaving an account erases the data here, unless the reader ticks "keep" (leaveAccount).
// And one keeps the account's data from being lost: nothing is saved until the account has been read (save), because
// what this browser lacks would be saved as empty. If reading fails, the next edit tries again.
import type { User } from "@supabase/supabase-js";
import { askedHere, claim, dropStaleAsk, release, rememberAsked, verdict } from "./account-gate";
import { cloud, currentUser, getCloud, getHome, LOCAL_KEY, localScenarioCount, onAuth, onHome, setHome, signOut, type Home } from "./cloud";

export interface MyCandidate { slug: string; name: string; at: string }
export interface QuizResult { code: string; top: { slug: string; name: string; score: number } | null; n: number; at: string }
type Field = "home" | "household" | "candidate" | "quiz";

const CAND_KEY = "te-my-candidate", QUIZ_KEY = "te-quiz-result", HH_KEY = "te-household", EDIT_KEY = "te-profile-edits";
const SIGNUP_CONSENT = "te-signup-political";

const read = <T>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) ?? "null") as T | null; } catch { return null; } };
const write = (k: string, v: unknown) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };
const slugOk = (s: unknown): s is string => typeof s === "string" && /^[a-z0-9-]{1,40}$/.test(s);
const clipName = (s: unknown) => String(s ?? "").slice(0, 80);

// ---------- local fields ----------
export function getMyCandidate(): MyCandidate | null {
  const c = read<MyCandidate>(CAND_KEY);
  return c && slugOk(c.slug) ? { slug: c.slug, name: clipName(c.name), at: String(c.at ?? "") } : null;
}
export function setMyCandidate(c: { slug: string; name: string } | null) {
  write(CAND_KEY, c && slugOk(c.slug) ? { slug: c.slug, name: clipName(c.name), at: new Date().toISOString() } : null);
  touch("candidate");
}
export function getQuizResult(): QuizResult | null {
  const q = read<QuizResult>(QUIZ_KEY);
  if (!q || typeof q.code !== "string" || q.code.length > 400) return null;
  const top = q.top && slugOk(q.top.slug) ? { slug: q.top.slug, name: clipName(q.top.name), score: Math.max(0, Math.min(1, Number(q.top.score) || 0)) } : null;
  return { code: q.code, top, n: Number(q.n) || 0, at: String(q.at ?? "") };
}
export function setQuizResult(r: Omit<QuizResult, "at">) {
  write(QUIZ_KEY, { ...r, at: new Date().toISOString() });
  touch("quiz");
}
export const getHousehold = () => read<Record<string, unknown>>(HH_KEY);
/** The MP found for the reader's town (main.ts keeps it under te-my-mp). */
export function getMyMp(): { id: string; name?: string } | null {
  const m = read<{ code?: string; id?: string | null; name?: string }>("te-my-mp");
  const h = getHome();
  return m?.id && /^PA\d+$/.test(m.id) && m.code === h?.code ? { id: m.id, name: m.name } : null;
}

// ---------- change tracking ----------
const listeners = new Set<() => void>();
export const onProfile = (fn: () => void) => (listeners.add(fn), () => listeners.delete(fn));
const emit = () => { for (const fn of listeners) fn(); };
/** Mark a field as edited in this browser, and save it to the account when signed in. */
export function touch(f: Field) {
  const e = read<Record<string, string>>(EDIT_KEY) ?? {};
  e[f] = new Date().toISOString();
  write(EDIT_KEY, e);
  emit();
  queueSave();
}

// ---------- the account copy ----------
interface Row { home: Home | null; household: Record<string, unknown> | null; candidate: MyCandidate | null; quiz: QuizResult | null; consent_political_at: string | null; updated_at?: string; created_at?: string }
let user: User | null = null;
/** The account's copy. Null until it has been read: nothing may be saved before. */
let row: Row | null = null;
/** When this account came into use here, by this device's clock (as the edits are). */
let signedInAt = "";
let loading: { by: User; done: Promise<void> } | null = null;
let saving: Promise<void> | null = null;
let saveTimer = 0;
let held: { user: User; other: boolean } | null = null;
let leaving = false;
export type SyncState = "off" | "saving" | "saved" | "error";
let state: SyncState = "off";
export const syncState = () => state;
/** The reader whose account is in use. Null while an account is held. */
export const signedInUser = () => user;
/** An account signed in here that nobody asked for in this browser. `other`: the data here belongs to another account. */
export const heldAccount = () => held && { id: held.user.id, email: held.user.email ?? "", other: held.other };
export const politicalConsent = () => !!row?.consent_political_at;

function snapshot(): Row {
  const consent = row?.consent_political_at ?? null;
  return { home: getHome(), household: getHousehold(), candidate: consent ? getMyCandidate() : null, quiz: consent ? getQuizResult() : null, consent_political_at: consent };
}
function queueSave() {
  if (!cloud || !user) return;
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void save(), 800);
}
async function save() {
  if (!cloud || !user) return;
  if (!row) return load(user); // it saves this edit once the account has been read
  const u = user;
  await saving;
  if (user !== u || !row) return; // signed out while waiting: what is left here must not overwrite the account
  state = "saving"; emit();
  const body = { user_id: u.id, ...snapshot() };
  saving = (async () => {
    const { data, error } = await cloud!.from("profiles").upsert(body).select().single();
    if (user !== u) return;
    if (error) { state = "error"; console.warn("profile save", error.message); }
    else { row = data as Row; state = "saved"; }
    emit();
  })();
  await saving;
}

/** Reads the account and merges it with this browser, once at a time. Still without a `row` afterwards: it failed. */
function load(u: User): Promise<void> {
  if (loading?.by !== u) {
    const mine: NonNullable<typeof loading> = { by: u, done: merge(u).finally(() => { if (loading === mine) loading = null; }) };
    loading = mine;
  }
  return loading!.done;
}
/** Sign-in: bring the account and this browser together. */
async function merge(u: User) {
  if (!cloud) return;
  state = "saving";
  const { data, error } = await cloud.from("profiles").select("*").eq("user_id", u.id).maybeSingle();
  if (user !== u) return; // signed out meanwhile: the account's data must not come back to this browser
  if (error) { state = "error"; emit(); return; }
  if (!data) {
    // a new account: the political consent chosen on the sign-up form (kept in the browser, and in the
    // account's metadata in case the link is opened in another browser)
    const asked = read<string>(SIGNUP_CONSENT) ?? (typeof u.user_metadata?.political_consent === "string" ? u.user_metadata.political_consent : null);
    row = { home: null, household: null, candidate: null, quiz: null, consent_political_at: asked };
    write(SIGNUP_CONSENT, null);
    await save();
    return;
  }
  write(SIGNUP_CONSENT, null); // an account that exists has its own answer
  row = data as Row;
  const edits = read<Record<string, string>>(EDIT_KEY) ?? {};
  const since = row.updated_at ?? "";
  // an edit made while the account was not read yet wins in every case, even one that empties the field (a candidate
  // no longer followed): filling it again would undo what the reader just did
  const localWins = (f: Field, local: unknown) => (edits[f] ?? "") >= signedInAt || (local != null && (edits[f] ?? "") > since);
  let push = false;
  if (localWins("home", getHome())) push = true; else if (row.home) setHome(row.home);
  if (localWins("household", getHousehold())) push = true; else if (row.household) write(HH_KEY, row.household);
  if (localWins("candidate", getMyCandidate())) push = true; else if (row.candidate) write(CAND_KEY, row.candidate);
  if (localWins("quiz", getQuizResult())) push = true; else if (row.quiz) write(QUIZ_KEY, row.quiz);
  // fields the account lacks but this browser has
  if ((!row.home && getHome()) || (!row.household && getHousehold()) || (row.consent_political_at && ((!row.candidate && getMyCandidate()) || (!row.quiz && getQuizResult())))) push = true;
  state = "saved";
  emit();
  if (push) await save();
}

export async function setPoliticalConsent(on: boolean) {
  if (!cloud || !user) return;
  const u = user;
  if (!row) await load(u);
  if (user !== u || !row) return; // the account could not be read: the box goes back to what it was
  row = { ...row, consent_political_at: on ? new Date().toISOString() : null };
  await save(); // without consent, the snapshot leaves candidate and quiz out: the account copy is cleared
}

/** The sign-up form's choices, kept until the link brings the reader back. */
export function rememberSignupConsent(political: boolean) { write(SIGNUP_CONSENT, political ? new Date().toISOString() : null); }

export async function sendSignupLink(email: string, political: boolean) {
  const cloud = await getCloud();
  if (!cloud) throw new Error("offline");
  rememberSignupConsent(political);
  const { error } = await cloud.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${location.origin}/compte`, data: political ? { political_consent: new Date().toISOString() } : {} },
  });
  if (error) throw error;
  rememberAsked(email);
}

/** Everything the account holds, as a file the reader keeps (GDPR right of access and portability). */
export async function exportAccount(): Promise<Blob> {
  const u = user ?? (await currentUser());
  const scenarios = cloud && u ? (await cloud.from("scenarios").select("name,data,created_at,updated_at").eq("user_id", u.id)).data ?? [] : [];
  const out = { exported_at: new Date().toISOString(), account: u ? { email: u.email, created_at: u.created_at } : null, profile: row, scenarios };
  return new Blob([JSON.stringify(out, null, 2)], { type: "application/json" });
}

// ---------- an account nobody asked for here ----------
/** This browser takes the account: its data and the account's are brought together. */
async function adopt(u: User, asked = askedHere(u)) {
  // a consent ticked on the sign-up form goes with the address typed there, not with any other account
  if (!asked) write(SIGNUP_CONSENT, null);
  claim(u);
  held = null;
  user = u;
  signedInAt = new Date().toISOString();
  await load(u);
}
/** "Yes, use this account in this browser." True when another account's data had to be erased from here first. */
export async function acceptHeld(): Promise<boolean> {
  if (!held) return false;
  const { user: u, other } = held, asked = askedHere(u);
  if (other) forgetReader();
  await adopt(u, asked);
  return other;
}
/** "Sign out": the session ends in this browser only, and this browser's data, which was never the account's, stays. */
export async function refuseHeld() {
  if (!held) return;
  write(SIGNUP_CONSENT, null);
  await signOut("local");
  held = null;
  emit();
}

// ---------- leaving an account ----------
/** Everything here that says something about the reader. Never call it while `user` is set: the emptied fields would be
 *  saved over the account. (Settings stay: language, theme, the fox, the date of the last visit.) */
function forgetReader() {
  for (const k of [HH_KEY, CAND_KEY, QUIZ_KEY, "te-my-mp", "te-search-recent", "te-quests-seen", "pv-visit-day", LOCAL_KEY]) write(k, null);
  try { for (const k of ["te-quiz-run", "te-picked"]) sessionStorage.removeItem(k); } catch { /* private mode */ }
  setHome(null); // tells the pages that show the town; it marks the field as edited, so the edits go last
  write(EDIT_KEY, null);
  release(true);
}
/** What leaving would lose for good, because the account has no copy. */
export const onlyHere = () => ({
  opinions: !politicalConsent() && !!(getMyCandidate() || getQuizResult()),
  scenarios: localScenarioCount(),
  unsaved: state === "error",
});

/** Signs out, or deletes the account, and erases the reader's data from this browser unless `keepHere`.
 *  The order matters: first nothing can be saved any more, then the session ends, then this browser is emptied. */
export async function leaveAccount(keepHere: boolean, opts: { deleteIt?: boolean } = {}) {
  if (!user || leaving) return;
  const was = { user, row, state };
  leaving = true; // a session renewed on the way out must not sign the reader in again
  clearTimeout(saveTimer);
  user = null; row = null; state = "off";
  try {
    if (opts.deleteIt) {
      try {
        const { error } = await cloud!.rpc("delete_my_account");
        if (error) throw error;
      } catch (e) { // the account is still there: carry on as before
        ({ user, row, state } = was);
        queueSave();
        throw e;
      }
    }
    await signOut();
    write(SIGNUP_CONSENT, null);
    if (keepHere) release(!!opts.deleteIt); // the data stays that account's, unless the account is gone
    else forgetReader();
  } finally {
    leaving = false;
    emit();
  }
}

export function initProfile() {
  dropStaleAsk();
  onHome(() => touch("home"));
  onAuth((u) => {
    if (leaving) return;
    if (!u) { user = null; row = null; held = null; state = "off"; emit(); return; }
    if (u.id === user?.id) return;
    const v = verdict(u);
    if (v === "own") { void adopt(u); return; }
    if (u.id === held?.user.id) return;
    clearTimeout(saveTimer);
    user = null; row = null; state = "off";
    held = { user: u, other: v === "other" };
    emit();
  });
}
