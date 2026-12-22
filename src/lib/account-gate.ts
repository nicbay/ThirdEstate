// Which account this browser may exchange data with.
//
// The sign-in library accepts any address of the form /#access_token=…, so a link can sign a visitor in to an account
// that is not theirs. The site saves the town, the household figures and sometimes political opinions to the account:
// nothing may be saved, or read back, until this browser is known to have asked for that account. Two notes are kept:
//
//   te-signin-asked    the address a sign-in link was last requested for here (dropped once used, or after a day)
//   te-profile-owner   the id of the account this browser's data belongs to
//
// Every place that wants the signed-in reader goes through currentUser() (cloud.ts) or signedInUser() (profile.ts);
// both ask verdict() first.

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export interface Who { id: string; email?: string | null }
/** own: this browser's account. unknown: nobody asked for it here. other: the data here belongs to another account. */
export type Verdict = "own" | "unknown" | "other";

export const ASKED_KEY = "te-signin-asked", OWNER_KEY = "te-profile-owner";
/** A sign-in link does not live longer than this. */
const ASKED_FOR = 24 * 3600_000;

// storage blocked by the browser: the answer still holds until the page is closed
const kept = new Map<string, string>();
const memory: Store = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k) };
const browser = (): Store => { try { return localStorage ?? memory; } catch { return memory; } };

const get = <T>(store: Store, k: string): T | null => { try { return JSON.parse(store.getItem(k) ?? "null") as T | null; } catch { return null; } };
const put = (store: Store, k: string, v: unknown) => { try { v == null ? store.removeItem(k) : store.setItem(k, JSON.stringify(v)); } catch { /* storage full: the reader is asked again */ } };
const plain = (email: unknown) => (typeof email === "string" ? email.trim().toLowerCase() : "");

/** A sign-in link was sent to this address, at the request of someone using this browser. */
export const rememberAsked = (email: string, now = Date.now(), store = browser()) => put(store, ASKED_KEY, { email: plain(email), at: now });

function askedEmail(now: number, store: Store): string {
  const a = get<{ email?: unknown; at?: unknown }>(store, ASKED_KEY);
  const age = now - Number(a?.at);
  return age >= 0 && age < ASKED_FOR ? plain(a?.email) : "";
}
/** Was the link that signed this reader in requested from this browser? */
export const askedHere = (u: Who, now = Date.now(), store = browser()) => { const e = askedEmail(now, store); return !!e && e === plain(u.email); };

/** An address asked for more than a day ago is of no use any more. */
export const dropStaleAsk = (now = Date.now(), store = browser()) => { if (!askedEmail(now, store)) put(store, ASKED_KEY, null); };

export function verdict(u: Who, now = Date.now(), store = browser()): Verdict {
  const owner = get<unknown>(store, OWNER_KEY);
  if (typeof owner === "string" && owner) return owner === u.id ? "own" : "other"; // even if asked for here: a shared computer
  return askedHere(u, now, store) ? "own" : "unknown";
}

/** From now on this browser's data belongs to this account. */
export function claim(u: Who, store = browser()) {
  put(store, OWNER_KEY, u.id);
  put(store, ASKED_KEY, null);
}
/** `owner`: also forget whose data this is (it was erased, or its account no longer exists). */
export function release(owner: boolean, store = browser()) {
  put(store, ASKED_KEY, null);
  if (owner) put(store, OWNER_KEY, null);
}
