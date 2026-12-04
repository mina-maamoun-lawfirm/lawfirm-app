// Case cards, "what is needed from the owner" and the lawyers' workload (pure).
import { caseStatus, openDeadlines, daysBetween, addDays, withSummary } from './cases.js';
import { casesWithoutNext } from './agenda.js';

const LIVE = (s) => s.status !== 'done';
const byDate = (a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0);

/** Days ahead a session counts as "soon". */
export const SOON_DAYS = 7;
/** An open deadline with this many days (or fewer) left is urgent (red); up to AMBER_DAYS it is a warning. */
export const URGENT_DAYS = 7, AMBER_DAYS = 15;

/**
 * One case as a card: next session, last decision, what the owner still has to do (needs) and a tone for the colour strip.
 * needs: [{k, level: 'red' | 'amber', ...}] most urgent first, k is one of
 *   decision (a session passed with no decision) · deadline (appeal etc. is running) · pending (a lawyer registered the case, waiting
 *   for approval) · nolawyer · nonext (running, no coming session) · review (came from the old program with something to check).
 * tone: red / amber / soon (a session within a week) / calm / done (closed).
 */
export function caseCard(c, ss = [], today, { noNext = false } = {}) {
  ss = withSummary(c, ss);
  const status = caseStatus(c, ss);
  const next = ss.filter((s) => LIVE(s) && s.d >= today).sort(byDate)[0] || null;
  const missing = ss.filter((s) => LIVE(s) && !s.pd && s.d < today).sort(byDate);
  const last = ss.filter((s) => s.status === 'done').sort((a, b) => byDate(b, a))[0] || null;
  const deadlines = openDeadlines(ss, today);
  const closed = status === 'closed';
  const needs = [];
  for (const s of missing) needs.push({ k: 'decision', level: 'red', session: s, late: daysBetween(s.d, today) });
  for (const x of deadlines) if (x.left <= AMBER_DAYS) needs.push({ k: 'deadline', level: x.left <= URGENT_DAYS ? 'red' : 'amber', name: x.name, due: x.due, left: x.left, session: x.session });
  if (c.pending) needs.push({ k: 'pending', level: 'amber' });
  if (!closed && !c.pending && !(c.lawyers || []).length) needs.push({ k: 'nolawyer', level: 'amber' });
  if (noNext) needs.push({ k: 'nonext', level: 'amber', last });
  if (c.imp?.length) needs.push({ k: 'review', level: 'amber', notes: c.imp });
  needs.sort((a, b) => (a.level === b.level ? 0 : a.level === 'red' ? -1 : 1));
  const soon = next && daysBetween(today, next.d) <= SOON_DAYS;
  const tone = closed && !needs.length ? 'done' : needs.some((n) => n.level === 'red') ? 'red' : needs.length ? 'amber' : soon ? 'soon' : closed ? 'done' : 'calm';
  return { c, ss, status, next, last, missing, deadlines, needs, tone, soon: !!soon };
}

const RANK = { red: 0, amber: 1, soon: 2, calm: 3, done: 4 };
/** Every real case (not an administrative work) as a card, most urgent first, then by the next session's date. */
// several screens ask for the cards of the same data in the same moment: build them once
const _cards = new WeakMap();
export function caseCards(cases, sessions, today) {
  const hit = _cards.get(cases);
  if (hit && hit.sessions === sessions && hit.today === today) return hit.out;
  const out = buildCards(cases, sessions, today);
  _cards.set(cases, { sessions, today, out });
  return out;
}
function buildCards(cases, sessions, today) {
  const by = {}; for (const s of sessions) (by[s.caseId] ||= []).push(s);
  const nn = new Set(casesWithoutNext(cases, sessions, today).map((x) => x.c.id));
  return cases.filter((c) => !c.work)
    .map((c) => caseCard(c, by[c.id] || [], today, { noNext: nn.has(c.id) }))
    .sort((a, b) => RANK[a.tone] - RANK[b.tone] || (a.next?.d || '9') .localeCompare(b.next?.d || '9'));
}

/** Quick filters of the cases page. */
export const CARD_FILTERS = {
  all: () => true,
  soon: (x) => x.soon,
  decision: (x) => x.needs.some((n) => n.k === 'decision'),
  nolawyer: (x) => x.needs.some((n) => n.k === 'nolawyer'),
  nonext: (x) => x.needs.some((n) => n.k === 'nonext'),
  deadline: (x) => x.needs.some((n) => n.k === 'deadline'),
};

/**
 * Per lawyer: running cases, sessions today / this week, decisions still missing, urgent deadlines.
 * `holderIds` are the lawyers to list. `unassigned` = running cases nobody is on.
 */
export function lawyerLoad(cases, sessions, holderIds, today) {
  const cards = caseCards(cases, sessions, today);
  const end = addDays(today, SOON_DAYS - 1);
  const live = cards.filter((x) => x.status !== 'closed' && !x.c.pending);
  const rows = holderIds.map((h) => {
    const mine = live.filter((x) => (x.c.lawyers || []).includes(h));
    const sess = sessions.filter((s) => s.h === h && LIVE(s));
    return {
      h,
      cases: mine.length,
      today: sess.filter((s) => s.d === today).length,
      week: sess.filter((s) => s.d >= today && s.d <= end).length,
      missing: sess.filter((s) => !s.pd && s.d < today).length,
      deadlines: mine.reduce((n, x) => n + x.deadlines.filter((d) => d.left <= URGENT_DAYS).length, 0),
      needs: mine.filter((x) => x.needs.length).length,
    };
  });
  return { rows, unassigned: live.filter((x) => x.needs.some((n) => n.k === 'nolawyer')) };
}

/** Counters for the sessions page: sessions today / tomorrow / this week (as the agenda lists them), and decisions still missing. */
export function sessionCounts(sessions, today) {
  const n = (a, b) => sessions.filter((s) => s.d >= a && s.d <= b).length; // like the agenda: decided ones count too
  return { today: n(today, today), tomorrow: n(addDays(today, 1), addDays(today, 1)), week: n(today, addDays(today, SOON_DAYS - 1)), missing: sessions.filter((s) => LIVE(s) && !s.pd && s.d < today).length };
}
