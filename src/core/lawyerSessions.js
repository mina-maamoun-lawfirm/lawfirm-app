// The lawyer's sessions screens, as plain functions: the calendar, tomorrow's roll, the cases by status,
// a case's timeline and a work's steps with their dates and papers. Nothing here touches the database or the UI.
import { addDays, caseStatus, CASE_STATUS, daysBetween, sessionsOf, withSummary } from './cases.js';
import { workTypeOf, workProgress } from './legal.js';
import { workFinished } from './lawyerWork.js';

/** Egyptian weeks start on Saturday. */
export const WEEK_START = 6;
const dow = (d) => new Date(d + 'T12:00:00Z').getUTCDay();

export const shiftMonth = (ym, n) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
export const weekStart = (d, start = WEEK_START) => addDays(d, -((dow(d) - start + 7) % 7));

/** The weeks of a month (YYYY-MM) as rows of 7 days: [{d, inMonth}]. */
export function monthGrid(ym, start = WEEK_START) {
  const first = `${ym}-01`;
  const lead = (dow(first) - start + 7) % 7;
  const [y, m] = ym.split('-').map(Number);
  const dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const from = addDays(first, -lead);
  const weeks = Math.ceil((lead + dim) / 7);
  return Array.from({ length: weeks }, (_, w) => Array.from({ length: 7 }, (_, i) => { const d = addDays(from, w * 7 + i); return { d, inMonth: d.slice(0, 7) === ym }; }));
}

/** Per day: how many sessions, how many passed with no decision, how many are decided. */
export function dayMap(sessions, today) {
  const out = {};
  for (const s of sessions) {
    const o = (out[s.d] ||= { n: 0, late: 0, done: 0, list: [] });
    o.n++; o.list.push(s);
    if (s.status === 'done' || s.pd) o.done++; else if (s.d < today) o.late++;
  }
  return out;
}
/** The colour of a day in the calendar. */
export const dayTone = (info, d, today) => (!info ? '' : info.late ? 'late' : d === today ? 'today' : info.done === info.n ? 'done' : 'up');

/** Sessions of one day grouped by court and circuit (the way a court roll reads), each group in case order. */
export function rollGroups(sessions, cIdx = {}, title = (c) => c?.no || '') {
  const g = {};
  for (const s of sessions) { const key = `${s.court || ''}||${s.circuit || ''}`; (g[key] ||= { court: s.court || '', circuit: s.circuit || '', items: [] }).items.push({ s, c: cIdx[s.caseId] }); }
  const out = Object.values(g).sort((a, b) => (a.court + a.circuit < b.court + b.circuit ? -1 : 1));
  for (const x of out) x.items.sort((a, b) => (title(a.c) || a.s.title || '') < (title(b.c) || b.s.title || '') ? -1 : 1);
  return out;
}
/** The roll as a plain message (WhatsApp / copy). Text for a case line comes from the caller so this stays free of the UI. */
export function rollText(head, groups, line) {
  const out = [head];
  for (const g of groups) {
    out.push('', `${g.court}${g.circuit ? ` — دائرة ${g.circuit}` : ''}`);
    g.items.forEach((x, i) => out.push(`${i + 1}) ${line(x)}`));
  }
  return out.join('\n');
}

export const STATUS_ORDER = ['open', 'reserved', 'judged', 'struck', 'stopped', 'closed', 'work'];
/** Files with their status (a work is just «work») and next session, and a count per status. */
export function casesByStatus(cases, sessions, today) {
  const by = {}; for (const s of sessions) (by[s.caseId] ||= []).push(s);
  const rows = cases.map((c) => {
    const ss = by[c.id] || [];
    const next = ss.filter((s) => s.status !== 'done' && s.d >= today).sort((a, b) => (a.d < b.d ? -1 : 1))[0];
    return { c, st: c.pending ? 'pending' : c.work ? 'work' : caseStatus(c, ss), next };
  });
  const counts = { all: rows.length, pending: 0 }; for (const k of STATUS_ORDER) counts[k] = 0;
  for (const r of rows) counts[r.st]++;
  return { rows, counts };
}
export const STATUS_LABEL = { ...CASE_STATUS, work: 'أعمال إدارية', pending: 'مستنية اعتماد المكتب' };

/** Everything that happened on a case, newest first: its sessions (with what came out of them) and the notes written on the file. */
export function caseTimeline(c, sessions) {
  const ev = [
    ...sessionsOf(sessions, c.id).map((s) => ({ kind: 'session', d: s.d, s, at: 0 })),
    ...(c.log || []).map((n, i) => ({ kind: 'note', d: n.d, n, at: 1, i })),
  ];
  return ev.sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : a.at - b.at));
}

/** A work's steps: done or not, when and by whom, how (a follow-up result or a tick), and the papers each step needs. */
export function stepRows(c, sessions, L) {
  const t = workTypeOf(L, c.workType);
  const mine = sessionsOf(sessions, c.id).filter((s) => s.status === 'done').sort((a, b) => (a.d < b.d ? -1 : 1));
  return (t.steps || []).map((step) => {
    const s = mine.find((x) => x.decision === step) || (c.sx?.steps?.[step] ? { ...c.sx.steps[step], att: c.sx.steps[step].h } : null);
    const tick = (c.stepsDone || []).includes(step) ? (c.stepLog || {})[step] || {} : null;
    const done = !!s || !!tick;
    return {
      step, done, via: s ? 'follow' : tick ? 'tick' : '',
      d: s ? s.d : tick?.d || '', h: s ? s.att || s.h || '' : tick?.h || '',
      docs: (t.docs || {})[step] || [], docsDone: (c.docsDone || {})[step] || [],
    };
  });
}
/** Steps and papers as the lawyer ticks them: the new value of stepsDone / stepLog / docsDone to propose. */
export function tickStep(c, step, { d, h }) {
  const mine = c.stepsDone || [], on = mine.includes(step);
  const log = { ...(c.stepLog || {}) };
  if (on) delete log[step]; else log[step] = { d, h };
  return { stepsDone: on ? mine.filter((x) => x !== step) : [...mine, step], stepLog: log };
}
export function tickDoc(c, step, doc) {
  const all = { ...(c.docsDone || {}) }; const cur = all[step] || [];
  const next = cur.includes(doc) ? cur.filter((x) => x !== doc) : [...cur, doc];
  if (next.length) all[step] = next; else delete all[step];
  return { docsDone: all };
}

/** «step: paper، paper» lines of the work-types editor ⇄ the saved {steps, docs}. */
export const stepLines = (t) => (t.steps || []).map((s) => ((t.docs || {})[s]?.length ? `${s}: ${t.docs[s].join('، ')}` : s));
export function parseSteps(lines) {
  const steps = [], docs = {};
  for (const raw of lines) {
    const i = raw.indexOf(':'); const name = (i < 0 ? raw : raw.slice(0, i)).trim(); if (!name) continue;
    steps.push(name);
    const list = i < 0 ? [] : raw.slice(i + 1).split(/[،,]/).map((x) => x.trim()).filter(Boolean);
    if (list.length) docs[name] = list;
  }
  return { steps, docs };
}


/** What a list of files shows for one case or work: its status, the next session / follow-up (and how late), the last result and the steps. */
export function fileInfo(c, sessions, L, today) {
  const ss = sessionsOf(sessions, c.id);
  const up = ss.filter((s) => s.status !== 'done').sort((a, b) => (a.d < b.d ? -1 : 1));
  const next = up.find((s) => s.d >= today) || up[0] || null;
  const last = withSummary(c, ss).filter((s) => s.status === 'done').sort((a, b) => (a.d < b.d ? 1 : -1))[0] || null;
  const lateDays = next && next.d < today ? daysBetween(next.d, today) : 0;
  if (c.work) {
    const p = workProgress(c, ss, L);
    const st = c.pending ? 'pending' : workFinished(c, ss) ? 'wdone' : lateDays ? 'wlate' : 'wopen';
    return { c, st, next: st === 'wdone' ? null : next, last, lateDays, p };
  }
  return { c, st: c.pending ? 'pending' : caseStatus(c, ss), next, last, lateDays, p: null };
}
export const FILE_STATUS = { ...STATUS_LABEL, wopen: 'شغال', wlate: 'متابعته فاتت', wdone: 'خلص' };
export const FILE_TONE = { open: '', reserved: 'amber', judged: 'green', struck: 'red', stopped: 'red', closed: '', pending: 'amber', wopen: '', wlate: 'red', wdone: 'green', work: '' };
