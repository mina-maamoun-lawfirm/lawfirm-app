import { test, expect } from 'vitest';
import { monthlyCandidates, prevMonth } from '../src/core/monthly.js';
test('monthly candidates by spend or owed balance', () => {
  const lists = { officeCc: 'off', dirs: [{ id: 'c', kind: 'case' }, { id: 'd', kind: 'clientDeposit' }, { id: 'car', kind: 'carried' }],
    entities: [{ id: 'off', type: 'office' }, { id: 'A', name: 'A', type: 'company' }, { id: 'B', name: 'B', type: 'person' }, { id: 'C', name: 'C', type: 'person' }, { id: 'D', name: 'D', type: 'company' }] };
  const rows = [
    { d: '2026-10-05', dir: 'c', cc: 'A', o: 6000 }, { d: '2026-10-06', dir: 'd', cc: 'A', i: 9000 },   // spent 6000 ≥ 5000
    { d: '2026-01-01', dir: 'car', cc: 'B', o: 20000 },                                                     // owes 20000, nothing this month
    { d: '2026-10-10', dir: 'c', cc: 'C', o: 200 },                                                         // small
    { d: '2026-11-02', dir: 'c', cc: 'D', o: 9000 },                                                        // next month
  ];
  const c = monthlyCandidates(rows, lists, '2026-10', { company: 5000, person: 1500 });
  expect(c.map((x) => [x.cc, x.why.join()])).toEqual([['B', 'owed'], ['A', 'spent']]);
  expect(c.find((x) => x.cc === 'B').st.opening).toBe(-20000);
  expect(monthlyCandidates(rows, lists, '2026-10', { company: 5000, person: 0 }).map((x) => x.cc)).toEqual(['A']);
  expect(prevMonth('2026-01-03')).toBe('2025-12');
});
