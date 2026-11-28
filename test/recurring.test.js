import { test, expect } from 'vitest';
import { addMonths, dayIn, billPeriods, billAlerts, subPeriods, profitability, periodLabel } from '../src/core/recurring.js';
test('month math', () => {
  expect(addMonths('2026-11', 3)).toBe('2027-02'); expect(addMonths('2026-01', -1)).toBe('2025-12');
  expect(dayIn('2026-02', 31)).toBe('2026-02-28'); expect(periodLabel('2026-11', 3)).toBe('نوفمبر 2026 – يناير 2027');
});
test('quarterly bill periods and alerts', () => {
  const b = { id: 'b', start: '2026-03', every: 3, dueDay: 10, paid: { '2026-03': 'r1', '2026-06': 'r2' } };
  const p = billPeriods(b, '2026-11-28');
  expect(p.map((x) => x.ym)).toEqual(['2026-03', '2026-06', '2026-09', '2026-12']);
  const a = billAlerts([b], '2026-11-28', 3);
  expect(a.map((x) => [x.ym, x.overdue])).toEqual([['2026-09', true]]);
  expect(billAlerts([b], '2026-12-08', 3).map((x) => x.ym)).toEqual(['2026-09', '2026-12']);
  expect(billAlerts([{ ...b, off: true }], '2026-12-08')).toEqual([]);
});
test('subscriptions: prepaid quarterly vs postpaid monthly', () => {
  const pre = subPeriods({ type: 'sub', monthly: 4000, every: 3, mode: 'pre', start: '2026-07', dueDay: 1 }, '2026-11-28');
  expect(pre.map((x) => [x.d, x.amt])).toEqual([['2026-07-01', 12000], ['2026-10-01', 12000], ['2027-01-01', 12000]]);
  const post = subPeriods({ type: 'sub', monthly: 3000, every: 1, mode: 'post', start: '2026-10', dueDay: 5 }, '2026-11-28');
  expect(post.map((x) => x.d)).toEqual(['2026-11-05', '2026-12-05']);
  expect(subPeriods({ monthly: 1, every: 1, mode: 'pre', start: '2026-01', end: '2026-02', dueDay: 1 }, '2026-11-28').length).toBe(2);
});
test('profitability with overhead by fee share', () => {
  const lists = { officeCc: 'off', entities: [{ id: 'off', type: 'office' }, { id: 'a', name: 'A', type: 'company' }, { id: 'b', name: 'B', type: 'person' }],
    dirs: [{ id: 'case', kind: 'case' }, { id: 'ex', kind: 'expense' }, { id: 'dep', kind: 'clientDeposit' }, { id: 'car', kind: 'carried' }] };
  const rows = [
    { d: '2026-02-01', dir: 'case', cc: 'a', o: 3000 }, { d: '2026-02-01', dir: 'dep', cc: 'a', i: 1000 },
    { d: '2026-03-01', dir: 'case', cc: 'b', o: 500 }, { d: '2026-03-01', dir: 'dep', cc: 'b', i: 2000 },
    { d: '2026-01-01', dir: 'car', cc: 'a', o: 99999 }, { d: '2026-04-01', dir: 'ex', cc: 'off', o: 4000 }, { d: '2025-04-01', dir: 'ex', cc: 'off', o: 7777 },
  ];
  const fees = [{ cc: 'a', pays: [{ d: '2026-05-01', amt: 30000 }] }, { cc: 'b', pays: [{ d: '2026-05-01', amt: 10000 }] }];
  const p = profitability({ rows, fees, lists, from: '2026-01-01', to: '2026-12-31' });
  expect(p.overhead).toBe(4000);
  const A = p.list.find((x) => x.cc === 'a'), B = p.list.find((x) => x.cc === 'b');
  expect(A).toMatchObject({ uncovered: 2000, direct: 28000, overhead: 3000, net: 25000 });
  expect(B).toMatchObject({ uncovered: 0, direct: 10000, overhead: 1000, net: 9000 });
});
