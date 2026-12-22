// Accounts: a reader's data never reaches an account this browser did not ask for, does not outlive a sign-out, and is
// never overwritten by a browser that has not read it.
//   node --test scripts/test-account.mjs
// The site's own code (src/lib/profile.ts, cloud.ts, account-gate.ts) runs against a fake browser store and a fake
// Supabase client. Nothing leaves this machine: no address, no key, no account.
import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";

const bundle = async (contents) => (await build({
  stdin: { contents, resolveDir: "src/lib", loader: "ts" }, bundle: true, write: false, format: "esm", platform: "neutral", logLevel: "silent",
  define: { "import.meta.env": JSON.stringify({ VITE_SUPABASE_URL: "http://fake.invalid", VITE_SUPABASE_ANON_KEY: "fake", PROD: false }) },
  plugins: [{ name: "fake-supabase", setup(b) {
    b.onResolve({ filter: /^@supabase\/supabase-js$/ }, () => ({ path: "fake", namespace: "fake" }));
    b.onLoad({ filter: /.*/, namespace: "fake" }, () => ({ contents: "export const createClient = () => fakeClient;" }));
  } }],
})).outputFiles[0].text;
const SITE = await bundle(`export * from "./profile"; export { currentUser, listScenarios, saveScenario, sendLoginLink, getHome, setHome } from "./cloud";`);
const G = await import(`data:text/javascript;base64,${Buffer.from(await bundle(`export * from "./account-gate";`)).toString("base64")}`);

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const settle = () => wait(20);
// the site saves 800 ms after an edit: ten times sooner here, and SAVE leaves room for it
const fastWindow = { setTimeout: (f, ms) => setTimeout(f, ms / 10) }, SAVE = 160;

/** Browser storage: the entries are the object's own keys, as in a real browser. */
class Store {
  constructor(o = {}) { for (const [k, v] of Object.entries(o)) this[k] = typeof v === "string" ? v : JSON.stringify(v); }
  getItem(k) { return Object.hasOwn(this, k) ? this[k] : null; }
  setItem(k, v) { this[k] = String(v); }
  removeItem(k) { delete this[k]; }
}
const TOKEN = "sb-test-auth-token";

/** The accounts' server. As with the real one, a session writes its own row only. */
function server(rows = {}) {
  return { rows: structuredClone(rows), writes: [], log: [], scenarios: [], mails: [] };
}
/** One browser's client. `on` lets a test slow down or break one call. */
function client(srv, store, on = {}) {
  const subs = new Set();
  const session = () => JSON.parse(store.getItem(TOKEN) ?? "null");
  const emit = (event, user) => { for (const f of subs) f(event, user ? { user } : null); };
  const sameUser = (id) => session()?.id === id;
  const c = {
    emit,
    auth: {
      getUser: async () => ({ data: { user: session() } }),
      onAuthStateChange: (f) => { subs.add(f); queueMicrotask(() => f("INITIAL_SESSION", session() ? { user: session() } : null)); return { data: {} }; },
      signInWithOtp: async ({ email }) => { srv.mails.push(email); return { error: null }; },
      signOut: async ({ scope } = {}) => {
        srv.log.push(`signOut ${scope}`);
        if (on.signOut) { const r = await on.signOut(c, session()); if (r) return r; }
        store.removeItem(TOKEN);
        emit("SIGNED_OUT", null);
        return { error: null };
      },
    },
    rpc: async (name) => {
      if (name === "delete_my_account") {
        srv.log.push("delete");
        if (on.delete) return on.delete();
        delete srv.rows[session().id];
      }
      return { data: null, error: null };
    },
    channel: () => ({ on() { return this; }, subscribe() { return this; }, track() {} }),
    from: (table) => ({
      select: () => ({ eq: (_c, id) => ({
        maybeSingle: async () => { const data = sameUser(id) ? structuredClone(srv.rows[id] ?? null) : null; return (await on.load?.()) ?? { data, error: null }; }, // `load` delays the answer, not the question, or replaces it
        order: async () => ({ data: srv.scenarios.filter((s) => s.user_id === id && sameUser(id)) }),
      }) }),
      upsert: (body) => ({ select: () => ({ single: async () => {
        const sent = structuredClone(body);
        await on.save?.();
        if (!sameUser(sent.user_id)) { srv.log.push("refused"); return { data: null, error: { message: "row-level security" } }; }
        srv.writes.push(sent);
        srv.log.push("save");
        srv.rows[sent.user_id] = { ...sent, updated_at: new Date().toISOString() };
        return { data: structuredClone(srv.rows[sent.user_id]), error: null };
      } }) }),
      insert: (r) => ({ select: () => ({ single: async () => { const row = { ...r, id: `s${srv.scenarios.length}`, updated_at: "2026-12-22" }; srv.scenarios.push(row); return { data: row, error: null }; } }) }),
    }),
  };
  return c;
}
/** Opens the site in a browser: new page, new memory, same storage. Each page keeps its own window, storage and client:
 *  a page of an earlier test may still have a save waiting, and must not write in the browser of the next one. */
const pages = (globalThis.pages = []);
async function open(srv, store, on) {
  const page = { window: fastWindow, localStorage: store, sessionStorage: store.session ?? new Store(), location: { href: "http://localhost/compte", origin: "http://localhost" }, fakeClient: client(srv, store, on) };
  const own = `const { ${Object.keys(page)} } = globalThis.pages[${pages.push(page) - 1}];\n`;
  const site = { ...await import(`data:text/javascript;base64,${Buffer.from(own + SITE).toString("base64")}`), client: page.fakeClient };
  site.initProfile();
  await settle();
  return site;
}
const signIn = (store, user) => store.setItem(TOKEN, JSON.stringify(user));

const ANNA = { id: "anna", email: "anna@example.org" }, BEN = { id: "ben", email: "ben@example.org" }, STRANGER = { id: "stranger", email: "stranger@example.org" };
const LYON = { dep: "69", depName: "Rhône", commune: "Lyon", code: "69123" };
/** What a reader leaves in a browser. */
const data = () => ({
  "pv-home": LYON, "te-household": { status: "single", adults: [{ job: "private", net: 1900 }] },
  "te-my-candidate": { slug: "attal", name: "Gabriel Attal", at: "2026-12-01" }, "te-quiz-result": { code: "sv2-v1_1", top: { slug: "attal", name: "Gabriel Attal", score: 0.8 }, n: 12, at: "2026-12-01" },
  "te-my-mp": { code: "69123", id: "PA1", name: "X" }, "te-search-recent": [{ kind: "town", label: "Lyon" }], "te-quests-seen": ["town"], "pv-scenarios": [{ id: "l1", name: "S", data: {}, updated_at: "2026-12-01" }],
  "te-profile-edits": { home: "2026-12-01T10:00:00Z", household: "2026-12-01T10:00:00Z" }, "pv-visit-day": "2026-12-22|69",
});
const settings = { lang: "en", "te-theme": "dark", "te-last-visit": { v: 1, off: true }, "pv-visitor": "00000000-0000-4000-8000-000000000000" };
const PERSONAL = Object.keys(data()).filter((k) => k !== "pv-visit-day");
const row = (id, o = {}) => ({ user_id: id, home: LYON, household: { status: "married", adults: [] }, candidate: null, quiz: null, consent_political_at: null, updated_at: "2026-12-10T00:00:00Z", ...o });
const nothingPersonal = (store) => assert.deepEqual(PERSONAL.filter((k) => store.getItem(k) !== null), []);
const everythingThere = (store) => assert.deepEqual(PERSONAL.filter((k) => store.getItem(k) === null), []);

// ---------- which account is this browser's ----------
test("gate: an account is this browser's only if a link was asked for here, or it already was", () => {
  const s = new Store(), T = Date.parse("2026-12-22T12:00:00Z"), H = 3600_000;
  assert.equal(G.verdict(ANNA, T, s), "unknown");
  G.rememberAsked("  Anna@Example.org ", T, s);
  assert.equal(G.verdict(ANNA, T + H, s), "own", "same address, whatever the capitals and spaces");
  assert.equal(G.verdict(STRANGER, T + H, s), "unknown");
  assert.equal(G.verdict({ id: "x" }, T + H, s), "unknown", "an account without an address");
  assert.equal(G.verdict(ANNA, T + 25 * H, s), "unknown", "a day later the request no longer counts");
  assert.equal(G.verdict(ANNA, T - H, s), "unknown", "nor does one from the future");
  G.claim(ANNA, s);
  assert.equal(s.getItem(G.ASKED_KEY), null, "the address is dropped once used");
  assert.equal(G.verdict(ANNA, T + 900 * H, s), "own");
  G.rememberAsked(BEN.email, T, s);
  assert.equal(G.verdict(BEN, T, s), "other", "asked for here, but the data here is someone else's");
});

test("gate: damaged or blocked storage never opens it", () => {
  for (const bad of ["{", "null", "[]", '"anna@example.org"', '{"email":"anna@example.org"}', '{"email":["anna@example.org"],"at":1}', '{"email":"","at":1e15}']) {
    const s = new Store({ [G.ASKED_KEY]: bad });
    assert.equal(G.verdict(ANNA, Date.now(), s), "unknown", bad);
    assert.equal(G.verdict({ id: "x", email: "" }, Date.now(), s), "unknown", bad);
  }
  assert.equal(G.verdict(ANNA, Date.now(), new Store({ [G.OWNER_KEY]: "{" })), "unknown");
  // no storage at all: a yes holds until the page is closed
  Object.defineProperty(globalThis, "localStorage", { configurable: true, get() { throw new Error("blocked"); } });
  assert.equal(G.verdict(ANNA), "unknown");
  G.claim(ANNA);
  assert.equal(G.verdict(ANNA), "own");
  G.release(true);
  Object.defineProperty(globalThis, "localStorage", { configurable: true, writable: true, value: null });
});

// ---------- a planted sign-in link ----------
test("planted link: the visitor's data is neither sent to the account nor changed by it", async () => {
  const srv = server({ stranger: row("stranger", { home: { dep: "75", depName: "Paris" }, consent_political_at: "2026-12-01" }) }), store = new Store({ ...settings, ...data() });
  signIn(store, STRANGER);
  const before = structuredClone(srv.rows), site = await open(srv, store);
  assert.deepEqual(site.heldAccount(), { id: "stranger", email: "stranger@example.org", other: false });
  assert.equal(site.signedInUser(), null);
  assert.equal(await site.currentUser(), null, "callers that ask directly are held too");
  site.setMyCandidate({ slug: "le-pen", name: "Marine Le Pen" });
  site.setHome({ ...LYON, commune: "Villeurbanne", code: "69266" });
  const saved = await site.saveScenario("Mine", {});
  assert.equal(saved.cloud, false, "a scenario stays in this browser");
  assert.ok((await site.listScenarios()).every((s) => !s.cloud));
  await wait(SAVE);
  assert.deepEqual(srv.rows, before);
  assert.deepEqual([srv.writes, srv.scenarios], [[], []]);
  assert.equal(site.getHome().commune, "Villeurbanne");
  // still held after a reload, and when the session is renewed
  site.client.emit("TOKEN_REFRESHED", STRANGER);
  assert.ok(site.heldAccount());
  assert.ok((await open(srv, store)).heldAccount());
  await wait(SAVE);
  assert.deepEqual(srv.writes, []);
});

test("planted link: signing out of it ends that session here and keeps the visitor's data", async () => {
  const srv = server(), store = new Store({ ...settings, ...data(), "te-signup-political": "2026-12-01" });
  signIn(store, STRANGER);
  const site = await open(srv, store);
  await site.refuseHeld();
  assert.equal(site.heldAccount(), null);
  assert.deepEqual(srv.log, ["signOut local"], "the account's other devices stay signed in");
  assert.equal(store.getItem(TOKEN), null);
  assert.equal(store.getItem("te-signup-political"), null);
  everythingThere(store);
  await wait(SAVE);
  assert.deepEqual(srv.writes, []);
});

test("planted link in a browser that has an account: yes erases that account's data first, so none of it is sent", async () => {
  const srv = server({ anna: row("anna"), stranger: row("stranger", { home: null, household: null, consent_political_at: "2026-12-01" }) });
  const store = new Store({ ...settings, ...data(), [G.OWNER_KEY]: '"anna"' });
  signIn(store, STRANGER);
  const anna = structuredClone(srv.rows.anna), site = await open(srv, store);
  assert.equal(site.heldAccount().other, true);
  assert.equal(await site.acceptHeld(), true, "the page has to reload");
  await wait(SAVE);
  for (const w of srv.writes) assert.deepEqual([w.user_id, w.home, w.household, w.candidate, w.quiz], ["stranger", null, null, null, null]);
  assert.deepEqual(srv.rows.anna, anna);
  nothingPersonal(store);
});

// ---------- the links readers did ask for ----------
test("a link opened on another device works after one question, and is not asked again", async () => {
  const srv = server({ anna: row("anna") }), phone = new Store(settings);
  signIn(phone, ANNA);
  const site = await open(srv, phone);
  assert.ok(site.heldAccount());
  assert.equal(phone.getItem("pv-home"), null, "nothing is read from the account before the answer");
  assert.equal(await site.acceptHeld(), false);
  assert.equal(site.heldAccount(), null);
  assert.equal(site.signedInUser().id, "anna");
  assert.equal((await site.currentUser()).id, "anna");
  assert.equal(site.getHome().commune, "Lyon");
  const again = await open(srv, phone);
  assert.equal(again.heldAccount(), null);
  assert.equal(again.signedInUser().id, "anna");
  await wait(SAVE);
});

test("a link asked for here signs in without a question, with the consent given on the form", async () => {
  const srv = server(), store = new Store({ ...settings, ...data() });
  let site = await open(srv, store);
  await site.sendSignupLink("Anna@example.org", true);
  signIn(store, ANNA);
  site = await open(srv, store);
  await settle();
  assert.equal(site.heldAccount(), null);
  assert.equal(srv.rows.anna.home.commune, "Lyon");
  assert.equal(srv.rows.anna.candidate.slug, "attal");
  assert.equal(store.getItem("te-signup-political"), null);
  assert.equal(store.getItem(G.ASKED_KEY), null);
  // the simulator's sign-in form counts as asking too
  const other = new Store(settings);
  site = await open(srv, other);
  await site.sendLoginLink("anna@example.org");
  signIn(other, ANNA);
  assert.equal((await open(srv, other)).signedInUser()?.id, "anna");
  await wait(SAVE);
});

test("a consent ticked for one address does not open political data to another account", async () => {
  const srv = server(), store = new Store({ ...settings, ...data() });
  let site = await open(srv, store);
  await site.sendSignupLink(ANNA.email, true); // Anna never opens her link
  signIn(store, BEN);
  site = await open(srv, store);
  await site.acceptHeld();
  await wait(SAVE);
  assert.ok(srv.writes.length > 0);
  for (const w of srv.writes) assert.deepEqual([w.candidate, w.quiz, w.consent_political_at], [null, null, null]);
});

// ---------- an account that could not be read yet ----------
const VILLEURBANNE = { ...LYON, commune: "Villeurbanne", code: "69266" };
const FULL = { consent_political_at: "2026-12-01", candidate: { slug: "attal", name: "Gabriel Attal", at: "2026-12-01" }, quiz: data()["te-quiz-result"] };
/** Anna on a new device, where the browser has none of her data. */
async function newDevice(on, o = {}) {
  const srv = server({ anna: row("anna", { ...FULL, ...o }) }), store = new Store({ ...settings, [G.OWNER_KEY]: '"anna"' });
  signIn(store, ANNA);
  return { srv, store, was: structuredClone(srv.rows.anna), site: await open(srv, store, on) };
}
const down = { data: null, error: { message: "Failed to fetch" } };
/** What the account holds, without the date of the last save. */
const held = ({ updated_at, ...r }) => r;

test("a failed load, then an edit: the account is read before anything is saved, and keeps the rest", async () => {
  let online = false, loads = 0;
  const { srv, store, was, site } = await newDevice({ load: () => { loads++; return online ? null : down; } });
  assert.equal(site.signedInUser().id, "anna");
  assert.equal(site.syncState(), "error");
  site.setHome(VILLEURBANNE);
  await wait(SAVE);
  assert.deepEqual([srv.writes, srv.rows.anna], [[], was], "still offline: nothing is saved over the account");
  assert.deepEqual([loads, site.syncState()], [2, "error"], "the page says saving is retried on the next change: it was");
  assert.equal(site.getHome().commune, "Villeurbanne", "the edit stays in this browser");
  online = true;
  site.setMyCandidate(null);
  await wait(SAVE);
  assert.equal(site.syncState(), "saved");
  assert.deepEqual(held(srv.rows.anna), held({ ...was, home: VILLEURBANNE, candidate: null }), "both edits, and nothing else");
  for (const w of srv.writes) assert.deepEqual([w.household, w.quiz, w.consent_political_at], [was.household, was.quiz, was.consent_political_at], "not lost for a moment either");
  assert.deepEqual(site.getHousehold(), was.household, "the browser gets the account's data");
  assert.equal(site.getMyCandidate(), null, "a candidate no longer followed does not come back");
  assert.equal(loads, 3, "once read, the account is not read again");
});

test("a slow load, and an edit during it: the save waits for the account", async () => {
  let go, loads = 0; const gate = new Promise((r) => (go = r));
  // the account was saved by a device whose clock is ahead: the edit made here is still the latest
  const { srv, store, was, site } = await newDevice({ load: async () => { loads++; await gate; } }, { updated_at: "2999-01-01T00:00:00Z" });
  site.setHome(VILLEURBANNE);
  await wait(SAVE);
  site.setHome({ ...VILLEURBANNE, commune: "Bron", code: "69029" });
  await wait(SAVE);
  assert.deepEqual(srv.writes, []);
  assert.deepEqual([loads, site.syncState()], [1, "saving"], "one load, and the page does not claim the edit is saved");
  go(); await wait(SAVE);
  assert.equal(site.syncState(), "saved");
  assert.equal(srv.rows.anna.home.commune, "Bron");
  for (const w of srv.writes) assert.deepEqual([w.household, w.candidate, w.quiz, w.consent_political_at], [was.household, was.candidate, was.quiz, was.consent_political_at]);
  assert.deepEqual(site.getHousehold(), was.household);
  assert.equal(site.getMyCandidate().slug, "attal");
});

test("signing out while one save waits for another: the waiting one is dropped", async () => {
  let saved, out; const save = new Promise((r) => (saved = r)), signOut = new Promise((r) => (out = r));
  const { srv, was, site } = await newDevice({ save: () => save, signOut: () => signOut });
  site.setHome(VILLEURBANNE); await wait(SAVE); // sent, not answered yet
  site.setHome(LYON); await wait(SAVE); // waits for the first
  const left = site.leaveAccount(true);
  saved(); await settle(); // the session is still open here: a save would go through
  out(); await left;
  assert.equal(srv.writes.length, 1);
  assert.deepEqual(held(srv.rows.anna), held({ ...was, home: VILLEURBANNE }), "the account keeps its opinions");
});

test("the consent box, when the account was not read: it changes the consent and nothing else", async () => {
  let online = false;
  const { srv, was, site } = await newDevice({ load: () => (online ? null : down) });
  await site.setPoliticalConsent(true);
  assert.deepEqual([srv.writes, srv.rows.anna, site.politicalConsent()], [[], was, false], "offline: the box stays as it was");
  online = true;
  await site.setPoliticalConsent(true);
  assert.equal(site.politicalConsent(), true);
  assert.deepEqual({ ...held(srv.rows.anna), consent_political_at: was.consent_political_at }, held(was));
  await site.setPoliticalConsent(false);
  assert.deepEqual([srv.rows.anna.candidate, srv.rows.anna.quiz, srv.rows.anna.household], [null, null, was.household]);
  await wait(SAVE);
});

test("a new account whose first load failed is created at the next edit, with the consent given on the form", async () => {
  let online = false;
  const srv = server(), store = new Store({ ...settings, ...data(), "te-signup-political": '"2026-12-20"', [G.ASKED_KEY]: JSON.stringify({ email: ANNA.email, at: Date.now() }) });
  signIn(store, ANNA);
  const site = await open(srv, store, { load: () => (online ? null : down) });
  await wait(SAVE);
  assert.deepEqual(srv.rows, {});
  online = true;
  site.setHome(VILLEURBANNE);
  await wait(SAVE);
  const r = srv.rows.anna;
  assert.deepEqual([r.home.commune, r.candidate.slug, r.consent_political_at], ["Villeurbanne", "attal", "2026-12-20"]);
  assert.deepEqual(r.household, data()["te-household"]);
});

test("leaving an account that was not read: nothing is saved to it, and a failed deletion can still save later", async () => {
  let online = false;
  const a = await newDevice({ load: () => (online ? null : down) });
  a.site.setHome(VILLEURBANNE); // a retry is due
  await a.site.leaveAccount(false);
  online = true;
  await wait(SAVE);
  assert.deepEqual([a.srv.writes, a.srv.rows.anna], [[], a.was]);
  nothingPersonal(a.store);

  let go; const gate = new Promise((r) => (go = r));
  const b = await newDevice({ load: () => gate, delete: async () => { go(); await settle(); return { error: new Error("down") }; } });
  b.site.setHome(VILLEURBANNE);
  await assert.rejects(b.site.leaveAccount(false, { deleteIt: true }), /down/); // the account answers meanwhile: too late
  await wait(SAVE);
  assert.equal(b.site.syncState(), "saved");
  assert.deepEqual(held(b.srv.rows.anna), held({ ...b.was, home: VILLEURBANNE }));
});

// ---------- leaving ----------
/** Anna, signed in and in use in this browser. */
async function anna(on, o = {}) {
  const srv = server({ anna: row("anna", { consent_political_at: "2026-12-01", candidate: { slug: "attal", name: "Gabriel Attal", at: "2026-12-01" } }) });
  const store = new Store({ ...settings, ...data(), "te-signup-political": "2026-12-01", [G.OWNER_KEY]: '"anna"', ...o });
  Object.defineProperty(store, "session", { enumerable: false, value: new Store({ "te-quiz-run": "{}", "te-picked": "69123" }) });
  signIn(store, ANNA);
  const site = await open(srv, store, on);
  return { srv, store, site };
}

test("signing out: nothing is saved over the account, and the next reader finds nothing", async () => {
  const { srv, store, site } = await anna();
  assert.equal(site.signedInUser().id, "anna");
  await wait(SAVE);
  site.touch("household"); // a save is pending
  site.rememberSignupConsent(true); // and a sign-up form was filled in since, without opening the link
  srv.log.length = 0;
  const before = structuredClone(srv.rows.anna);
  await site.leaveAccount(false);
  await wait(SAVE);
  assert.deepEqual(srv.log, ["signOut global"], "no save, before or after");
  assert.deepEqual(srv.rows.anna, before);
  nothingPersonal(store);
  for (const k of [TOKEN, G.OWNER_KEY, G.ASKED_KEY, "te-signup-political"]) assert.equal(store.getItem(k), null, k);
  assert.deepEqual(Object.keys(store.session), []);
  for (const k of Object.keys(settings)) assert.ok(store.getItem(k), `${k} is a setting: it stays`);
  // Ben, on the same computer
  let ben = await open(srv, store);
  await ben.sendSignupLink(BEN.email, true);
  signIn(store, BEN);
  ben = await open(srv, store);
  await wait(SAVE);
  assert.equal(ben.signedInUser().id, "ben");
  const r = srv.rows.ben;
  assert.deepEqual([r.home, r.household, r.candidate, r.quiz], [null, null, null, null]);
});

test("signing out and keeping the data: it stays Anna's, and Ben is asked before anything moves", async () => {
  const { srv, store, site } = await anna();
  site.rememberSignupConsent(true);
  await site.leaveAccount(true);
  everythingThere(store);
  assert.equal(store.getItem("te-signup-political"), null, "a leftover consent goes in every case");
  let ben = await open(srv, store);
  await ben.sendLoginLink(BEN.email);
  signIn(store, BEN);
  ben = await open(srv, store);
  assert.deepEqual(ben.heldAccount(), { id: "ben", email: BEN.email, other: true });
  await ben.acceptHeld();
  await wait(SAVE);
  assert.deepEqual([srv.rows.ben.home, srv.rows.ben.household], [null, null]);
  // Anna herself comes back without a question
  const two = await anna();
  await two.site.leaveAccount(true);
  signIn(two.store, ANNA);
  assert.equal((await open(two.srv, two.store)).signedInUser()?.id, "anna");
  await wait(SAVE);
});

test("signing out: a session renewed on the way does not bring the reader back", async () => {
  // the library renews the session, then fails to reach the server: it never says "signed out"
  const { srv, store, site } = await anna({ signOut: async (c, user) => { c.emit("TOKEN_REFRESHED", user); await settle(); return { error: { message: "network" } }; } });
  await wait(SAVE);
  srv.log.length = 0;
  await site.leaveAccount(false);
  await wait(SAVE);
  assert.equal(site.signedInUser(), null);
  assert.deepEqual(srv.log, ["signOut global"], "not even a save the server would refuse");
  assert.equal(srv.rows.anna.home.commune, "Lyon");
  nothingPersonal(store);
});

test("signing out while the profile is still loading, or being saved: nothing comes back", async () => {
  let go; const gate = new Promise((r) => (go = r));
  const a = await anna({ load: () => gate });
  await a.site.leaveAccount(false);
  go(); await wait(SAVE);
  nothingPersonal(a.store);
  assert.deepEqual(a.srv.writes, []);
  assert.equal(a.site.signedInUser(), null);

  let done; const slow = new Promise((r) => (done = r));
  const b = await anna({ save: () => slow }, { "te-profile-edits": { home: "2026-12-20T00:00:00Z" } }); // a local edit: saved on arrival
  assert.equal(b.site.syncState(), "saving");
  await b.site.leaveAccount(false);
  done(); await wait(SAVE);
  assert.equal(b.site.syncState(), "off");
  assert.equal(b.site.politicalConsent(), false);
  assert.equal(b.srv.rows.anna.home.commune, "Lyon");
  nothingPersonal(b.store);
});

test("signing out offline: the session leaves this browser even when the library keeps it", async () => {
  const { store, site } = await anna({ signOut: async () => ({ error: { message: "network" } }) });
  await site.leaveAccount(false);
  assert.equal(store.getItem(TOKEN), null);
  nothingPersonal(store);
  await wait(SAVE);
});

test("deleting the account: the browser is emptied too; when it fails, nothing changes", async () => {
  const ok = await anna();
  await ok.site.leaveAccount(false, { deleteIt: true });
  await wait(SAVE);
  assert.equal(ok.srv.rows.anna, undefined);
  assert.deepEqual(ok.srv.log.slice(-2), ["delete", "signOut global"]);
  nothingPersonal(ok.store);

  const kept = await anna();
  await kept.site.leaveAccount(true, { deleteIt: true });
  everythingThere(kept.store);
  assert.equal(kept.store.getItem(G.OWNER_KEY), null, "the account is gone: a new one may take this data");
  await wait(SAVE);

  for (const broken of [async () => ({ error: new Error("down") }), async () => { throw new Error("down"); }]) {
    const bad = await anna({ delete: broken });
    await assert.rejects(bad.site.leaveAccount(false, { deleteIt: true }), /down/);
    assert.equal(bad.site.signedInUser().id, "anna");
    assert.equal(bad.site.syncState(), "saved");
    everythingThere(bad.store);
    await wait(SAVE);
    assert.equal(bad.srv.rows.anna.home.commune, "Lyon");
    assert.ok(!bad.srv.log.includes("signOut global"));
  }
});

test("before leaving, the reader is told what the account does not have", async () => {
  const { site } = await anna();
  assert.deepEqual(site.onlyHere(), { opinions: false, scenarios: 1, unsaved: false });
  await site.setPoliticalConsent(false);
  assert.equal(site.onlyHere().opinions, true);
  await wait(SAVE);
});
