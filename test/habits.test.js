import { test, expect } from 'vitest';
import { frequentCombos, findDuplicates } from '../src/core/habits.js';
const T = '2026-11-28';
test('frequent combos: counts, last amount, pins first', () => {
  const e = [
    { ana: 'tr', st: 'مصر الجديدة', amt: 50, d: '2026-11-01' }, { ana: 'tr', st: 'مصر  الجديدة', amt: 70, d: '2026-11-20' },
    { ana: 'tr', st: 'مصر الجديدة', amt: 60, d: '2026-11-10' }, { ana: 'fee', st: 'نقابة', amt: 300, d: '2026-11-02' },
    { ana: 'old', st: '', amt: 10, d: '2025-01-01' }, { ana: 'cp', st: 'تصوير', amt: 20, d: '2026-11-27' },
  ];
  const c = frequentCombos(e, { today: T });
  expect(c[0]).toMatchObject({ ana: 'tr', n: 3, amt: 70 });
  expect(c.map((x) => x.ana)).not.toContain('old');
  const p = frequentCombos(e, { today: T, pins: ['old|'] });
  expect(p[0]).toMatchObject({ ana: 'old', pinned: true });
});
test('duplicates: exact, soft, ignores self/top-ups/office soft', () => {
  const rows = [
    { id: 'r1', d: T, cc: 'c1', ana: 'tr', o: 60, req: 'q0' },
    { id: 'r2', d: T, cc: 'c1', ana: 'tr', o: 40, of: 'r1' },
    { id: 'r3', d: T, cc: 'c1', ana: 'tr', o: 90 },
    { id: 'r4', d: T, cc: 'off', ana: 'pr', o: 5 },
  ];
  const reqs = [{ id: 'q1', type: 'exp', status: 'pending', d: T, cc: 'c1', ana: 'tr', amt: 60 }, { id: 'q2', type: 'exp', status: 'rejected', d: T, cc: 'c1', ana: 'tr', amt: 60 }];
  const d = findDuplicates({ id: 'q9', d: T, cc: 'c1', ana: 'tr', amt: 60 }, { rows, reqs, officeCc: 'off' });
  expect(d.exact.map((x) => x.id).sort()).toEqual(['q1', 'r1']);
  expect(d.soft.map((x) => x.id)).toEqual(['r3']);
  // approving q0 itself must not flag its own row
  expect(findDuplicates({ id: 'q0', d: T, cc: 'c1', ana: 'tr', amt: 60 }, { rows: [rows[0]] }).exact).toEqual([]);
  expect(findDuplicates({ id: 'n', d: T, cc: 'off', ana: 'pr', o: 7 }, { rows, officeCc: 'off' }).soft).toEqual([]);
  expect(findDuplicates({ id: 'n', d: T, cc: 'off', ana: 'pr', o: 5 }, { rows, officeCc: 'off' }).exact.length).toBe(1);
  expect(findDuplicates({ id: 'n', d: '2026-11-27', cc: 'c1', ana: 'tr', amt: 60 }, { rows, reqs }).exact).toEqual([]);
});
