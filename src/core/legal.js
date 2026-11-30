// Legal lists (القوايم القانونية): courts with their circuits, capacities with their opposite,
// case kinds, degrees and session decisions. Kept in settings.legal; until the office saves them once,
// they start from the defaults plus every court/circuit already written on cases.
import { loose } from './lists.js';
import { CASE_KINDS, DEGREES, DECISIONS } from './cases.js';

export const TRANSFER = 'إحالة لدائرة أخرى';
/** Decisions the app acts on (next date / judgment / deadline); always offered even if removed from the list. */
export const SPECIAL = ['حجز للحكم', 'مد أجل الحكم', TRANSFER, 'شطب', 'وقف', 'حكم'];
export const DEFAULT_ROLES = [
  ['مدعي', 'مدعى عليه'], ['مدعى عليه', 'مدعي'], ['مستأنف', 'مستأنف ضده'], ['مستأنف ضده', 'مستأنف'],
  ['طاعن', 'مطعون ضده'], ['مطعون ضده', 'طاعن'], ['متهم', 'مجني عليه'], ['مجني عليه', 'متهم'],
  ['مدعي بالحق المدني', 'متهم'], ['طالب التنفيذ', 'المنفذ ضده'], ['المنفذ ضده', 'طالب التنفيذ'],
].map(([name, opp]) => ({ name, opp }));

const tidy = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const uid = (p) => p + Math.random().toString(36).slice(2, 8);

/** Courts and circuits found on existing cases (no duplicates, spelling differences merged). */
export function courtsFromCases(cases = []) {
  const out = [];
  for (const c of cases) {
    const name = tidy(c.court); if (!name) continue;
    let ct = out.find((x) => loose(x.name) === loose(name));
    if (!ct) { ct = { id: uid('c'), name, circuits: [] }; out.push(ct); }
    const cir = tidy(c.circuit);
    if (cir && !ct.circuits.some((x) => loose(x.name) === loose(cir))) ct.circuits.push({ id: uid('d'), name: cir, desc: '' });
  }
  out.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  for (const c of out) c.circuits.sort((a, b) => a.name.localeCompare(b.name, 'ar', { numeric: true }));
  return out;
}

export function legalLists(settings, cases = []) {
  const L = settings?.legal || {};
  const decisions = [...(L.decisions || DECISIONS.filter((d) => !SPECIAL.includes(d)))];
  return {
    saved: !!L.courts,
    courts: L.courts || courtsFromCases(cases),
    roles: L.roles?.length ? L.roles : DEFAULT_ROLES,
    kinds: L.kinds?.length ? L.kinds : CASE_KINDS,
    degrees: L.degrees?.length ? L.degrees : [...DEGREES, 'تنفيذ'],
    decisions,
    allDecisions: [...decisions.filter((d) => !SPECIAL.includes(d)), ...SPECIAL],
  };
}

export const findCourt = (courts, name) => courts.find((x) => loose(x.name) === loose(name));
export const findCircuit = (court, name) => court?.circuits?.find((x) => loose(x.name) === loose(name));
/** Write the court the way it's spelled in the list (so "محكمه" and "محكمة" don't become two courts). */
export const canonCourt = (courts, name) => findCourt(courts, name)?.name || tidy(name);
export const oppositeRole = (roles, role) => roles.find((r) => r.name === role)?.opp || '';
export const circuitLabel = (court, name) => { const c = findCircuit(court, name); return c ? c.name + (c.desc ? ` (${c.desc})` : '') : name; };

/** Circuit a case is in now: the one on its next session (a transfer moves it), else the last session's, else the case's. */
export function currentCircuit(caseDoc, sessions = []) {
  const up = sessions.filter((s) => s.status !== 'done').sort((a, b) => (a.d < b.d ? -1 : 1))[0];
  if (up) return up.circuit || caseDoc?.circuit || '';
  const last = sessions.slice().sort((a, b) => (a.d < b.d ? 1 : -1))[0];
  return last?.circuit || caseDoc?.circuit || '';
}

/** Courts written on cases that aren't in the list yet (added by a lawyer). Only once the list was saved. */
export function pendingCourts(L, cases = []) {
  if (!L.saved) return [];
  const out = [];
  for (const c of cases) {
    const name = tidy(c.court); if (!name || findCourt(L.courts, name)) continue;
    let p = out.find((x) => loose(x.name) === loose(name));
    if (!p) { p = { name, cases: [] }; out.push(p); }
    p.cases.push(c);
  }
  return out;
}

/** Add a court / circuit to the list (returns the new courts array). */
export function withCourt(courts, name, circuit = '') {
  const n = tidy(name); if (!n) return courts;
  let list = courts.map((x) => ({ ...x, circuits: [...(x.circuits || [])] }));
  let ct = findCourt(list, n);
  if (!ct) { ct = { id: uid('c'), name: n, circuits: [] }; list = [...list, ct]; }
  const cir = tidy(circuit);
  if (cir && !findCircuit(ct, cir)) ct.circuits.push({ id: uid('d'), name: cir, desc: '' });
  return list;
}

/** Sessions that need a decision now: today's and every earlier one with none recorded, oldest first. */
export const toRecord = (sessions, today) => sessions.filter((s) => s.status !== 'done' && s.d <= today).sort((a, b) => (a.d + (a.court || '') < b.d + (b.court || '') ? -1 : 1));
