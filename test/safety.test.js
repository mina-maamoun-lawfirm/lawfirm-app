import { test, expect } from 'vitest';
import { createFakeFirestore } from '../src/data/fakeFirestore.js';
import { createDb, newId } from '../src/data/db.js';
const tick = () => new Promise((r) => setTimeout(r, 5));
const row = (o) => ({ id: newId(), d: '2026-11-10', dir: 'd1', ana: 'a1', cc: 'e2', h: 'h1', o: 100, ...o });

test('audit log, approval guard, list revisions, backup & restore', async () => {
  const { F, fs } = createFakeFirestore();
  const db = createDb(F, fs);
  db.setActor({ uid: 'u-owner', name: 'مينا' });
  await db.saveLists({ entities: [{ id: 'e1', name: 'المكتب', type: 'office' }], dirs: [], anas: [], holders: [], officeCc: 'e1' }, 0);
  // stale list save is refused
  await expect(db.saveLists({ entities: [] }, 0)).rejects.toThrow('حد تاني');
  await db.updateLists((l) => ({ ...l, entities: [...l.entities, { id: 'e2', name: 'موكل', type: 'person' }] }));
  const lists = (await F.getDoc(F.doc(fs, 'config', 'lists'))).data();
  expect(lists.entities.length).toBe(2); expect(lists.rev).toBe(2);

  const a = row(), b = row({ o: 50 });
  await db.addRow(a); await db.addRow(b);
  await db.editRow(a, { ...a, o: 120 });
  await db.deleteRow(b);
  let audit = []; db.watchAudit((x) => (audit = x)); await tick();
  expect(audit.map((x) => x.action).sort()).toEqual(['delete', 'edit']);
  expect(audit.find((x) => x.action === 'edit').old.o).toBe(100);
  expect(audit[0].byName).toBe('مينا');

  // approval of a request the lawyer changed meanwhile is refused
  const id = newId();
  await db.saveRequest(id, { uid: 'u1', h: 'h1', type: 'exp', d: '2026-11-11', cc: 'e2', ana: 'a1', dir: 'd1', amt: 40, status: 'pending', upd: 1 });
  const seen = { id, ...(await F.getDoc(db.reqRef(id))).data() };
  await F.setDoc(db.reqRef(id), { ...seen, amt: 4000, upd: seen.upd + 5 });
  await expect(db.approveRequest(seen, row({ o: 40 }), 'u-owner')).rejects.toThrow('عدّل الطلب');

  // fee audit
  await db.saveFee({ id: 'f1', cc: 'e2', amt: 1000, type: 'net' });
  await db.deleteFee('f1'); await tick();
  expect(audit.some((x) => x.kind === 'fee' && x.action === 'delete')).toBe(true);

  // backup → wipe → restore
  await db.savePBook('personal', { name: 'شخصي', wallets: [] });
  await db.pChange('personal', { add: [{ id: 't1', t: 'exp', a: 5, w: 'cash', d: '2026-11-01', c: 'أكل' }] });
  const bk = await db.backupAll({ withPersonal: true });
  expect(bk.ledger.length).toBe(1); expect(bk.pbooks.personal.months.length).toBe(1);
  await db.deleteRow({ ...a, o: 120 });
  await db.restoreAll(JSON.parse(JSON.stringify(bk)));
  let rows = []; db.watchLedger((r) => (rows = r)); await tick();
  expect(rows.map((r) => r.id)).toEqual([a.id]);
  let st = []; db.watchStatement('h1', (r) => (st = r)); await tick();
  expect(st.length).toBe(1);
  await expect(db.restoreAll({ app: 'x' })).rejects.toThrow('مش نسخة');
});
