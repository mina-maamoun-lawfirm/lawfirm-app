import { test, expect } from 'vitest';
import { travelTopUp, defaultTravel } from '../src/core/lists.js';
const lists = {
  entities: [{ id: 'e1', name: 'المكتب', type: 'office' }, { id: 'e2', name: 'موكل', type: 'person' }, { id: 'e3', name: 'شركة', type: 'company' }],
  dirs: [{ id: 'd1', name: 'قضايا أشخاص', kind: 'case' }, { id: 'd2', name: 'مصروفات تشغيل', kind: 'expense' }],
  anas: [{ id: 'a1', name: 'سفر واقامة وانتقالات' }, { id: 'a2', name: 'رسوم' }],
  holders: [{ id: 'treasury', name: 'خزنة' }, { id: 'h1', name: 'مينا مأمون جرجس' }, { id: 'h2', name: 'محامي' }],
};
const tr = { ...defaultTravel(lists), min: 100 };
test('defaults pick transport item and Mina', () => { expect(tr.ana).toBe('a1'); expect(tr.holder).toBe('h1'); });
test('tops up a client transport below the minimum', () => {
  const t = travelTopUp({ id: 'r1', d: '2026-11-20', dir: 'd1', ana: 'a1', cc: 'e2', h: 'h2', o: 60, st: 'محكمة' }, lists, tr);
  expect(t).toMatchObject({ cc: 'e2', h: 'h1', o: 40, of: 'r1', ana: 'a1', dir: 'd1' });
});
test('no top-up when not applicable', () => {
  const base = { id: 'r1', d: '2026-11-20', dir: 'd1', ana: 'a1', cc: 'e2', h: 'h2', o: 60 };
  expect(travelTopUp({ ...base, o: 100 }, lists, tr)).toBeNull();
  expect(travelTopUp({ ...base, o: 150 }, lists, tr)).toBeNull();
  expect(travelTopUp({ ...base, ana: 'a2' }, lists, tr)).toBeNull();
  expect(travelTopUp({ ...base, cc: 'e1', dir: 'd2' }, lists, tr)).toBeNull();
  expect(travelTopUp({ ...base, h: 'h1' }, lists, tr)).toBeNull();
  expect(travelTopUp({ ...base, o: 0, i: 60 }, lists, tr)).toBeNull();
  expect(travelTopUp(base, lists, { ...tr, min: 0 })).toBeNull();
  expect(travelTopUp(base, lists, undefined)).toBeNull();
});
