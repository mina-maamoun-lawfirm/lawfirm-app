// Applies one approved lawyer proposal to the data (case edit / new session / decision), then marks it approved.
// Kept out of the UI so it can be tested with a stub db. Throws a readable message when it can't.
import { caseTitle } from './cases.js';
import { legalLists, canonCourt, findCourt, findCircuit, withCourt, currentCircuit, TRANSFER } from './legal.js';
import { applyChanges } from './edits.js';
import { sessionHolder } from './agenda.js';

/** Applies one approved proposal to the data, then marks it approved. Throws a readable message when it can't. */
export async function applyEdit(e, { db, cases, sessions, settings, can, user }) {
  const c = cases.find((x) => x.id === e.caseId);
  if (!c) throw new Error('القضية دي اتمسحت');
  const ss = sessions.filter((x) => x.caseId === c.id);
  if (e.kind === 'case') {
    const L = legalLists(settings, cases);
    const out = applyChanges(c, e.changes); out.upd = Date.now();
    if (!out.work) out.court = canonCourt(L.courts, out.court);
    // a court / circuit the lawyer typed goes into the legal lists, like when the office types it
    if (!out.work && ('court' in (e.changes || {}) || 'circuit' in (e.changes || {})) && L.saved && can('settings')) {
      const ct = findCourt(L.courts, out.court);
      if (!ct || (out.circuit && !findCircuit(ct, out.circuit))) await db.saveSettings({ legal: { ...(settings.legal || {}), courts: withCourt(L.courts, out.court, out.circuit), roles: L.roles, kinds: L.kinds, degrees: L.degrees, decisions: L.decisions } });
    }
    await db.saveCase(out);
    // the copies on the case's upcoming sessions follow it (court, circuit, title, client, and a lawyer who left the case)
    for (const s of ss.filter((x) => x.status !== 'done')) {
      const hh = sessionHolder(s, out.lawyers || []);
      if (s.court !== out.court || s.circuit !== out.circuit || s.title !== caseTitle(out) || s.cc !== out.cc || hh !== s.h) await db.saveSession({ ...s, court: out.court, circuit: out.circuit, title: caseTitle(out), cc: out.cc, ...(hh ? { h: hh } : {}) });
    }
  } else if (e.kind === 'session') {
    // same id on a retry, so a half-finished approval never adds the session twice
    await db.saveSession({ id: 'p' + e.id, caseId: c.id, d: e.session.d, h: e.h, court: c.court, circuit: currentCircuit(c, ss) || c.circuit || '', cc: c.cc, title: caseTitle(c), status: 'upcoming', ts: Date.now(), by: e.by, ...(e.session.note ? { note: e.session.note } : {}) });
  } else {
    const s = ss.find((x) => x.id === e.sessionId);
    if (!s) throw new Error('الجلسة دي اتمسحت');
    await db.recordDecision(s, e.decision, e.by);
    if (e.decision.decision === TRANSFER && e.decision.circuit) await db.saveCase({ ...c, circuit: e.decision.circuit });
  }
  await db.decideEdit(e.id, true, user.uid);
}
