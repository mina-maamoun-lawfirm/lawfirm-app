import { test, expect } from 'vitest';
import { caseCard, caseCards, lawyerLoad, sessionCounts, CARD_FILTERS } from '../src/core/casecards.js';

const T = '2026-12-02';
const C = (id, extra = {}) => ({ id, no: id, year: '2026', kind: 'مدني', lawyers: ['h2'], ...extra });
const S = (id, caseId, d, extra = {}) => ({ id, caseId, d, h: 'h2', status: 'upcoming', ...extra });

test('a card shows the next session, the last decision and the most urgent need', () => {
  const ss = [S('a', 'k1', '2026-11-20', { status: 'done', decision: 'تأجيل للمذكرات' }), S('b', 'k1', '2026-12-05')];
  const x = caseCard(C('k1'), ss, T);
  expect(x.next.id).toBe('b'); expect(x.last.decision).toBe('تأجيل للمذكرات'); expect(x.needs).toEqual([]);
  expect(x.tone).toBe('soon'); expect(x.soon).toBe(true);
  expect(caseCard(C('k1'), [S('b', 'k1', '2026-12-20')], T).tone).toBe('calm');
});

test('a session that passed without a decision is red; a decision already sent for approval is not missing', () => {
  const x = caseCard(C('k1'), [S('a', 'k1', '2026-11-28')], T);
  expect(x.tone).toBe('red'); expect(x.needs[0]).toMatchObject({ k: 'decision', level: 'red', late: 4 });
  expect(caseCard(C('k1'), [S('a', 'k1', '2026-11-28', { pd: { dec: 'x' } })], T).needs.some((n) => n.k === 'decision')).toBe(false);
});

test('deadlines: urgent within 7 days (red), warning within 15 (amber), later ones are not a need', () => {
  const dl = (due, done = false) => [S('a', 'k1', '2026-10-30', { status: 'done', decision: 'حكم', deadline: { name: 'استئناف', due, done } })];
  expect(caseCard(C('k1'), dl('2026-12-06'), T).needs[0]).toMatchObject({ k: 'deadline', level: 'red', left: 4 });
  expect(caseCard(C('k1'), dl('2026-12-14'), T).needs[0]).toMatchObject({ k: 'deadline', level: 'amber', left: 12 });
  expect(caseCard(C('k1'), dl('2027-01-20'), T).needs.some((n) => n.k === 'deadline')).toBe(false);
  expect(caseCard(C('k1'), dl('2026-12-01'), T).needs[0]).toMatchObject({ level: 'red', left: -1 }); // already passed
  expect(caseCard(C('k1'), dl('2026-12-04', true), T).needs.some((n) => n.k === 'deadline')).toBe(false); // marked done
});

test('no lawyer, no coming session, awaiting approval and imported-to-review each become a need', () => {
  expect(caseCard(C('k1', { lawyers: [] }), [S('a', 'k1', '2026-12-20')], T).needs.map((n) => n.k)).toEqual(['nolawyer']);
  expect(caseCard(C('k1'), [], T, { noNext: true }).needs.map((n) => n.k)).toEqual(['nonext']);
  expect(caseCard(C('k1', { pending: true, lawyers: [] }), [], T).needs.map((n) => n.k)).toEqual(['pending']); // a pending case is not "without lawyer"
  expect(caseCard(C('k1', { imp: ['اسم المحكمة'] }), [S('a', 'k1', '2026-12-20')], T).needs[0]).toMatchObject({ k: 'review', level: 'amber' });
  expect(caseCard(C('k1', { closed: true }), [], T).tone).toBe('done');
});

test('cards are ordered by urgency, then by the next session; work items are left out', () => {
  const cases = [C('calm'), C('red'), C('soon'), C('amber', { lawyers: [] }), C('w', { work: true })];
  const sessions = [S('1', 'calm', '2026-12-30'), S('2', 'red', '2026-11-25'), S('3', 'soon', '2026-12-03'), S('4', 'amber', '2026-12-04')];
  const list = caseCards(cases, sessions, T);
  expect(list.map((x) => x.c.id)).toEqual(['red', 'amber', 'soon', 'calm']);
  expect(list.filter(CARD_FILTERS.decision).map((x) => x.c.id)).toEqual(['red']);
  expect(list.filter(CARD_FILTERS.nolawyer).map((x) => x.c.id)).toEqual(['amber']);
  expect(list.filter(CARD_FILTERS.soon).map((x) => x.c.id)).toEqual(['amber', 'soon']); // the list order is by urgency
});

test('a running case with nothing coming is flagged "nonext" like the dashboard counts it', () => {
  const cases = [C('a'), C('b')];
  const sessions = [S('1', 'a', '2026-11-20', { status: 'done', decision: 'تأجيل للمذكرات' }), S('2', 'b', '2026-12-09')];
  const list = caseCards(cases, sessions, T);
  expect(list.filter(CARD_FILTERS.nonext).map((x) => x.c.id)).toEqual(['a']);
});

test('workload per lawyer and the cases nobody is on', () => {
  const cases = [C('a', { lawyers: ['h2'] }), C('b', { lawyers: ['h2', 'h3'] }), C('c', { lawyers: ['h3'] }), C('d', { lawyers: [] }), C('e', { lawyers: ['h2'], closed: true })];
  const sessions = [
    S('1', 'a', '2026-12-02'), S('2', 'a', '2026-12-04'), S('3', 'a', '2026-12-20'),      // today, this week, later
    S('4', 'b', '2026-11-29'),                                                              // h2: decision missing
    S('5', 'c', '2026-12-03', { h: 'h3' }),
    S('6', 'b', '2026-11-01', { status: 'done', decision: 'حكم', deadline: { name: 'استئناف', due: '2026-12-05', done: false } }),
  ];
  const { rows, unassigned } = lawyerLoad(cases, sessions, ['h2', 'h3', 'h4'], T);
  const r = Object.fromEntries(rows.map((x) => [x.h, x]));
  expect(r.h2).toMatchObject({ cases: 2, today: 1, week: 1 + 1, missing: 1, deadlines: 1 }); // closed case 'e' not counted; b's deadline is urgent
  expect(r.h3).toMatchObject({ cases: 2, today: 0, week: 1, missing: 0, deadlines: 1 });
  expect(r.h4).toMatchObject({ cases: 0, today: 0, week: 0, missing: 0 });
  expect(unassigned.map((x) => x.c.id)).toEqual(['d']);
});

test('session counters follow the agenda: decided sessions count, decisions missing are separate', () => {
  const sessions = [S('1', 'a', T), S('2', 'a', T, { status: 'done' }), S('3', 'b', '2026-12-03'), S('4', 'c', '2026-12-08'), S('5', 'd', '2026-11-30'), S('6', 'e', '2026-11-30', { pd: {} })];
  expect(sessionCounts(sessions, T)).toEqual({ today: 2, tomorrow: 1, week: 4, missing: 1 }) // week = today … +6 days;
});
