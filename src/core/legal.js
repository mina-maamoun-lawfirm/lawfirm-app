// Legal lists (القوايم القانونية): courts with their circuits, capacities with their opposite,
// case kinds, degrees and session decisions. Kept in settings.legal; until the office saves them once,
// they start from the defaults plus every court/circuit already written on cases.
import { loose } from './lists.js';
import { CASE_KINDS, DEGREES, DECISIONS, WORK_DONE, sessionsOf, withSummary } from './cases.js';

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
const _courts = new WeakMap();
export function courtsFromCases(cases = []) {
  // the same cases array gives the same list (and the same ids) — every screen asks for it
  const hit = _courts.get(cases); if (hit) return hit;
  const out = [], byName = new Map();
  for (const c of cases) {
    if (c.work) continue;
    const name = tidy(c.court); if (!name) continue;
    const k = loose(name);
    let ct = byName.get(k);
    if (!ct) { ct = { id: uid('c'), name, circuits: [], _c: new Set() }; byName.set(k, ct); out.push(ct); }
    const cir = tidy(c.circuit);
    if (cir && !ct._c.has(loose(cir))) { ct._c.add(loose(cir)); ct.circuits.push({ id: uid('d'), name: cir, desc: '' }); }
  }
  for (const ct of out) delete ct._c;
  out.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  for (const c of out) c.circuits.sort((a, b) => a.name.localeCompare(b.name, 'ar', { numeric: true }));
  if (cases && typeof cases === 'object') _courts.set(cases, out);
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
    bodies: L.bodies || [],
    workTypes: L.workTypes?.length ? L.workTypes : DEFAULT_WORK_TYPES,
  };
}

// ---------------------------------------------------------------- administrative works (الأعمال الإدارية)
export const FOLLOW = 'متابعة';
export const DEFAULT_WORK_TYPES = [
  { name: 'تسجيل شقة بالشهر العقاري', steps: ['تقديم الطلب', 'الرفع المساحي', 'المراجعة', 'التوقيع', 'الشهر'] },
  { name: 'توثيق / صحة توقيع بالشهر العقاري', steps: ['تجهيز المستندات', 'التقديم', 'التوقيع', 'الاستلام'] },
  { name: 'تأسيس شركة', steps: ['حجز الاسم', 'العقد', 'السجل التجاري', 'البطاقة الضريبية'] },
  { name: 'تعديل سجل تجاري', steps: ['تجهيز المستندات', 'التقديم', 'الاستلام'] },
  { name: 'أخرى', steps: [] },
];
export const workTypeOf = (L, name) => L.workTypes.find((t) => t.name === name) || { name, steps: [] };
/** Steps done: ticked by the office on the work, or recorded as a follow-up result. */
export function workProgress(c, sessions, L) {
  const steps = workTypeOf(L, c.workType).steps || [];
  // steps ticked, steps done by a follow-up that's loaded, and those the case remembers from older follow-ups
  const done = new Set([...(c.stepsDone || []), ...Object.keys(c.sx?.steps || {}), ...sessionsOf(sessions, c.id).filter((s) => s.status === 'done').map((s) => s.decision)]);
  return { steps, done: steps.filter((x) => done.has(x)), next: steps.find((x) => !done.has(x)) || '', finished: done.has(WORK_DONE) };
}
/** Choices when recording a follow-up: the steps not done yet, then a plain follow-up, then «work finished». */
export const workChoices = (c, sessions, L) => { const p = workProgress(c, sessions, L); return [...p.steps.filter((x) => !p.done.includes(x)), FOLLOW, WORK_DONE]; };

/** Bodies written on works that aren't in the list yet. */
export function pendingBodies(L, cases = []) {
  const out = [];
  for (const c of cases) {
    if (!c.work) continue;
    const name = tidy(c.court); if (!name || L.bodies.some((b) => loose(b) === loose(name))) continue;
    let p = out.find((x) => loose(x.name) === loose(name)); if (!p) { p = { name, cases: [] }; out.push(p); }
    p.cases.push(c);
  }
  return out;
}
/** Circuits written on cases of listed courts that aren't in that court's list yet. */
export function pendingCircuits(L, cases = []) {
  if (!L.saved) return [];
  const out = [];
  for (const c of cases) {
    if (c.work) continue;
    const ct = findCourt(L.courts, c.court); const cir = tidy(c.circuit);
    if (!ct || !cir || findCircuit(ct, cir)) continue;
    let p = out.find((x) => x.court === ct.name && loose(x.name) === loose(cir)); if (!p) { p = { court: ct.name, name: cir, cases: [] }; out.push(p); }
    p.cases.push(c);
  }
  return out;
}

export const findCourt = (courts, name) => courts.find((x) => loose(x.name) === loose(name));
export const findCircuit = (court, name) => court?.circuits?.find((x) => loose(x.name) === loose(name));
/** Write the court the way it's spelled in the list (so "محكمه" and "محكمة" don't become two courts). */
export const canonCourt = (courts, name) => findCourt(courts, name)?.name || tidy(name);
/** «محكمة محكمه X» (a doubled prefix an older import left) → «محكمة X»; any other name is returned as it is. */
export const fixCourtName = (name) => { const s = tidy(name); return /^محكم[ةه]\s+محكم[ةه](\s|$)/.test(s) ? s.replace(/^(?:محكم[ةه]\s+)+/, 'محكمة ') : s; };
export const oppositeRole = (roles, role) => roles.find((r) => r.name === role)?.opp || '';
export const circuitLabel = (court, name) => { const c = findCircuit(court, name); return c ? c.name + (c.desc ? ` (${c.desc})` : '') : name; };

/** Circuit a case is in now: the one on its next session (a transfer moves it), else the last session's, else the case's. */
export function currentCircuit(caseDoc, sessions = []) {
  sessions = withSummary(caseDoc, sessions);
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
    if (c.work) continue;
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
export const toRecord = (sessions, today) => sessions.filter((s) => s.status !== 'done' && !s.pd && s.d <= today).sort((a, b) => (a.d + (a.court || '') < b.d + (b.court || '') ? -1 : 1));
