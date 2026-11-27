import { test as T, expect } from 'vitest';
import fsx from 'fs';
const HAS = fsx.existsSync(new URL('./sheet.xlsm', import.meta.url));
const test = HAS ? T : T.skip;
import * as XLSX from 'xlsx';
import fs from 'fs';
import { importWorkbook } from '../src/core/importSheet.js';
import { allBalances } from '../src/core/calc.js';
import { createFakeFirestore } from '../src/data/fakeFirestore.js';
import { createDb, newId } from '../src/data/db.js';

const data = HAS ? importWorkbook(XLSX, (HAS ? fs.readFileSync(new URL('./sheet.xlsm', import.meta.url)) : null)) : {};
const tick = () => new Promise((r) => setTimeout(r, 5));

test('import, watch, edit, approve', async () => {
  const { F, fs: f } = createFakeFirestore();
  const db = createDb(F, f);
  await db.importAll(data);
  let rows = [];
  db.watchLedger((r) => (rows = r));
  await tick();
  expect(rows.length).toBe(data.rows.length);
  expect(allBalances(rows, data.lists.officeCc).treasury).toBe(99143.5);
  // lawyer statement
  const h = data.lists.holders[1].id;
  let st = [];
  db.watchStatement(h, (r) => (st = r));
  await tick();
  expect(st.length).toBe(data.rows.filter((r) => r.h === h).length);
  // edit a row: move it to another holder and month
  const r0 = rows.find((r) => r.h === h && r.o);
  const h2 = data.lists.holders[2].id;
  await db.editRow(r0, { ...r0, h: h2, d: '2026-12-05' });
  await tick();
  expect(rows.length).toBe(data.rows.length);
  expect(rows.find((x) => x.id === r0.id).d).toBe('2026-12-05');
  expect(st.find((x) => x.id === r0.id)).toBeUndefined();
  // request approve flow
  const id = newId();
  await db.saveRequest(id, { uid: 'u1', h, type: 'exp', d: '2026-11-20', cc: data.lists.officeCc, ana: data.rows[0].ana, st: 'test', amt: 50, status: 'pending' });
  const req = { id, ...(await F.getDoc(db.reqRef(id))).data() };
  await db.approveRequest(req, { id: newId(), d: req.d, dir: data.rows[0].dir, ana: req.ana, cc: req.cc, st: req.st, h, o: 50 }, 'owner');
  await tick();
  expect(rows.length).toBe(data.rows.length + 1);
  await expect(db.approveRequest(req, { id: newId(), d: req.d, dir: 'x', ana: 'y', cc: 'z', h, o: 50 }, 'owner')).rejects.toThrow('اتعالج');
  await tick();
  expect(rows.length).toBe(data.rows.length + 1);
  // delete
  await db.deleteRow(rows.find((x) => x.id === r0.id));
  await tick();
  expect(rows.length).toBe(data.rows.length);
});
