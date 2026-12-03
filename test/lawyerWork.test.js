import { describe, it, expect } from 'vitest';
import { myWorks, workFinished, worksWatch, lawyerReport, prevMonth } from '../src/core/lawyerWork.js';
import { applyChanges } from '../src/core/edits.js';
import { WORK_DONE } from '../src/core/cases.js';

const T = '2026-12-10';
const w = (id, o = {}) => ({ id, work: true, workType: 'تأسيس شركة', subject: id, lawyers: ['h2'], ts: Date.parse('2026-11-05T10:00:00Z'), ...o });
const s = (id, caseId, d, o = {}) => ({ id, caseId, d, h: 'h2', status: 'upcoming', ...o });

describe('a lawyer\'s works', () => {
  it('are the ones he is assigned to', () => {
    expect(myWorks([w('a'), w('b', { lawyers: ['h3'] }), { id: 'k', lawyers: ['h2'] }], 'h2').map((c) => c.id)).toEqual(['a']);
  });

  it('is finished when closed, or when the last result is «انتهى العمل» with nothing after it', () => {
    expect(workFinished(w('a', { closed: true }), [])).toBe(true);
    expect(workFinished(w('a'), [s('1', 'a', '2026-12-01', { status: 'done', decision: WORK_DONE })])).toBe(true);
    expect(workFinished(w('a'), [s('1', 'a', '2026-12-01', { status: 'done', decision: WORK_DONE }), s('2', 'a', '2026-12-20')])).toBe(false);
    expect(workFinished(w('a'), [s('1', 'a', '2026-12-01', { status: 'done', decision: 'متابعة' })])).toBe(false);
  });

  it('shows late first (follow-up date passed), then soon, open, waiting for the office, done', () => {
    const cases = [w('open'), w('late'), w('soon'), w('wait', { pending: true }), w('done', { closed: true }), w('none')];
    const sessions = [s('1', 'open', '2026-12-30'), s('2', 'late', '2026-12-04'), s('3', 'soon', '2026-12-12')];
    const r = worksWatch(cases, sessions, 'h2', T);
    expect(r.map((x) => [x.c.id, x.state])).toEqual([['late', 'late'], ['soon', 'soon'], ['open', 'open'], ['none', 'open'], ['wait', 'pending'], ['done', 'done']]);
    expect(r[0]).toMatchObject({ lateDays: 6, next: '2026-12-04' });
  });

  it('with no lawyer given, lists every work of the office (his own and his colleagues\')', () => {
    const cases = [w('a'), w('b', { lawyers: ['h9'] }), w('c', { lawyers: [] }), { id: 'k', lawyers: ['h2'] }];
    expect(worksWatch(cases, [], 'h2', T).map((x) => x.c.id)).toEqual(['a']);
    expect(worksWatch(cases, [], null, T).map((x) => x.c.id).sort()).toEqual(['a', 'b', 'c']);
  });
});

describe('closing time', () => {
  it('is stamped when a close proposal is applied, and removed when reopened', () => {
    const a = applyChanges({ id: 'a', closed: false }, { closed: true });
    expect(a.closed).toBe(true); expect(typeof a.closedAt).toBe('number');
    const b = applyChanges(a, { closed: false });
    expect(b.closed).toBe(false); expect(b).not.toHaveProperty('closedAt');
    expect(applyChanges({ id: 'a', closed: true, closedAt: 5 }, { notes: 'x' }).closedAt).toBe(5);
  });
});

describe('the monthly report', () => {
  const cases = [
    { id: 'k1', no: '1', year: '2026', lawyers: ['h2'] }, { id: 'k2', no: '2', year: '2026', lawyers: ['h2'] },
    w('w1', { ts: Date.parse('2026-12-02T10:00:00Z') }),            // opened this month
    w('w2', { closed: true, closedAt: Date.parse('2026-12-05T10:00:00Z') }), // closed this month
    w('w3', { ts: Date.parse('2026-10-01T10:00:00Z') }),             // late
    w('w4', { ts: Date.parse('2026-10-01T10:00:00Z') }),             // finished by a result
    w('w5', { pending: true }),
  ];
  const sessions = [
    s('a', 'k1', '2026-12-02', { status: 'done', decision: 'تأجيل للمذكرات' }), s('b', 'k1', '2026-12-04', { status: 'done', decision: 'تأجيل للمذكرات' }), s('c', 'k2', '2026-12-08', { status: 'done', decision: 'حكم' }),
    s('d', 'k2', '2026-12-09'),                       // passed, no decision
    s('e', 'k2', '2026-12-20'),                       // still ahead
    s('f', 'k1', '2026-11-20', { status: 'done', decision: 'حكم' }), // last month
    s('g', 'k1', '2026-12-03', { status: 'done', decision: 'حكم', h: 'h3' }), // someone else's
    s('w3a', 'w3', '2026-12-01'),                      // late follow-up
    s('w4a', 'w4', '2026-12-06', { status: 'done', decision: WORK_DONE }),
    s('w1a', 'w1', '2026-12-07', { status: 'done', decision: 'متابعة' }),
  ];
  const rows = [{ d: '2026-12-01', i: 1000, o: 0 }, { d: '2026-12-05', i: 0, o: 150 }, { d: '2026-12-06', i: 0, o: 50 }, { d: '2026-11-30', i: 0, o: 999 }];
  const reqs = [{ type: 'exp', h: 'h2', d: '2026-12-05', status: 'approved' }, { type: 'exp', h: 'h2', d: '2026-12-06', status: 'rejected' }, { type: 'exp', h: 'h2', d: '2026-12-08', status: 'pending' }, { type: 'exp', h: 'h2', d: '2026-11-08', status: 'approved' }];
  const checks = ['2026-12-01', '2026-12-02', '2026-12-03'].map((d) => ({ d, at: 1, place: 'office' }));
  const r = lawyerReport({ h: 'h2', ym: '2026-12', today: T, cases, sessions, reqs, rows, checks, fixes: [], leaves: [], workDays: [0, 1, 2, 3, 4], holidays: [] });

  it('counts his sessions of the month, their decisions and the ones with no decision', () => {
    expect(r.sessions).toMatchObject({ total: 5, done: 3, missing: 1, upcoming: 1 });
    expect(r.sessions.decisions).toEqual([{ name: 'تأجيل للمذكرات', n: 2 }, { name: 'حكم', n: 1 }]);
  });

  it('counts works opened, finished (by closing or by a result), follow-ups done, and what is open or late now', () => {
    expect(r.works).toMatchObject({ opened: 1, finished: 2, follows: 2, late: 1, waiting: 1 });
    expect(r.works.open).toBe(2); // w1 (no follow-up date) and w3 (late); w2, w4 finished
  });

  it('adds up the money of the month and the share of expenses approved', () => {
    expect(r.money).toMatchObject({ got: 1000, spent: 200, ok: 1, rej: 1, wait: 1, rate: 50 });
  });

  it('counts the days he was there', () => {
    expect(r.attendance.present).toBeGreaterThanOrEqual(3);
    expect(r.ym).toBe('2026-12');
  });

  it('a month with nothing in it gives zeros, and no approval rate', () => {
    const z = lawyerReport({ h: 'h9', ym: '2026-12', today: T, cases: [], sessions: [], reqs: [], rows: [], checks: [], fixes: [], leaves: [] });
    expect(z.sessions).toMatchObject({ total: 0, done: 0, missing: 0 });
    expect(z.money).toMatchObject({ got: 0, spent: 0, rate: null });
  });

  it('the month before', () => { expect(prevMonth('2026-01')).toBe('2025-12'); expect(prevMonth('2026-12')).toBe('2026-11'); });
});
