import { test, expect } from 'vitest';
import { clientSheet, nextPeriodStart } from '../src/core/clientStmt.js';
test('client sheet like the office template', () => {
  const rows = [
    { cc: 'A', d: '2026-01-01', ana: 'carry', o: 1800 },
    { cc: 'A', d: '2026-02-01', ana: 'tr', o: 65 }, { cc: 'A', d: '2026-02-03', ana: 'tr', o: 50 },
    { cc: 'A', d: '2026-02-05', ana: 'fee', o: 217 }, { cc: 'A', d: '2026-02-10', ana: 'cash', i: 1000 },
    { cc: 'B', d: '2026-02-05', ana: 'fee', o: 999 }, { cc: 'A', d: '2026-03-01', ana: 'tr', o: 40 },
  ];
  const s = clientSheet(rows, 'A', { from: '2026-02-01', to: '2026-02-28' });
  expect(s.items).toEqual([{ ana: 'fee', amt: 217 }, { ana: 'tr', amt: 115 }]);
  expect(s).toMatchObject({ total: 332, dep: 1000, prevDue: 1800, due: 1132 });
  expect(s.detail.length).toBe(4);
  const c = clientSheet([{ cc: 'A', d: '2026-01-01', dir: 'car', ana: 'x', o: 500 }, { cc: 'A', d: '2026-01-05', dir: 'k', ana: 'tr', o: 50 }], 'A', { from: '2026-01-01', to: '2026-12-31', carried: new Set(['car']) });
  expect(c).toMatchObject({ total: 50, prevDue: 500, due: 550 });
  expect(nextPeriodStart([{ to: '2026-01-31' }, { to: '2026-02-28' }], '2026-01-01').from).toBe('2026-03-01');
  expect(nextPeriodStart([], '2026-01-01').from).toBe('2026-01-01');
});
