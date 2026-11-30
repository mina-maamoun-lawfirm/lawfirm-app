import { test, expect } from 'vitest';
import { courtsFromCases, legalLists, pendingCourts, canonCourt, fixCourtName, oppositeRole, currentCircuit, withCourt, toRecord, SPECIAL } from '../src/core/legal.js';

const cases = [
  { id: 'a', court: 'محكمة شمال القاهرة', circuit: '5' },
  { id: 'b', court: 'محكمه شمال القاهره', circuit: '5' },
  { id: 'c', court: 'محكمة شمال القاهرة', circuit: '12' },
  { id: 'd', court: 'مصر الجديدة', circuit: '' },
];
test('courts from existing cases merge spelling and circuits without repeats', () => {
  const cs = courtsFromCases(cases);
  expect(cs.map((c) => c.name)).toEqual(['محكمة شمال القاهرة', 'مصر الجديدة']);
  expect(cs[0].circuits.map((d) => d.name)).toEqual(['5', '12']);
});
test('lists: defaults, specials always offered, opposite capacity', () => {
  const L = legalLists({}, cases);
  expect(L.saved).toBe(false);
  for (const s of SPECIAL) expect(L.allDecisions).toContain(s);
  expect(oppositeRole(L.roles, 'مدعي')).toBe('مدعى عليه');
  expect(oppositeRole(L.roles, 'مستأنف ضده')).toBe('مستأنف');
});
test('a typed court is written the way the list spells it; unknown ones wait for approval', () => {
  const L = legalLists({ legal: { courts: courtsFromCases(cases) } }, cases);
  expect(canonCourt(L.courts, 'محكمه شمال القاهره')).toBe('محكمة شمال القاهرة');
  const p = pendingCourts(L, [...cases, { id: 'e', court: 'محكمة الخانكة' }]);
  expect(p.map((x) => x.name)).toEqual(['محكمة الخانكة']);
  const more = withCourt(L.courts, 'محكمة الخانكة', '3');
  expect(more.find((c) => c.name === 'محكمة الخانكة').circuits[0].name).toBe('3');
  expect(withCourt(more, 'محكمه الخانكه', '3').length).toBe(more.length);
});
test('a transfer moves the case to the circuit of its next session', () => {
  const c = { circuit: '5' };
  expect(currentCircuit(c, [{ d: '2026-11-01', status: 'done', circuit: '5' }, { d: '2026-12-01', status: 'upcoming', circuit: '9' }])).toBe('9');
  expect(currentCircuit(c, [])).toBe('5');
});
test('«ما تم بالجلسات» shows today and every past session without a decision, oldest first', () => {
  const s = [{ id: 1, d: '2026-11-30' }, { id: 2, d: '2026-11-25' }, { id: 3, d: '2026-12-02' }, { id: 4, d: '2026-11-20', status: 'done' }];
  expect(toRecord(s, '2026-11-30').map((x) => x.id)).toEqual([2, 1]);
});

test('a doubled «محكمة محكمه» prefix is repaired, any other court name is left alone', () => {
  expect(fixCourtName('محكمة محكمه جنوب الزقازيق الابتدائية')).toBe('محكمة جنوب الزقازيق الابتدائية');
  expect(fixCourtName('محكمة  محكمة   إستئناف الزقازيق')).toBe('محكمة إستئناف الزقازيق');
  expect(fixCourtName('محكمة شمال القاهرة')).toBe('محكمة شمال القاهرة');
  expect(fixCourtName('محكمه شمال القاهرة')).toBe('محكمه شمال القاهرة');
  expect(fixCourtName('')).toBe('');
});
