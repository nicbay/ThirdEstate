// The reader's own MP, worked out from the town they chose (stored in this browser only, never sent anywhere).
// One district covers the town (or 90 % of it): that district's MP. A town split between several districts gets
// no single MP: the pages say so and point to the town page, which lists each district and its MP.
import { loadDeputes } from "../data";
import { depOf, loadDepartmentTowns, plmWhole } from "../views/explore";

const MY_MP = "te-my-mp";
/** id null: the town is split between several districts (n of them), or its MP is not known. */
export type MyMp = { code: string; id: string | null; name?: string; n?: number };

/** What was worked out last time for this town, if anything. */
export function myMp(code: string): MyMp | null {
  try {
    const v = JSON.parse(localStorage.getItem(MY_MP) ?? "null") as MyMp | null;
    return v?.code === code && (v.id === null || /^PA\d+$/.test(String(v.id))) ? v : null;
  } catch { return null; }
}

const pending = new Map<string, Promise<MyMp | null>>();
/** Works the MP out (and stores it); null when offline, so it is tried again next time. */
export function resolveMyMp(code: string): Promise<MyMp | null> {
  const known = myMp(code);
  if (known) return Promise.resolve(known);
  let p = pending.get(code);
  if (!p) {
    p = (async () => {
      try {
        const [{ towns }, deputes] = await Promise.all([loadDepartmentTowns(depOf(code)), loadDeputes()]);
        const ds = [...((towns.get(code) ?? plmWhole(towns, code))?.districts ?? [])].sort((a, b) => b.share - a.share);
        const one = ds.length === 1 || (ds[0] && ds[0].share >= 0.9) ? ds[0] : null;
        const mp = one ? deputes.find((d) => d.circo === one.code) : undefined;
        const v: MyMp = mp ? { code, id: mp.id, name: `${mp.prenom} ${mp.nom}` } : { code, id: null, n: ds.length };
        try { localStorage.setItem(MY_MP, JSON.stringify(v)); } catch { /* private mode */ }
        return v;
      } catch {
        return null;
      } finally {
        pending.delete(code);
      }
    })();
    pending.set(code, p);
  }
  return p;
}
