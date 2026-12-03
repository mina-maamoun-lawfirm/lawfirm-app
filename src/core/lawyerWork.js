// A lawyer's administrative works (what is open, what is late) and his monthly work report.
// Pure: gets the lists, returns numbers and lists; the screens only draw them.
import { WORK_DONE, daysBetween, missingDecisions } from './cases.js';
import { attendanceMonth, expenseInfoOf, DEFAULT_WORKDAYS } from './payroll.js';
import { addMonths } from './recurring.js';

const inMonth = (d, ym) => typeof d === 'string' && d.startsWith(ym);
const tsMonth = (ts) => (ts ? new Date(ts).toLocaleDateString('en-CA').slice(0, 7) : '');
const sessionsOf = (sessions, id) => sessions.filter((s) => s.caseId === id);

/** His works are the ones he is assigned to; a work he filed that the office has not approved yet is listed too (flagged `pending`). */
/** Works of one lawyer, or every work of the office when no lawyer is given. */
export const myWorks = (cases, h) => cases.filter((c) => c.work && (!h || (c.lawyers || []).includes(h)));

/** A work is finished when it was closed, or its last result is «انتهى العمل» with nothing after it. */
export function workFinished(c, ss) {
  if (c.closed) return true;
  const done = ss.filter((s) => s.status === 'done').sort((a, b) => (a.d < b.d ? 1 : -1));
  const up = ss.filter((s) => s.status !== 'done');
  return !!done[0] && done[0].decision === WORK_DONE && !up.length;
}

/**
 * The state of each of his works: late (a follow-up date passed with no result) · soon (a follow-up in the next `soon` days) · open · pending (waiting for the office) · done.
 * Sorted: late first (the oldest follow-up first), then soon, open, pending, done.
 * @returns {{c, state: string, next: string, lateDays: number}[]}
 */
export function worksWatch(cases, sessions, h, today, soon = 3) {
  const RANK = { late: 0, soon: 1, open: 2, pending: 3, done: 4 };
  const rows = myWorks(cases, h).map((c) => {
    const ss = sessionsOf(sessions, c.id);
    if (c.pending) return { c, state: 'pending', next: '', lateDays: 0 };
    if (workFinished(c, ss)) return { c, state: 'done', next: '', lateDays: 0 };
    const up = ss.filter((s) => s.status !== 'done').sort((a, b) => (a.d < b.d ? -1 : 1))[0];
    const next = up?.d || '';
    const lateDays = next && next < today ? daysBetween(next, today) : 0;
    const state = lateDays > 0 ? 'late' : next && daysBetween(today, next) <= soon ? 'soon' : 'open';
    return { c, state, next, lateDays };
  });
  rows.sort((a, b) => RANK[a.state] - RANK[b.state] || (a.next || '9').localeCompare(b.next || '9'));
  return rows;
}

/** The month before `ym`. */
export const prevMonth = (ym) => addMonths(ym, -1);

/**
 * His report for one month.
 *  sessions: those of his that fall in the month — how many, how many have a decision, which decisions, how many are missing
 *  works: opened in the month, finished in the month (a «انتهى العمل» result or the closing date), open now, late now, follow-ups he did
 *  money: custody he received, what he spent, expense requests approved / rejected / waiting
 *  attendance: days present, on leave, absent, not recorded
 */
export function lawyerReport({ h, ym, today, cases = [], sessions = [], reqs = [], rows = [], checks = [], fixes = [], leaves = [], workDays = DEFAULT_WORKDAYS, holidays = [] }) {
  const mine = sessions.filter((s) => s.h === h);
  const byCase = Object.fromEntries(cases.map((c) => [c.id, c]));
  const caseSess = mine.filter((s) => !byCase[s.caseId]?.work);
  const workSess = mine.filter((s) => byCase[s.caseId]?.work);
  const inM = caseSess.filter((s) => inMonth(s.d, ym));
  const done = inM.filter((s) => s.status === 'done');
  const dec = {};
  for (const s of done) { const k = s.decision || 'من غير قرار'; dec[k] = (dec[k] || 0) + 1; }
  const decisions = Object.entries(dec).sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n }));
  const missing = missingDecisions(inM.filter((s) => s.d < today), today).length;

  const ws = myWorks(cases, h).filter((c) => !c.pending);
  const watch = worksWatch(cases, sessions, h, today);
  const finishedIn = ws.filter((c) => {
    const ss = sessionsOf(sessions, c.id);
    return ss.some((s) => s.status === 'done' && s.decision === WORK_DONE && inMonth(s.d, ym)) || (c.closed && inMonth(c.closedAt ? tsMonth(c.closedAt) : '', ym));
  });
  const followDone = workSess.filter((s) => s.status === 'done' && inMonth(s.d, ym)).length;

  const mr = rows.filter((x) => inMonth(x.d, ym));
  const q = reqs.filter((r) => r.type === 'exp' && inMonth(r.d, ym));
  const ok = q.filter((r) => r.status === 'approved' || r.status === 'paid').length, rej = q.filter((r) => r.status === 'rejected').length, wait = q.filter((r) => r.status === 'pending').length;
  const fx = Object.assign({}, ...fixes.map((f) => ((f.id || '').endsWith(ym) ? f.days || {} : {}))); // monthly documents {id: «uid_YYYY-MM», days: {date: {st}}}
  const att = attendanceMonth({ ym, checks, fixes: fx, leaves: leaves.filter((l) => l.status === 'approved'), today, workDays, expenseDays: expenseInfoOf(reqs, h, rows), holidays });

  return {
    ym,
    sessions: { total: inM.length, done: done.length, missing, decisions, upcoming: inM.filter((s) => s.d >= today && s.status !== 'done').length },
    works: { opened: ws.filter((c) => tsMonth(c.ts) === ym).length, finished: finishedIn.length, follows: followDone, open: watch.filter((x) => ['open', 'soon', 'late'].includes(x.state)).length, late: watch.filter((x) => x.state === 'late').length, waiting: watch.filter((x) => x.state === 'pending').length },
    money: { got: mr.reduce((a, x) => a + (+x.i || 0), 0), spent: mr.reduce((a, x) => a + (+x.o || 0), 0), ok, rej, wait, rate: ok + rej ? Math.round((ok / (ok + rej)) * 100) : null },
    attendance: { present: att.present, leave: att.leave, absent: att.absent, missing: att.missing, holiday: att.holiday },
  };
}
