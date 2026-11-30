import { describe, it, expect } from 'vitest';
import { flowDays, flowToday, recentRows, needsLink, liquidity, shift } from '../src/core/dash.js';

const kinds = { dep: 'clientDeposit', own: 'ownerDeposit', cus: 'lawyerCustody', cas: 'case', exp: 'expense', out: 'cashOut' };
const row = (o) => ({ id: Math.random().toString(36), d: '2026-11-30', dir: 'exp', cc: 'office', h: 'h1', ...o });

describe('flow', () => {
  it('counts only real money in as received, and every «منصرف» as spent', () => {
    const rows = [row({ dir: 'dep', i: 1000, h: 'T' }), row({ dir: 'own', i: 500 }), row({ dir: 'cus', i: 300 }), row({ dir: 'out', i: 200 }), row({ dir: 'cas', o: 120 }), row({ o: 80 })];
    expect(flowToday(rows, kinds, '2026-11-30')).toMatchObject({ in: 1500, out: 200, net: 1300 });
  });
  it('gives a fixed window of days, oldest first, with empty days kept', () => {
    const rows = [row({ d: '2026-11-24', o: 10 }), row({ d: '2026-11-30', o: 5 }), row({ d: '2026-11-23', o: 99 }), row({ d: '2026-12-01', o: 77 })];
    const w = flowDays(rows, kinds, '2026-11-30', 7);
    expect(w.map((x) => x.d)).toEqual(['2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30']);
    expect(w.map((x) => x.out)).toEqual([10, 0, 0, 0, 0, 0, 5]);
  });
  it('shift crosses month and year ends', () => { expect(shift('2026-01-02', -3)).toBe('2025-12-30'); expect(shift('2026-02-27', 3)).toBe('2026-03-02'); });
});

describe('recentRows', () => {
  it('returns the newest k rows newest first, ties broken by time stamp', () => {
    const rows = [row({ id: 'a', d: '2026-11-01', ts: 1 }), row({ id: 'b', d: '2026-11-30', ts: 5 }), row({ id: 'c', d: '2026-11-30', ts: 9 }), row({ id: 'd', d: '2026-10-01', ts: 3 }), row({ id: 'e', d: '2026-11-15', ts: 2 })];
    expect(recentRows(rows, 3).map((x) => x.id)).toEqual(['c', 'b', 'e']);
    expect(recentRows(rows, 10).map((x) => x.id)).toEqual(['c', 'b', 'e', 'a', 'd']);
    expect(recentRows([], 3)).toEqual([]);
  });
});

describe('needsLink', () => {
  const ctx = { kinds, ent: { c1: { id: 'c1' }, office: { id: 'office' } }, officeCc: 'office' };
  it('flags expenses without a cost centre, with a deleted one, or a case expense charged to the office', () => {
    expect(needsLink(row({ dir: 'cas', cc: '', o: 10 }), ctx)).toBe(true);
    expect(needsLink(row({ dir: 'cas', cc: 'gone', o: 10 }), ctx)).toBe(true);
    expect(needsLink(row({ dir: 'cas', cc: 'office', o: 10 }), ctx)).toBe(true);
  });
  it('leaves normal rows alone', () => {
    expect(needsLink(row({ dir: 'cas', cc: 'c1', o: 10 }), ctx)).toBe(false);
    expect(needsLink(row({ dir: 'exp', cc: 'office', o: 10 }), ctx)).toBe(false);
    expect(needsLink(row({ dir: 'dep', cc: '', i: 10 }), ctx)).toBe(false);
  });
});

describe('liquidity', () => {
  it('treasury plus instalments due minus fixed bills due; bills without an amount are counted, not guessed', () => {
    const l = liquidity({ treasury: 10000, fees: [{ inst: { amt: 3000 } }, { inst: { amt: 1500.5 } }], bills: [{ bill: { amt: 4000 } }, { bill: {} }] });
    expect(l).toMatchObject({ feeIn: 4500.5, feeN: 2, billOut: 4000, billN: 2, billUnknown: 1, after: 10500.5 });
  });
  it('works with nothing due', () => { expect(liquidity({ treasury: 250 }).after).toBe(250); });
});
