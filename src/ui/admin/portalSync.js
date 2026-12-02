// Keeps each client's portal copy (portal/{cc}) in step with the office's data. Only what changed is written
// (a fingerprint of each part is kept on the client's login). The cases part needs the cases permission, the
// money part needs fees + ledger, so a user who can't see the money never overwrites it.
import { useEffect, useRef } from 'preact/hooks';
import { buildCases, buildFees, fingerprint } from '../../core/portal.js';
import { today } from '../format.js';

let running = false;

/** Writes the changed parts. {only: a client id, force: write even if unchanged}. Returns how many clients were updated. */
export async function syncPortal(A, { only, force } = {}) {
  if (running) return 0;
  running = true;
  try {
    const { db, portalUsers, lists, cases, sessions, fees, rows, companies, settings, can } = A;
    const withCases = can('cases'), withFees = can('fees') && can('ledger_view') && !!A.loaded;
    if (!withCases && !withFees) return 0;
    const caseDirs = new Set(lists.dirs.filter((d) => d.kind === 'case').map((d) => d.id));
    const t = today();
    let n = 0;
    for (const pu of portalUsers || []) {
      if (!pu.cc || pu.on === false || (only && pu.cc !== only)) continue;
      const ent = lists.entities.find((e) => e.id === pu.cc); if (!ent) continue;
      const upd = {};
      if (withCases) {
        const part = buildCases({ ent, cases, sessions, company: companies?.[ent.id], settings, today: t });
        const hc = fingerprint(part);
        if (force || pu.hc !== hc) { await db.savePortal(pu.cc, { ...part, at: Date.now() }); upd.hc = hc; }
      }
      if (withFees) {
        const list = pu.fin === false ? [] : buildFees({ ent, fees, rows, dirIsCase: (d) => caseDirs.has(d), today: t });
        const hf = fingerprint(list);
        if (force || pu.hf !== hf) { await db.savePortal(pu.cc, { fees: list, fat: Date.now() }); upd.hf = hf; }
      }
      if (Object.keys(upd).length) { await db.savePortalUser(pu.uid, { ...upd, at: Date.now() }); n++; }
    }
    return n;
  } finally { running = false; }
}

/** In the office shell: a few seconds after anything relevant changes, bring the portal copies up to date. */
export function usePortalSync(A) {
  const ref = useRef(A); ref.current = A;
  useEffect(() => {
    if (!A.portalUsers?.length || !A.portalReady) return;
    const t = setTimeout(() => { syncPortal(ref.current).catch((e) => console.warn('portal sync', e)); }, 3000);
    return () => clearTimeout(t);
  }, [A.portalUsers, A.cases, A.sessions, A.fees, A.rows, A.companies, A.settings?.office, A.lists?.entities, A.portalReady]);
}
