import { test, expect } from 'vitest';
import { clientSheet, nextPeriodStart, carriedDirs } from '../src/core/clientStmt.js';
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

import fs from 'node:fs';
import * as XLSX from 'xlsx';
import { importWorkbook } from '../src/core/importSheet.js';
import { allBalances } from '../src/core/calc.js';
test.skipIf(!fs.existsSync('test/sheet.xlsm'))('the previous balance is one net line (none when zero); the amount due is unchanged', () => {
  const r = importWorkbook(XLSX, fs.readFileSync('test/sheet.xlsm'));
  const car = carriedDirs(r.lists), b = allBalances(r.rows, r.lists.officeCc);
  for (const cc of Object.keys(b.ccs)) {
    if (cc === r.lists.officeCc) continue;
    for (const from of ['2026-01-01', '2026-03-01']) {
      const s = clientSheet(r.rows, cc, { from, to: '2026-12-31', carried: car });
      const net = s.prevLines.reduce((a, l) => a + (l.owed ? l.amt : -l.amt), 0);
      expect(Math.round(net * 100) / 100).toBe(s.prevDue);
      expect(s.due).toBeCloseTo(-b.ccs[cc], 2);
      expect(s.prevLines.length).toBeLessThanOrEqual(1); // one net line, none when it is zero
    }
  }
});

test('carried expenses and an earlier credit that cancel out leave no previous-balance line, but still count', () => {
  const rows = [
    { cc: 'co', d: '2026-01-01', dir: 'car', ana: 'x', o: 100 }, // carried from last year, owed to the office
    { cc: 'co', d: '2026-02-10', dir: 'dep', ana: 't', i: 100 }, // paid before the statement starts
    { cc: 'co', d: '2026-04-05', dir: 'exp', ana: 'r', o: 300 }, // in the period
  ];
  const s = clientSheet(rows, 'co', { from: '2026-03-01', to: '2026-12-31', carried: new Set(['car']) });
  expect(s.prevLines).toEqual([]); expect(s.prevDue).toBe(0); expect(s.due).toBe(300);
  const s2 = clientSheet(rows.slice(0, 1).concat(rows[2]), 'co', { from: '2026-03-01', to: '2026-12-31', carried: new Set(['car']) });
  expect(s2.prevLines).toEqual([{ key: 'prev', label: 'رصيد سابق', amt: 100, owed: true }]); expect(s2.due).toBe(400);
});
