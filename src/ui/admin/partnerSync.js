// Keeps each partner office's copy (partnerview/{pid} + its parts) in step with the office's data, from the owner's app.
// Only parts that changed are written (their fingerprints are kept on the view document).
import { useEffect, useRef } from 'preact/hooks';
import { buildPartnerView, chunks } from '../../core/partners.js';
import { fingerprint } from '../../core/portal.js';

let running = false;
const PARTS = ['cases', 'sessions', 'rows', 'poas', 'files', 'fees'];

/** Writes the changed parts of every partner that has a login (or of `only`). Returns how many were updated. */
export async function syncPartners(A, { only, force } = {}) {
  if (running) return 0;
  running = true;
  try {
    const { db, partners = {}, partnerUsers = [], partnerViews = {}, lists, phones, cases, sessions, rows, poas, archive, fees, settings } = A;
    let n = 0;
    for (const [pid, p] of Object.entries(partners)) {
      if (only && pid !== only) continue;
      if (!only && !partnerUsers.some((u) => u.pid === pid && u.on !== false)) continue;
      const ent = lists.entities.find((e) => e.id === pid); if (!ent) continue;
      const v = buildPartnerView({ id: pid, p, ent, office: { ...(settings?.office || {}), color: settings?.theme?.primary }, entities: lists.entities, phones, holders: lists.holders, anas: lists.anas, cases, sessions, rows, poas, archive, fees });
      const old = partnerViews[pid]?.h || {};
      const h = {}; let changed = false;
      for (const k of PARTS) {
        const pieces = chunks(v.parts[k]);
        const fp = fingerprint(v.parts[k]);
        h[k] = { fp, n: pieces.length };
        if (!force && old[k]?.fp === fp) continue;
        changed = true;
        for (let i = 0; i < pieces.length; i++) await db.savePartnerPart(pid, `${k}-${i}`, pieces[i]);
        for (let i = pieces.length; i < (old[k]?.n || 0); i++) await db.deletePartnerPart(pid, `${k}-${i}`).catch(() => {});
      }
      const hm = fingerprint(v.meta);
      if (force || changed || partnerViews[pid]?.hm !== hm) { await db.savePartnerView(pid, { ...v.meta, h, hm, at: Date.now() }); n++; }
    }
    return n;
  } finally { running = false; }
}

/** In the owner's app: a few seconds after anything relevant changes, bring the partners' copies up to date. */
export function usePartnerSync(A) {
  const ref = useRef(A); ref.current = A;
  useEffect(() => {
    if (!A.partnerReady || !A.partnerUsers?.length) return;
    const t = setTimeout(() => { syncPartners(ref.current).catch((e) => console.warn('partner sync', e)); }, 4000);
    return () => clearTimeout(t);
  }, [A.partnerReady, A.partners, A.partnerUsers, A.cases, A.sessions, A.rows, A.poas, A.archive, A.fees, A.phones, A.lists?.entities, A.settings?.office]);
}
