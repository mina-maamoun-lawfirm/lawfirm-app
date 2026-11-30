import { test, expect } from 'vitest';
import { overLimit, lastStatement, unsnoozed, dayOf, nextDay, prevMonth, monthBounds } from '../src/core/monthly.js';

const lists = { officeCc: 'off', dirs: [{ id: 'c', kind: 'case' }, { id: 'd', kind: 'clientDeposit' }, { id: 'car', kind: 'carried' }],
  entities: [{ id: 'off', type: 'office' }, { id: 'A', name: 'A', type: 'company' }, { id: 'B', name: 'B', type: 'person' }, { id: 'C', name: 'C', type: 'person' }, { id: 'D', name: 'D', type: 'company' }] };
const T = { today: '2026-11-30', yearFrom: '2026-01-01' };
const lim = { company: 5000, person: 1500 };

test('a client appears once what was spent on him reaches the limit of his type', () => {
  const rows = [
    { d: '2026-10-05', dir: 'c', cc: 'A', o: 3000 }, { d: '2026-11-20', dir: 'c', cc: 'A', o: 2500 },   // 5500 ≥ 5000 company
    { d: '2026-11-02', dir: 'c', cc: 'B', o: 1400 },                                                      // person: below 1500
    { d: '2026-11-03', dir: 'c', cc: 'C', o: 1500 },                                                      // exactly the limit
    { d: '2025-12-31', dir: 'c', cc: 'D', o: 9000 },                                                      // before this year, never sent → not counted
    { d: '2026-01-01', dir: 'car', cc: 'B', o: 20000 },                                                   // carried balance is not spending
    { d: '2026-11-05', dir: 'd', cc: 'A', i: 900 },                                                       // a deposit is not spending
    { d: '2026-12-02', dir: 'c', cc: 'B', o: 9999 },                                                      // future
  ];
  const r = overLimit(rows, lists, lim, {}, T);
  expect(r.map((x) => [x.cc, x.spent])).toEqual([['A', 5500], ['C', 1500]]);
  expect(r[0]).toMatchObject({ from: '2026-01-01', last: '', limit: 5000, type: 'company' });
});

test('spending is counted from the day after the last statement; nothing carries over', () => {
  const rows = [{ d: '2026-10-05', dir: 'c', cc: 'A', o: 6000 }, { d: '2026-11-10', dir: 'c', cc: 'A', o: 1000 }];
  expect(overLimit(rows, lists, lim, { A: '2026-10-05' }, T)).toEqual([]);                       // the 6000 was in that statement
  expect(overLimit(rows, lists, lim, { A: '2026-10-04' }, T).map((x) => x.spent)).toEqual([7000]);
  expect(overLimit(rows, lists, lim, { A: '2026-10-05' }, T)).toEqual([]);
  const more = [...rows, { d: '2026-11-25', dir: 'c', cc: 'A', o: 4500 }];
  const r = overLimit(more, lists, lim, { A: '2026-10-05' }, T);
  expect(r[0]).toMatchObject({ spent: 5500, from: '2026-10-06', last: '2026-10-05' });
});

test('a type with limit 0 is off; the office itself is never listed', () => {
  const rows = [{ d: '2026-11-02', dir: 'c', cc: 'A', o: 99999 }, { d: '2026-11-02', dir: 'c', cc: 'off', o: 99999 }, { d: '2026-11-02', dir: 'c', cc: 'B', o: 99999 }];
  expect(overLimit(rows, lists, { company: 0, person: 1500 }, {}, T).map((x) => x.cc)).toEqual(['B']);
});

test('the closing balance shown is the client\'s balance in the same period', () => {
  const rows = [{ d: '2026-11-02', dir: 'd', cc: 'A', i: 2000 }, { d: '2026-11-03', dir: 'c', cc: 'A', o: 6000 }];
  expect(overLimit(rows, lists, lim, {}, T)[0].closing).toBe(-4000);
});

test('a client who paid up (or is in credit) is not listed even if a lot was spent on him', () => {
  const rows = [
    { d: '2026-11-02', dir: 'd', cc: 'A', i: 6000 }, { d: '2026-11-03', dir: 'c', cc: 'A', o: 6000 },   // spent 6000, balance exactly 0
    { d: '2026-11-02', dir: 'd', cc: 'D', i: 9000 }, { d: '2026-11-03', dir: 'c', cc: 'D', o: 6000 },   // in credit
    { d: '2026-11-03', dir: 'c', cc: 'B', o: 2000 },                                                      // owes 2000
  ];
  expect(overLimit(rows, lists, lim, {}, T).map((x) => [x.cc, x.closing])).toEqual([['B', -2000]]);
});

test('last statement: latest of the sent marks and the closed periods', () => {
  const at = (d) => Date.parse(d + 'T10:00:00');
  const marks = { '2026-10': { A: { at: at('2026-10-20') }, B: { at: at('2026-10-02') } }, '2026-11': { A: { at: at('2026-11-04') } } };
  const closings = { B: [{ to: '2026-09-30' }, { to: '2026-10-15' }], C: [{ to: '2026-08-31' }] };
  expect(lastStatement(marks, closings)).toEqual({ A: '2026-11-04', B: '2026-10-15', C: '2026-08-31' });
  expect(lastStatement({ '2026-11': { A: null } }, {})).toEqual({});
});

test('put-off lasts only until the client is sent a statement', () => {
  const list = [{ cc: 'A', from: '2026-01-01' }, { cc: 'B', from: '2026-10-06' }];
  expect(unsnoozed(list, { A: '2026-01-01', B: '2026-09-01' }).map((x) => x.cc)).toEqual(['B']);
  expect(unsnoozed(list, {}).length).toBe(2);
});

test('date helpers', () => {
  expect(nextDay('2026-12-31')).toBe('2027-01-01');
  expect(dayOf(Date.parse('2026-11-30T12:00:00'))).toBe('2026-11-30');
  expect(prevMonth('2026-01-03')).toBe('2025-12');
  expect(monthBounds('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
});
