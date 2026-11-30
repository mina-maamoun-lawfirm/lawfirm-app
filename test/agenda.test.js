import { describe, it, expect } from 'vitest';
import { sessionHolder, dayStrip, casesWithoutNext, rollRows, rollText, sortRoll, ROLL_HEAD } from '../src/core/agenda.js';

const T = '2026-11-30';
const ses = (o) => ({ id: Math.random().toString(36), caseId: 'c1', d: T, status: 'upcoming', court: 'محكمة مصر الجديدة', ...o });

describe('dayStrip', () => {
  it('gives the days in order with counts; a past day with an undecided session is marked', () => {
    const s = [ses({ d: '2026-11-29', status: 'upcoming' }), ses({ d: '2026-11-30' }), ses({ d: '2026-11-30' }), ses({ d: '2026-12-01', status: 'done' }), ses({ d: '2026-12-09' })];
    const w = dayStrip(s, '2026-11-27', 8, () => true, T);
    expect(w.map((x) => x.d)).toEqual(['2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']);
    expect(w.map((x) => x.n)).toEqual([0, 0, 1, 2, 1, 0, 0, 0]);
    expect(w[2].miss).toBe(true); expect(w[3].miss).toBe(false); expect(w[4].miss).toBe(false);
  });
  it('counts only what the filter keeps', () => {
    const s = [ses({ h: 'a' }), ses({ h: 'b' })];
    expect(dayStrip(s, T, 1, (x) => x.h === 'a', T)[0].n).toBe(1);
  });
});

describe('casesWithoutNext', () => {
  const done = (o) => ses({ status: 'done', decision: 'تأجيل للمذكرات', ...o });
  const cases = [{ id: 'c1' }, { id: 'c2' }, { id: 'c3', closed: true }, { id: 'c4', work: true }, { id: 'c5' }, { id: 'c6' }, { id: 'c7' }, { id: 'c8', pending: true }];
  const sessions = [
    done({ caseId: 'c1', d: '2026-10-01' }),                                         // running, nothing coming: listed
    done({ caseId: 'c2', d: '2026-09-01' }), ses({ caseId: 'c2', d: '2026-12-10' }), // has a coming session: not listed
    done({ caseId: 'c5', d: '2026-10-05' }), ses({ caseId: 'c5', d: '2026-11-20' }), // a session passed with no decision: not listed
    done({ caseId: 'c6', d: '2026-08-01', decision: 'حكم', deadline: { type: 'app', name: 'استئناف', from: '2026-08-01', due: '2026-09-10' } }), // deadline open: not listed
  ];
  it('lists running cases with nothing coming, no case that is closed, administrative, pending, or already followed elsewhere', () => {
    const r = casesWithoutNext(cases, sessions, T);
    expect(r.map((x) => x.c.id)).toEqual(['c7', 'c1']);
  });
  it('puts the case that was never heard first, then the oldest last session', () => {
    const r = casesWithoutNext(cases, sessions, T);
    expect(r[0].last).toBeNull(); expect(r[1].last.d).toBe('2026-10-01');
  });
  it('a case that was struck off still needs a look', () => {
    const r = casesWithoutNext([{ id: 'x' }], [done({ caseId: 'x', decision: 'شطب' })], T);
    expect(r).toHaveLength(1); expect(r[0].status).toBe('struck');
  });
});

describe('roll rows and text', () => {
  const ctx = {
    cIdx: { c1: { id: 'c1', no: '35', year: '2026', kind: 'مدني', cc: 'e1', opponent: 'شركة ميمكو', circuit: '٢' }, c2: { id: 'c2', no: '9', year: '2025', kind: 'عمال', cc: 'e2', opponent: 'خصم' } },
    ent: { e1: { name: 'شركة بليكونى' }, e2: { name: 'أحمد' } }, hol: { h1: { name: 'جورج' } },
    prevOf: (s) => (s.prev ? { decision: s.prev, note: '' } : null),
  };
  const items = [ses({ id: 'b', caseId: 'c2', court: 'محكمة شمال القاهرة', circuit: '10', h: 'h1', prev: 'تأجيل للإعلان' }), ses({ id: 'a', caseId: 'c1', court: 'محكمة شمال القاهرة', circuit: '٢', h: 'h1' }), ses({ id: 'z', caseId: 'c1', court: 'محكمة الخانكة', circuit: '٥' })];
  it('orders by court then circuit as numbers and fills every column', () => {
    expect(sortRoll(items).map((s) => s.id)).toEqual(['z', 'a', 'b']);
    const r = rollRows(items, ctx);
    expect(r[0]).toEqual(ROLL_HEAD);
    expect(r[2]).toEqual([T, 'محكمة شمال القاهرة', '٢', '35 لسنة 2026 مدني', 'شركة بليكونى', 'شركة ميمكو', 'أول جلسة', 'جورج']);
    expect(r[3][6]).toBe('تأجيل للإعلان');
  });
  it('makes a WhatsApp message grouped by court with the count', () => {
    const t = rollText('الاتنين ٣٠/١١/٢٠٢٦', items, ctx, 'مكتب');
    expect(t.split('\n')[0]).toBe('*رول جلسات الاتنين ٣٠/١١/٢٠٢٦*');
    expect(t).toContain('*محكمة الخانكة*'); expect(t).toContain('*محكمة شمال القاهرة*');
    expect(t).toContain('1) دائرة ٥ — 35 لسنة 2026 مدني'); expect(t).toContain('   شركة بليكونى ضد شركة ميمكو'); expect(t).toContain('   المحامي: جورج');
    expect(t.endsWith('الإجمالي: 3 جلسة')).toBe(true);
  });
});

describe('sessionHolder', () => {
  it('gives a session with no lawyer to the case\'s first lawyer', () => {
    expect(sessionHolder({ h: '' }, ['a', 'b'])).toBe('a');
    expect(sessionHolder({}, ['a'])).toBe('a');
  });
  it('keeps the lawyer if he is still on the case, moves it if he left', () => {
    expect(sessionHolder({ h: 'b' }, ['a', 'b'])).toBe('b');
    expect(sessionHolder({ h: 'z' }, ['a', 'b'])).toBe('a');
  });
  it('leaves it alone when the case has no lawyers', () => {
    expect(sessionHolder({ h: 'z' }, [])).toBe('z'); expect(sessionHolder({ h: '' }, [])).toBe('');
  });
});
