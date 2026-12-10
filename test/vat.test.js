import { test, expect } from 'vitest';
import { invoiceFigures, quarterOf, quarterInfo, quarters, nextInvoiceNo, monthlyWatch, itemDate } from '../src/core/vat.js';

test('invoice figures: 10% added, withholding only when ticked', () => {
  expect(invoiceFigures({ amt: 18950 })).toEqual({ net: 18950, tax: 1895, wh: 0, due: 20845, rate: 10 });
  expect(invoiceFigures({ amt: 18950, wh: true })).toMatchObject({ wh: 947.5, due: 19897.5 });
});

test('quarters and the return due date (end of the month after)', () => {
  expect(quarterOf('2026-02-15')).toBe('2026-Q1');
  expect(quarterInfo('2026-Q1')).toMatchObject({ from: '2026-01-01', to: '2026-03-31', due: '2026-04-30' });
  expect(quarterInfo('2026-Q4')).toMatchObject({ to: '2026-12-31', due: '2027-01-31' });
  expect(quarterInfo('2026-Q2').due).toBe('2026-07-31');
});

test('returns: totals, zero quarters, late until filed', () => {
  const vat = { invoices: [{ d: '2026-01-14', amt: 1000, no: '7' }, { d: '2026-02-01', amt: 500, no: '8' }, { d: '2026-07-01', amt: 2000, no: '9' }], returns: { '2026-Q1': { filed: true, paid: 150 } } };
  const qs = quarters(vat, '2026-12-11');
  expect(qs.map((x) => x.q)).toEqual(['2026-Q4', '2026-Q3', '2026-Q2', '2026-Q1']);
  const by = Object.fromEntries(qs.map((x) => [x.q, x]));
  expect(by['2026-Q1']).toMatchObject({ net: 1500, tax: 150, level: 'done', diff: 0 });
  expect(by['2026-Q2']).toMatchObject({ zero: true, level: 'late' });
  expect(by['2026-Q3']).toMatchObject({ tax: 200, level: 'late' });
  expect(by['2026-Q4']).toMatchObject({ ended: false, level: '' });
  expect(quarters(vat, '2027-01-20').find((x) => x.q === '2026-Q4').level).toBe('amber');
  expect(quarters(vat, '2027-01-26').find((x) => x.q === '2026-Q4').level).toBe('red');
  expect(nextInvoiceNo(vat)).toBe('10');
});

test('monthly chores: due soon or passed, until marked done', () => {
  const m = { items: [{ id: 'a', name: 'فيزا', day: 26 }, { id: 'b', name: 'إيجار', day: 5 }, { id: 'c', name: 'شهر قصير', day: 31 }], done: { '2026-12': ['b'] } };
  const w = monthlyWatch(m, '2026-12-24');
  expect(w.map((x) => [x.it.id, x.ym, x.level])).toEqual([['b', '2026-11', 'late'], ['a', '2026-11', 'late'], ['c', '2026-11', 'late'], ['a', '2026-12', 'amber']]);
  expect(monthlyWatch({ ...m, start: '2026-12' }, '2026-12-24').map((x) => x.it.id)).toEqual(['a']);
  expect(itemDate({ day: 31 }, '2026-02')).toBe('2026-02-28');
});
