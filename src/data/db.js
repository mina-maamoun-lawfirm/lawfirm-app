// Data layer over Firestore. `F` is the firebase/firestore module (or a fake with the same API, for tests).
//
// Layout
//   config/owner            {uid}                        – the office owner (first admin)
//   config/lists            {entities, dirs, anas, holders, officeCc}   – coding lists, readable by every active user
//   config/settings         {office, theme, alerts, closedYears}         – staff only
//   config/phones           {map: {entityId: phone}}                     – staff only
//   public/login            {lawyers: [{h, name, email}]}                – for the lawyer sign-in screen
//   users/{uid}             {name, email, role, perms, h, active}
//   ledger/{YYYY-MM}        {rows: [...]}                                – the movements, one document per month
//   lstmt/{h}_{YYYY}        {h, year, rows: [...]}                       – copy of each holder's rows, readable by that lawyer
//   requests/{id}           lawyer requests (expense / custody)
//   fees/{id}               fee agreements with payments and instalments
//   pbooks/{book}…          the owner's personal / home books
import { TREASURY } from '../core/calc.js';

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const clean = (o) => { const r = {}; for (const k in o) { const v = o[k]; if (v !== undefined && v !== null && v !== '' && !(typeof v === 'number' && !Number.isFinite(v))) r[k] = v; } return r; };
const mKey = (d) => d.slice(0, 7);
const sKey = (h, d) => `${h}_${d.slice(0, 4)}`;
const ROW_KEYS = ['id', 'd', 'dir', 'ana', 'cc', 'st', 'h', 'o', 'i', 'by', 'req', 'ts', 'seq'];
export const cleanRow = (r) => { const o = {}; for (const k of ROW_KEYS) if (r[k] !== undefined && r[k] !== '' && r[k] !== null && !(k === 'o' || k === 'i') ) o[k] = r[k]; if (+r.o) o.o = Math.round(+r.o * 100) / 100; if (+r.i) o.i = Math.round(+r.i * 100) / 100; return o; };

export function createDb(F, fs) {
  const d = (...p) => F.doc(fs, ...p);
  const c = (...p) => F.collection(fs, ...p);
  const data = (snap) => (snap.exists() ? snap.data() : null);

  const api = {
    // ---------- owner / users
    watchOwner: (cb, err) => F.onSnapshot(d('config', 'owner'), (s) => cb(data(s)), err),
    claimOwner: (uid, name, email) => F.runTransaction(fs, async (tx) => {
      const ref = d('config', 'owner'); const s = await tx.get(ref);
      if (s.exists()) throw new Error('البرنامج له مدير بالفعل');
      tx.set(ref, { uid, at: Date.now() });
      tx.set(d('users', uid), { name, email, role: 'owner', perms: {}, active: true, h: '' });
    }),
    watchUser: (uid, cb, err) => F.onSnapshot(d('users', uid), (s) => cb(data(s)), err),
    watchUsers: (cb, err) => F.onSnapshot(c('users'), (s) => cb(s.docs.map((x) => ({ uid: x.id, ...x.data() }))), err),
    saveUser: (uid, u) => F.setDoc(d('users', uid), clean(u), { merge: true }),
    watchLogin: (cb, err) => F.onSnapshot(d('public', 'login'), (s) => cb(data(s) || { lawyers: [] }), err),
    saveLogin: (part) => F.setDoc(d('public', 'login'), JSON.parse(JSON.stringify(part)), { merge: true }),

    // ---------- config
    watchLists: (cb, err) => F.onSnapshot(d('config', 'lists'), (s) => cb(data(s)), err),
    saveLists: (lists) => F.setDoc(d('config', 'lists'), lists),
    watchSettings: (cb, err) => F.onSnapshot(d('config', 'settings'), (s) => cb(data(s) || {}), err),
    saveSettings: (s) => F.setDoc(d('config', 'settings'), s, { merge: true }),
    watchPhones: (cb, err) => F.onSnapshot(d('config', 'phones'), (s) => cb(data(s)?.map || {}), err),
    savePhones: (map) => F.setDoc(d('config', 'phones'), { map }),

    // ---------- ledger
    watchLedger: (cb, err) => F.onSnapshot(c('ledger'), (s) => {
      const rows = [];
      for (const x of s.docs) for (const r of x.data().rows || []) rows.push(r);
      cb(rows, s.metadata);
    }, err),
    watchStatement: (h, cb, err) => F.onSnapshot(F.query(c('lstmt'), F.where('h', '==', h)), (s) => {
      const rows = [];
      for (const x of s.docs) for (const r of x.data().rows || []) rows.push(r);
      cb(rows, s.metadata);
    }, err),

    /**
     * Apply ledger changes atomically: add / remove rows (an edit is remove+add with the same id),
     * plus optional extra writes (e.g. a request's status) in the same transaction.
     */
    async applyRows({ add = [], del = [] }, extra = []) {
      const months = new Set(), stmts = new Set();
      for (const r of [...add, ...del]) { months.add(mKey(r.d)); if (r.h && r.h !== TREASURY) stmts.add(sKey(r.h, r.d)); }
      await F.runTransaction(fs, async (tx) => {
        const mDocs = {}, sDocs = {};
        for (const m of months) { const s = await tx.get(d('ledger', m)); mDocs[m] = s.exists() ? [...(s.data().rows || [])] : []; }
        for (const k of stmts) { const s = await tx.get(d('lstmt', k)); sDocs[k] = s.exists() ? [...(s.data().rows || [])] : []; }
        const extraSnaps = [];
        for (const e of extra) if (e.guard) extraSnaps.push([e, await tx.get(e.ref)]);
        for (const [e, s] of extraSnaps) e.guard(s.exists() ? s.data() : null);
        for (const r of del) {
          const m = mKey(r.d); mDocs[m] = mDocs[m].filter((x) => x.id !== r.id);
          if (r.h && r.h !== TREASURY) { const k = sKey(r.h, r.d); sDocs[k] = sDocs[k].filter((x) => x.id !== r.id); }
        }
        for (const r0 of add) {
          const r = cleanRow(r0);
          const m = mKey(r.d); mDocs[m] = mDocs[m].filter((x) => x.id !== r.id); mDocs[m].push(r);
          if (r.h && r.h !== TREASURY) { const k = sKey(r.h, r.d); sDocs[k] = sDocs[k].filter((x) => x.id !== r.id); sDocs[k].push(r); }
        }
        for (const m in mDocs) mDocs[m].length ? tx.set(d('ledger', m), { rows: mDocs[m] }) : tx.delete(d('ledger', m));
        for (const k in sDocs) { const [h, y] = k.split('_'); sDocs[k].length ? tx.set(d('lstmt', k), { h, year: +y, rows: sDocs[k] }) : tx.delete(d('lstmt', k)); }
        for (const e of extra) e.del ? tx.delete(e.ref) : tx.set(e.ref, e.data, { merge: !!e.merge });
      });
    },
    addRow: (row, extra) => api.applyRows({ add: [row] }, extra),
    editRow: (oldRow, newRow) => api.applyRows({ del: [oldRow], add: [{ ...newRow, id: oldRow.id }] }),
    deleteRow: (row) => api.applyRows({ del: [row] }),

    // ---------- requests
    reqRef: (id) => d('requests', id),
    watchRequests: (cb, err, { uid, status } = {}) => {
      let q = c('requests');
      const conds = [];
      if (uid) conds.push(F.where('uid', '==', uid));
      if (status) conds.push(F.where('status', '==', status));
      if (conds.length) q = F.query(q, ...conds);
      return F.onSnapshot(q, (s) => cb(s.docs.map((x) => ({ id: x.id, ...x.data() })), s.metadata), err);
    },
    saveRequest: (id, r) => F.setDoc(d('requests', id), clean({ ...r, ts: r.ts || Date.now(), upd: Date.now() })),
    deleteRequest: (id) => F.deleteDoc(d('requests', id)),
    /** Approve an expense request / pay a custody request: post the ledger row and mark the request, atomically. */
    approveRequest: (req, row, by, status = 'approved') => api.applyRows({ add: [{ ...row, req: req.id, by, ts: Date.now() }] }, [{
      ref: d('requests', req.id),
      guard: (cur) => { if (!cur) throw new Error('الطلب اتمسح'); if (cur.status !== 'pending') throw new Error('الطلب اتعالج قبل كده'); },
      data: { status, rowId: row.id, doneBy: by, doneAt: Date.now(), reason: '' }, merge: true,
    }]),
    rejectRequest: (id, reason, by) => F.updateDoc(d('requests', id), { status: 'rejected', reason, doneBy: by, doneAt: Date.now() }),

    // ---------- fees
    watchFees: (cb, err) => F.onSnapshot(c('fees'), (s) => cb(s.docs.map((x) => ({ id: x.id, ...x.data() }))), err),
    saveFee: (f) => { const { id, ...rest } = f; return F.setDoc(d('fees', id || newId()), JSON.parse(JSON.stringify(rest))); },
    deleteFee: (id) => F.deleteDoc(d('fees', id)),

    // ---------- bulk import (first run / re-import). Overwrites ledger, statements, lists and fees.
    async importAll({ lists, rows, fees, alerts }, onProgress = () => {}) {
      const months = {}, stmts = {};
      for (const r0 of rows) { const r = cleanRow(r0); (months[mKey(r.d)] ||= []).push(r); if (r.h && r.h !== TREASURY) (stmts[sKey(r.h, r.d)] ||= []).push(r); }
      // wipe what is there now
      for (const name of ['ledger', 'lstmt', 'fees']) {
        const s = await F.getDocs(c(name));
        let b = F.writeBatch(fs), n = 0;
        for (const x of s.docs) { b.delete(x.ref); if (++n % 400 === 0) { await b.commit(); b = F.writeBatch(fs); } }
        await b.commit();
      }
      onProgress('lists');
      await F.setDoc(d('config', 'lists'), lists);
      await F.setDoc(d('config', 'settings'), { alerts }, { merge: true });
      let b = F.writeBatch(fs), n = 0;
      const flush = async () => { await b.commit(); b = F.writeBatch(fs); };
      for (const m in months) { b.set(d('ledger', m), { rows: months[m] }); if (++n % 20 === 0) { await flush(); onProgress('ledger ' + m); } }
      for (const k in stmts) { const [h, y] = k.split('_'); b.set(d('lstmt', k), { h, year: +y, rows: stmts[k] }); if (++n % 20 === 0) await flush(); }
      for (const f of fees) { const { id, ...rest } = f; b.set(d('fees', id), JSON.parse(JSON.stringify(rest))); if (++n % 200 === 0) await flush(); }
      await flush();
      onProgress('done');
    },

    // ---------- personal books (owner only)
    watchPBook: (book, cb, err) => F.onSnapshot(d('pbooks', book), (s) => cb(data(s)), err),
    savePBook: (book, v) => F.setDoc(d('pbooks', book), v),
    watchPMonth: (book, ym, cb, err) => F.onSnapshot(d('pbooks', book, 'm', ym), (s) => cb(data(s)?.tx || []), err),
    watchPMonths: (book, cb, err) => F.onSnapshot(c('pbooks', book, 'm'), (s) => { const o = {}; s.docs.forEach((x) => (o[x.id] = x.data().tx || [])); cb(o); }, err),
    async pChange(book, { add = [], del = [] }) {
      const ms = new Set([...add, ...del].map((t) => t.d.slice(0, 7)));
      await F.runTransaction(fs, async (tx) => {
        const cur = {};
        for (const m of ms) { const s = await tx.get(d('pbooks', book, 'm', m)); cur[m] = s.exists() ? [...(s.data().tx || [])] : []; }
        for (const t of del) cur[t.d.slice(0, 7)] = cur[t.d.slice(0, 7)].filter((x) => x.id !== t.id);
        for (const t of add) { const m = t.d.slice(0, 7); cur[m] = cur[m].filter((x) => x.id !== t.id); cur[m].push(clean(t)); }
        for (const m in cur) cur[m].length ? tx.set(d('pbooks', book, 'm', m), { tx: cur[m] }) : tx.delete(d('pbooks', book, 'm', m));
      });
    },
    watchPMeta: (book, key, cb, err) => F.onSnapshot(d('pbooks', book, 'meta', key), (s) => cb(data(s)?.items || []), err),
    savePMeta: (book, key, items) => F.setDoc(d('pbooks', book, 'meta', key), { items: JSON.parse(JSON.stringify(items)) }),
  };
  return api;
}
