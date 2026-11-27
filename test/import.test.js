import { test as T, expect } from 'vitest';
import fsx from 'fs';
const HAS = fsx.existsSync(new URL('./sheet.xlsm', import.meta.url));
const test = HAS ? T : T.skip;
import * as XLSX from 'xlsx';
import fs from 'fs';
import { importWorkbook } from '../src/core/importSheet.js';
import { allBalances, treasuryCheck, carryForward, feeStatus, TREASURY } from '../src/core/calc.js';
import { loose } from '../src/core/lists.js';

const buf = (HAS ? fs.readFileSync(new URL('./sheet.xlsm', import.meta.url)) : null);
const data = HAS ? importWorkbook(XLSX, buf) : { lists: {}, rows: [] };
const { lists, rows } = data;
const wb = HAS ? XLSX.read(buf, { cellDates: true }) : null;
const nameOf = (arr, id) => arr.find((x) => x.id === id)?.name;

test('counts', () => {
  console.log(data.report.counts, data.report.warnings.slice(0, 8), data.report.warnings.length);
  expect(rows.length).toBeGreaterThan(1900);
});
test('treasury matches sheet', () => {
  const b = allBalances(rows, lists.officeCc);
  expect(b.treasury).toBe(99143.5);
});
test('client balances match ارصدة sheet', () => {
  const b = allBalances(rows, lists.officeCc);
  const ws = wb.Sheets['ارصدة العقود والشركات'];
  let checked = 0, bad = [];
  for (let r = 10; r < 200; r++) {
    const nm = ws['C' + r]?.v, v = ws['I' + r]?.v; if (!nm || typeof v !== 'number') continue;
    const e = lists.entities.find((x) => loose(x.name) === loose(nm)); if (!e || e.id === lists.officeCc) continue;
    checked++; if (Math.abs((b.ccs[e.id] || 0) - v) > 0.01) bad.push([nm, b.ccs[e.id], v]);
  }
  console.log('clients checked', checked, bad);
  expect(bad).toEqual([]);
});
test('holder balances match ترحيل sheet', () => {
  const b = allBalances(rows, lists.officeCc);
  const ws = wb.Sheets['ترحيل'];
  let bad = [], c = 0;
  for (let r = 12; r < 60; r++) {
    const nm = ws['L' + r]?.v, v = ws['M' + r]?.v; if (!nm || typeof v !== 'number') continue;
    const h = lists.holders.find((x) => loose(x.name) === loose(nm)); c++;
    if (!h) { bad.push(['missing', nm]); continue; }
    if (Math.abs((b.holders[h.id] || 0) - v) > 0.01) bad.push([nm, b.holders[h.id], v]);
  }
  console.log('holders checked', c, bad);
  expect(bad).toEqual([]);
});
test('treasury check is clean', () => {
  const kinds = Object.fromEntries(lists.dirs.map((d) => [d.id, d.kind]));
  const c = treasuryCheck(rows, lists.officeCc, kinds);
  console.log('check', c.ok, c.diff, c.bad.length);
  expect(c.diff).toBe(0);
});
test('carry forward preserves every balance', () => {
  const carried = lists.dirs.find((d) => d.kind === 'carried').id;
  const ta = lists.anas.find((a) => a.name === 'الخزينة العامة').id;
  const cf = carryForward(rows, '2026', lists.officeCc, carried, ta);
  const before = allBalances(rows, lists.officeCc), after = allBalances(cf, lists.officeCc);
  expect(after.treasury).toBe(before.treasury);
  for (const k in before.holders) expect(after.holders[k] || 0).toBe(before.holders[k]);
  for (const k in before.ccs) expect(after.ccs[k] || 0).toBe(before.ccs[k]);
  console.log('carry rows', cf.length);
});
test('fees match sheet', () => {
  const caseDirs = new Set(lists.dirs.filter((d) => d.kind === 'case').map((d) => d.id));
  const ws = wb.Sheets['الأتعاب'];
  data.fees.forEach((f, ix) => {
    const s = feeStatus(f, rows, (d) => caseDirs.has(d), data.fees);
    const r = 6 + ix;
    expect([s.ded, s.due, s.paid, s.rem]).toEqual([ws['I' + r].v, ws['J' + r].v, ws['K' + r].v, ws['L' + r].v]);
  });
  console.log('fees', data.fees.length);
});
