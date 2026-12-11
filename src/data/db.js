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
//   portalUsers/{uid}       {cc, code, name, on, hc, hf, at}                 – a client's login for the client app (office-managed)
//   portal/{cc}             what that client may see (cases, dues, fees); written by the office app only
//   pbooks/{book}…          the owner's personal / home books
//   inbox/{uid}             {mute: [kind]} — each person's notification settings; inbox/{uid}/n/{id} the notifications
import { TREASURY } from '../core/calc.js';
import { caseSummary } from '../core/cases.js';
import { mergeCompanyDocs } from '../core/merge.js';

/** Tell the screens Firebase refused for quota (one event the bar listens to). */
export const quotaOut = () => { try { window.dispatchEvent(new Event('lf-quota')); } catch { /* not in a browser */ } };

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const clean = (o) => { const r = {}; for (const k in o) { const v = o[k]; if (v !== undefined && v !== null && v !== '' && !(typeof v === 'number' && !Number.isFinite(v))) r[k] = v; } return r; };
const mKey = (d) => d.slice(0, 7);
const sKey = (h, d) => `${h}_${d.slice(0, 4)}`;
const ROW_KEYS = ['id', 'd', 'dir', 'ana', 'cc', 'st', 'h', 'o', 'i', 'by', 'req', 'ts', 'seq', 'of'];
export const cleanRow = (r) => { const o = {}; for (const k of ROW_KEYS) if (r[k] !== undefined && r[k] !== '' && r[k] !== null && !(k === 'o' || k === 'i') ) o[k] = r[k]; if (+r.o) o.o = Math.round(+r.o * 100) / 100; if (+r.i) o.i = Math.round(+r.i * 100) / 100; return o; };

// extra collections included in full backups / restore
export const EXTRA = ['bills', 'stmts', 'staff', 'att', 'attfix', 'leaves', 'advances', 'payroll', 'payslips', 'attout', 'tasks', 'cases', 'sessions', 'newclients', 'closings', 'archive', 'boxes', 'poas', 'caseedits', 'companies', 'bailiffs'];
const tsMs = (v) => (typeof v === 'number' ? v : v?.toMillis ? v.toMillis() : v?.seconds ? v.seconds * 1000 : v ? +new Date(v) : 0);

export function createDb(F, fs) {
  const d = (...p) => F.doc(fs, ...p);
  const c = (...p) => F.collection(fs, ...p);
  const data = (snap) => (snap.exists() ? snap.data() : null);
  let actor = { uid: '', name: '' };
  const auditEntry = (tx, entry) => tx.set(d('audit', newId()), JSON.parse(JSON.stringify({ at: Date.now(), by: actor.uid, byName: actor.name, ...entry })));

  // the day's free reads ran out (Spark plan): every listener reports it; the apps show one bar until the quota comes back
  const snap = (q, next, err) => F.onSnapshot(q, next, (e) => { if (e?.code === 'resource-exhausted') quotaOut(); err?.(e); });

  // several queries of one collection as one list (by id), delivered once all have answered
  const merged = (queries, cb, err) => {
    const parts = queries.map(() => null);
    const offs = queries.map((q, i) => snap(q, (snap) => {
      parts[i] = snap.docs.map((x) => ({ id: x.id, ...x.data() }));
      if (parts.every(Boolean)) { const m = new Map(); for (const p of parts) for (const v of p) m.set(v.id, v); cb([...m.values()]); }
    }, err));
    return () => offs.forEach((f) => f());
  };
  const api = {
    setActor: (a) => { actor = { uid: a?.uid || '', name: a?.name || '' }; },
    // ---------- owner / users
    watchOwner: (cb, err) => snap(d('config', 'owner'), (s) => cb(data(s)), err),
    claimOwner: (uid, name, email) => F.runTransaction(fs, async (tx) => {
      const ref = d('config', 'owner'); const s = await tx.get(ref);
      if (s.exists()) throw new Error('البرنامج له مدير بالفعل');
      tx.set(ref, { uid, at: Date.now() });
      tx.set(d('users', uid), { name, email, role: 'owner', perms: {}, active: true, h: '' });
    }),
    watchUser: (uid, cb, err) => snap(d('users', uid), (s) => cb(data(s)), err),
    watchUsers: (cb, err) => snap(c('users'), (s) => cb(s.docs.map((x) => ({ uid: x.id, ...x.data() }))), err),
    saveUser: (uid, u) => F.setDoc(d('users', uid), clean(u), { merge: true }),
    deleteUser: (uid) => F.deleteDoc(d('users', uid)),
    watchLogin: (cb, err) => snap(d('public', 'login'), (s) => cb(data(s) || { lawyers: [] }), err),
    saveLogin: (part) => F.setDoc(d('public', 'login'), JSON.parse(JSON.stringify(part)), { merge: true }),

    // ---------- config
    watchLists: (cb, err) => snap(d('config', 'lists'), (s) => cb(data(s)), err),
    /** Save the whole coding lists, refusing if someone else saved since `baseRev`. */
    saveLists: (lists, baseRev) => F.runTransaction(fs, async (tx) => {
      const ref = d('config', 'lists'); const s = await tx.get(ref); const cur = s.exists() ? s.data() : null;
      if (baseRev !== undefined && (cur?.rev || 0) !== (baseRev || 0)) throw new Error('حد تاني عدّل القوايم في نفس الوقت. دوس «تجاهل» علشان تشوف آخر نسخة وعدّل تاني');
      tx.set(ref, JSON.parse(JSON.stringify({ ...lists, rev: (cur?.rev || 0) + 1 })));
    }),
    /** Change the latest lists with fn(lists) → lists, atomically (for quick adds). */
    updateLists: (fn) => F.runTransaction(fs, async (tx) => {
      const ref = d('config', 'lists'); const s = await tx.get(ref); const cur = s.exists() ? s.data() : {};
      const next = fn(JSON.parse(JSON.stringify(cur)));
      tx.set(ref, JSON.parse(JSON.stringify({ ...next, rev: (cur.rev || 0) + 1 })));
    }),
    watchSettings: (cb, err) => snap(d('config', 'settings'), (s) => cb(data(s) || {}), err),
    // the office stamp and signature images: kept apart from settings so lawyers never receive them
    watchSeal: (cb, err) => snap(d('config', 'seal'), (s) => cb(data(s) || {}), err),
    // partner offices (المكاتب المتعاونة): their clients, settlement options and hand-written lines — the owner only
    watchPartners: (cb, err) => snap(d('config', 'partners'), (s) => cb((data(s) || {}).map || {}), err),
    savePartners: (map) => F.setDoc(d('config', 'partners'), { map: JSON.parse(JSON.stringify(map)) }),
    // VAT invoices and quarterly returns, and the monthly chores — the owner only
    watchVat: (cb, err) => snap(d('config', 'vat'), (s) => cb(data(s) || {}), err),
    saveVat: (v) => F.setDoc(d('config', 'vat'), JSON.parse(JSON.stringify(v))),
    watchMonthly: (cb, err) => snap(d('config', 'monthly'), (s) => cb(data(s) || null), err),
    saveMonthly: (v) => F.setDoc(d('config', 'monthly'), JSON.parse(JSON.stringify(v))),
    // a partner office's login (partnerUsers/{uid} = {pid, code, name, on}) and the copy of its clients' work it reads (partnerview/{pid} + parts)
    watchPartnerUsers: (cb, err) => snap(c('partnerUsers'), (s) => cb(s.docs.map((x) => ({ uid: x.id, ...x.data() }))), err),
    savePartnerUser: (uid, v) => F.setDoc(d('partnerUsers', uid), JSON.parse(JSON.stringify(v)), { merge: true }),
    deletePartnerUser: (uid) => F.deleteDoc(d('partnerUsers', uid)),
    watchPartnerMine: (uid, cb, err) => snap(d('partnerUsers', uid), (s) => cb(data(s)), err),
    savePartnerView: (pid, v) => F.setDoc(d('partnerview', pid), JSON.parse(JSON.stringify(v)), { merge: true }),
    savePartnerPart: (pid, key, list) => F.setDoc(d('partnerview', pid, 'parts', key), { list: JSON.parse(JSON.stringify(list)), at: Date.now() }),
    deletePartnerPart: (pid, key) => F.deleteDoc(d('partnerview', pid, 'parts', key)),
    watchPartnerView: (pid, cb, err) => snap(d('partnerview', pid), (s) => cb(data(s)), err),
    watchPartnerParts: (pid, cb, err) => snap(c('partnerview', pid, 'parts'), (s) => cb(Object.fromEntries(s.docs.map((x) => [x.id, x.data().list || []]))), err),
    saveSeal: (v) => F.setDoc(d('config', 'seal'), v),
    saveSettings: (s) => { const { _ok, ...rest } = s || {}; return F.setDoc(d('config', 'settings'), rest, { merge: true }); },
    watchPhones: (cb, err) => snap(d('config', 'phones'), (s) => cb(data(s)?.map || {}), err),
    savePhones: (map) => F.setDoc(d('config', 'phones'), { map }),

    // ---------- ledger
    watchLedger: (cb, err) => snap(c('ledger'), (s) => {
      const rows = [];
      for (const x of s.docs) for (const r of x.data().rows || []) rows.push(r);
      cb(rows, s.metadata);
    }, err),
    watchStatement: (h, cb, err) => snap(F.query(c('lstmt'), F.where('h', '==', h)), (s) => {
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
        const addIds = new Map(add.map((r) => [r.id, r]));
        for (const r of del) auditEntry(tx, addIds.has(r.id) ? { kind: 'row', action: 'edit', old: cleanRow(r), now: cleanRow(addIds.get(r.id)) } : { kind: 'row', action: 'delete', old: cleanRow(r) });
      });
    },
    addRow: (row, extra) => api.applyRows({ add: [row] }, extra),
    editRow: (oldRow, newRow) => api.applyRows({ del: [oldRow], add: [{ ...newRow, id: oldRow.id }] }),
    deleteRow: (row) => api.applyRows({ del: [row] }),

    // ---------- requests
    reqRef: (id) => d('requests', id),
    watchRequests: (cb, err, { uid, h, status } = {}) => {
      let q = c('requests');
      const conds = [];
      if (uid) conds.push(F.where('uid', '==', uid));
      if (h) conds.push(F.where('h', '==', h));
      if (status) conds.push(F.where('status', '==', status));
      if (conds.length) q = F.query(q, ...conds);
      return snap(q, (s) => cb(s.docs.map((x) => ({ id: x.id, ...x.data() })), s.metadata), err);
    },
    /** The office's view of requests without reading years of them: every one still waiting, plus those sent since `sinceMs`. */
    watchRecentRequests: (cb, err, sinceMs) => merged([F.query(c('requests'), F.where('status', '==', 'pending')), F.query(c('requests'), F.where('ts', '>=', sinceMs))], (list) => cb(list), err),
    saveRequest: (id, r) => F.setDoc(d('requests', id), clean({ ...r, ts: r.ts || Date.now(), upd: Date.now() })),
    deleteRequest: (id) => F.deleteDoc(d('requests', id)),
    /** Approve an expense request / pay a custody request: post the ledger row and mark the request, atomically. */
    approveRequest: (req, row, by, status = 'approved', more = []) => api.applyRows({ add: [{ ...row, req: req.id, by, ts: Date.now() }, ...more.map((m, k) => ({ ...m, req: req.id, by, ts: Date.now() + 1 + k }))] }, [{
      ref: d('requests', req.id),
      guard: (cur) => {
        if (!cur) throw new Error('الطلب اتمسح');
        if (cur.status !== 'pending') throw new Error('الطلب اتعالج قبل كده');
        if ((cur.upd || 0) !== (req.upd || 0) || +cur.amt !== +req.amt) throw new Error('المحامي عدّل الطلب دلوقتي، راجعه تاني قبل ما تعتمده');
        if (!(+row.o > 0 || +row.i > 0)) throw new Error('مبلغ الطلب غلط');
      },
      data: { status, rowId: row.id, doneBy: by, doneAt: Date.now(), reason: '' }, merge: true,
    }]),
    rejectRequest: (id, reason, by) => F.updateDoc(d('requests', id), { status: 'rejected', reason, doneBy: by, doneAt: Date.now() }),

    // ---------- fees
    watchFees: (cb, err) => snap(c('fees'), (s) => cb(s.docs.map((x) => ({ id: x.id, ...x.data() }))), err),
    saveFee: (f) => F.runTransaction(fs, async (tx) => {
      const { id, ...rest } = f; const ref = d('fees', id || newId());
      const old = id ? await tx.get(ref) : null;
      tx.set(ref, JSON.parse(JSON.stringify(rest)));
      if (old?.exists()) auditEntry(tx, { kind: 'fee', action: 'edit', id: ref.id, old: old.data(), now: rest });
    }),
    deleteFee: (id) => F.runTransaction(fs, async (tx) => {
      const ref = d('fees', id); const old = await tx.get(ref);
      tx.delete(ref);
      if (old.exists()) auditEntry(tx, { kind: 'fee', action: 'delete', id, old: old.data() });
    }),
    restoreFee: (id, body) => F.setDoc(d('fees', id), JSON.parse(JSON.stringify(body))),
    watchAudit: (cb, err) => snap(F.query(c('audit'), F.orderBy('at', 'desc'), F.limit(300)), (s) => cb(s.docs.map((x) => ({ id: x.id, ...x.data() }))), err),
    markAuditRestored: async () => {}, // audit entries are immutable by rule

    // ---------- recurring office bills (الثابت الشهري)
    watchBills: (cb, err) => snap(c('bills'), (s) => cb(s.docs.map((x) => ({ id: x.id, ...x.data() }))), err),
    saveBill: (b) => { const { id, paid, ...rest } = b; return F.setDoc(d('bills', id || newId()), JSON.parse(JSON.stringify(id ? rest : { ...rest, paid: paid || {} })), { merge: true }); },
    deleteBill: (id) => F.deleteDoc(d('bills', id)),
    markBill: (bill, ym, val) => { const paid = { ...(bill.paid || {}) }; if (val === null) delete paid[ym]; else paid[ym] = val; return F.updateDoc(d('bills', bill.id), { paid }); },

    // ---------- monthly statements: which clients were sent the statement of a month (stmts/{YYYY-MM}, fields s_<cc>)
    watchStmtMarks: (ym, cb, err) => snap(d('stmts', ym), (x) => { const v = x.exists() ? x.data() : {}; cb(Object.fromEntries(Object.entries(v).filter(([k, y]) => k.startsWith('s_') && y).map(([k, y]) => [k.slice(2), y]))); }, err),
    // every month's «statement sent» marks at once: {ym: {cc: {at, by}}}
    watchAllStmtMarks: (cb, err) => snap(c('stmts'), (s) => cb(Object.fromEntries(s.docs.map((x) => [x.id, Object.fromEntries(Object.entries(x.data()).filter(([k, y]) => k.startsWith('s_') && y).map(([k, y]) => [k.slice(2), y]))]))), err),
    markSent: (ym, cc, on, by) => F.setDoc(d('stmts', ym), { ['s_' + cc]: on ? { at: Date.now(), by } : null }, { merge: true }),

    // ---------- staff, attendance, leave, advances, payroll
    watchStaff: (cb, err) => snap(c('staff'), (s) => cb(Object.fromEntries(s.docs.map((x) => [x.id, x.data()]))), err),
    saveStaff: (h, v) => F.setDoc(d('staff', h), JSON.parse(JSON.stringify(v))),
    // a check-in can only be created (never edited by the lawyer); the time comes from the server
    checkIn: ({ uid, ...v }) => F.setDoc(d('att', `${uid}_${v.d}`), { ...JSON.parse(JSON.stringify({ uid, ...v })), at: F.serverTimestamp() }),
    watchChecks: (cb, err, { uid, h, ym } = {}) => {
      const q = h ? F.query(c('att'), F.where('h', '==', h)) : uid ? F.query(c('att'), F.where('uid', '==', uid)) : F.query(c('att'), F.where('d', '>=', `${ym}-01`), F.where('d', '<=', `${ym}-31`));
      return snap(q, (s) => cb(s.docs.map((x) => { const v = x.data({ serverTimestamps: 'estimate' }); return { id: x.id, ...v, at: tsMs(v.at) }; })), err);
    },
    deleteCheck: (id) => F.deleteDoc(d('att', id)),
    watchFixes: (cb, err, { uid, h, ym } = {}) => snap(F.query(c('attfix'), h ? F.where('h', '==', h) : uid ? F.where('uid', '==', uid) : F.where('ym', '==', ym)), (s) => cb(s.docs.map((x) => ({ id: x.id, ...x.data() }))), err),
    setFix: ({ h, uid, ym, d: day, val, by }) => F.runTransaction(fs, async (tx) => {
      const ref = d('attfix', `${h}_${ym}`); const old = await tx.get(ref);
      const days = { ...((old.exists() && old.data().days) || {}) };
      if (val) days[day] = { ...val, by, at: Date.now() }; else delete days[day];
      tx.set(ref, { h, uid: uid || '', ym, days });
    }),
    watchLeaves: (cb, err, { uid, h } = {}) => snap(h ? F.query(c('leaves'), F.where('h', '==', h)) : uid ? F.query(c('leaves'), F.where('uid', '==', uid)) : c('leaves'), (s) => cb(s.docs.map((x) => ({ id: x.id, ...x.data() }))), err),
    requestLeave: (id, v) => F.setDoc(d('leaves', id), JSON.parse(JSON.stringify({ ...v, status: 'pending', ts: Date.now() }))),
    deleteLeave: (id) => F.deleteDoc(d('leaves', id)),
    decideLeave: (id, status, why, by) => F.updateDoc(d('leaves', id), { status, why: why || '', doneBy: by, doneAt: Date.now() }),
    watchAdvances: (cb, err) => snap(c('advances'), (s) => cb(s.docs.map((x) => ({ id: x.id, ...x.data() }))), err),
    saveAdvance: (a) => { const { id, ...rest } = a; return F.setDoc(d('advances', id || newId()), JSON.parse(JSON.stringify(rest))); },
    deleteAdvance: (id) => F.deleteDoc(d('advances', id)),
    watchPayrolls: (cb, err) => snap(c('payroll'), (s) => cb(Object.fromEntries(s.docs.map((x) => [x.id, x.data()]))), err),
    savePayroll: (ym, v) => F.setDoc(d('payroll', ym), JSON.parse(JSON.stringify(v))),
    savePayslip: (id, v) => F.setDoc(d('payslips', id), JSON.parse(JSON.stringify(v))),
    watchPayslips: (cb, err, { uid, h } = {}) => snap(h ? F.query(c('payslips'), F.where('h', '==', h)) : uid ? F.query(c('payslips'), F.where('uid', '==', uid)) : c('payslips'), (s) => cb(s.docs.map((x) => ({ id: x.id, ...x.data() }))), err),

    // ---------- check-out, tasks, settlements
    checkOut: ({ uid, ...v }) => F.setDoc(d('attout', `${uid}_${v.d}`), { ...JSON.parse(JSON.stringify({ uid, ...v })), at: F.serverTimestamp() }),
    watchOuts: (cb, err, { uid, h, ym } = {}) => {
      const q = h ? F.query(c('attout'), F.where('h', '==', h)) : uid ? F.query(c('attout'), F.where('uid', '==', uid)) : F.query(c('attout'), F.where('d', '>=', `${ym}-01`), F.where('d', '<=', `${ym}-31`));
      return snap(q, (s) => cb(s.docs.map((x) => { const v = x.data({ serverTimestamps: 'estimate' }); return { id: x.id, ...v, at: tsMs(v.at) }; })), err);
    },
    watchTasks: (cb, err, { h } = {}) => snap(h ? F.query(c('tasks'), F.where('h', '==', h)) : c('tasks'), (s) => cb(s.docs.map((x) => ({ id: x.id, ...x.data() }))), err),
    saveTask: (t) => { const { id, ...rest } = t; return F.setDoc(d('tasks', id || newId()), JSON.parse(JSON.stringify(rest))); },
    deleteTask: (id) => F.deleteDoc(d('tasks', id)),
    patchTask: (id, patch) => F.updateDoc(d('tasks', id), JSON.parse(JSON.stringify(patch))), // a repeating task moves on instead of closing
    setTaskDone: (id, done, note = '') => F.updateDoc(d('tasks', id), { status: done ? 'done' : 'open', doneAt: done ? Date.now() : 0, doneNote: note }),
    decideSettle: (id, ok, reason, by) => F.updateDoc(d('requests', id), { status: ok ? 'approved' : 'rejected', reason: reason || '', doneBy: by, doneAt: Date.now() }),

    // ---------- archive (الحفظ) and the power of attorney book
    watchArchive: (cb, err, { toH } = {}) => snap(toH ? F.query(c('archive'), F.where('toH', '==', toH)) : c('archive'), (s) => cb(s.docs.map((x) => ({ id: x.id, ...x.data() }))), err),
    saveArchive: (v) => { const { id, ...rest } = v; const ref = d('archive', id || newId()); return F.setDoc(ref, JSON.parse(JSON.stringify(rest))).then(() => ref.id); },
    deleteArchive: (id) => F.deleteDoc(d('archive', id)),
    watchBoxes: (cb, err) => snap(c('boxes'), (s) => cb(s.docs.map((x) => ({ id: x.id, ...x.data() }))), err),
    saveBox: (v) => { const { id, ...rest } = v; return F.setDoc(d('boxes', id || newId()), JSON.parse(JSON.stringify(rest))); },
    deleteBox: (id) => F.deleteDoc(d('boxes', id)),
    watchPoas: (cb, err) => snap(c('poas'), (s) => cb(s.docs.map((x) => ({ id: x.id, ...x.data() }))), err),
    savePoa: (v) => { const { id, ...rest } = v; const ref = d('poas', id || newId()); return F.setDoc(ref, JSON.parse(JSON.stringify(rest))).then(() => ref.id); },
    deletePoa: (id) => F.deleteDoc(d('poas', id)),
    // ---------- companies: one document per company (id = the client-list entity id): people with roles and terms, registry / tax data, due dates
    watchCompanies: (cb, err) => snap(c('companies'), (s) => cb(Object.fromEntries(s.docs.map((x) => [x.id, x.data()]))), err),
    saveCompany: (id, v) => F.setDoc(d('companies', id), JSON.parse(JSON.stringify({ ...v, upd: Date.now() }))),
    deleteCompany: (id) => F.deleteDoc(d('companies', id)),

    /**
     * Merge client fromId into keepId: every record that points at fromId moves to keepId, its company file joins the
     * kept one, and fromId stays in the lists as {off, mergedInto: keepId} — money moves (closed years included) are
     * counted on keepId when read (aliasRows), so nothing is rewritten in the ledger and nothing is lost.
     */
    async mergeClients(keepId, fromId, onStep = () => {}) {
      if (!keepId || !fromId || keepId === fromId) throw new Error('اختار اسمين مختلفين');
      const commitAll = async (writes) => { for (let i = 0; i < writes.length; i += 400) { const b = F.writeBatch(fs); for (const w of writes.slice(i, i + 400)) w(b); await b.commit(); } };
      let moved = 0; const failed = [];
      // single client field
      for (const col of ['requests', 'fees', 'cases', 'sessions', 'archive', 'bailiffs', 'tasks', 'portalUsers', 'newclients', 'caseedits', 'stmts']) {
        onStep(col);
        let snapQ; try { snapQ = await F.getDocs(F.query(c(col), F.where('cc', '==', fromId))); } catch { continue; } // a collection this user can't read
        const ws = snapQ.docs.map((x) => (b) => b.update(x.ref, { cc: keepId }));
        try { await commitAll(ws); moved += ws.length; } catch { failed.push(col); }
      }
      // several clients on one record (POAs, archive files)
      for (const col of ['poas', 'archive']) {
        let snapQ; try { snapQ = await F.getDocs(F.query(c(col), F.where('ccs', 'array-contains', fromId))); } catch { continue; }
        const ws = snapQ.docs.map((x) => (b) => b.update(x.ref, { ccs: [...new Set((x.data().ccs || []).map((v) => (v === fromId ? keepId : v)))] }));
        try { await commitAll(ws); moved += ws.length; } catch { failed.push(col); }
      }
      // company files: the merged one joins the kept one; a person merged is renamed inside every company he's in
      onStep('companies');
      const cs = await F.getDocs(c('companies'));
      const all = Object.fromEntries(cs.docs.map((x) => [x.id, x.data()]));
      const ws = [];
      if (all[fromId]) { ws.push((b) => b.set(d('companies', keepId), JSON.parse(JSON.stringify({ ...mergeCompanyDocs(all[keepId], all[fromId], fromId, keepId), upd: Date.now() })))); ws.push((b) => b.delete(d('companies', fromId))); }
      for (const [id, co] of Object.entries(all)) {
        if (id === fromId || !(co.people || []).some((p) => p.cc === fromId)) continue;
        const base = id === keepId && all[fromId] ? mergeCompanyDocs(all[keepId], all[fromId], fromId, keepId) : co;
        const people = (base.people || []).map((p) => (p.cc === fromId ? { ...p, cc: keepId } : p));
        ws.push((b) => b.set(d('companies', id), JSON.parse(JSON.stringify({ ...base, people, upd: Date.now() }))));
      }
      await commitAll(ws);
      // phone, statement closings
      try { const ph = await F.getDoc(d('config', 'phones')); const map = { ...(ph.exists() ? ph.data().map || {} : {}) }; if (map[fromId]) { if (!map[keepId]) map[keepId] = map[fromId]; delete map[fromId]; await F.setDoc(d('config', 'phones'), { map }); } } catch { /* not allowed */ }
      try {
        const a = await F.getDoc(d('closings', fromId));
        if (a.exists()) { const k = await F.getDoc(d('closings', keepId)); const list = [...(k.exists() ? k.data().list || [] : []), ...(a.data().list || [])]; await F.setDoc(d('closings', keepId), { list }); await F.deleteDoc(d('closings', fromId)); }
      } catch { /* not allowed */ }
      // the lists: the merged name stays as an old name of the kept one
      onStep('lists');
      await api.updateLists((cur) => {
        const ents = cur.entities || [], from = ents.find((e) => e.id === fromId);
        return { ...cur, entities: ents.map((e) => (e.id === fromId ? { ...e, off: true, mergedInto: keepId }
          : e.id === keepId ? { ...e, aka: [...new Set([...(e.aka || []), from?.name, ...(from?.aka || [])].filter(Boolean))] }
          : e.mergedInto === fromId ? { ...e, mergedInto: keepId } : e)) };
      });
      return { moved, failed };
    },
    // ---------- bailiffs' paper: one document per paper handed to a bailiffs' office (a case's announcement or a warning)
    // ---------- client portal (office side writes; the client app only reads its own two documents)
    watchPortalUsers: (cb, err) => snap(c('portalUsers'), (s) => cb(s.docs.map((x) => ({ uid: x.id, ...x.data() }))), err),
    savePortalUser: (uid, v) => F.setDoc(d('portalUsers', uid), JSON.parse(JSON.stringify(v)), { merge: true }),
    deletePortalUser: (uid) => F.deleteDoc(d('portalUsers', uid)),
    /** a part of a client's copy ({cases…} or {fees…}); parts are written separately so an office user without fee access never overwrites the money part */
    savePortal: (cc, part) => F.setDoc(d('portal', cc), JSON.parse(JSON.stringify(part)), { merge: true }),
    deletePortal: (cc) => F.deleteDoc(d('portal', cc)),
    watchPortalMine: (uid, cb, err) => snap(d('portalUsers', uid), (s) => cb(data(s)), err),
    watchPortal: (cc, cb, err) => snap(d('portal', cc), (s) => cb(data(s)), err),
    /** Papers still out, plus those handed since `since` (YYYY-MM-DD): older received papers are history nobody opens daily. */
    watchRecentBailiffs: (cb, err, since) => merged([F.query(c('bailiffs'), F.where('got', '==', false)), F.query(c('bailiffs'), F.where('handed', '>=', since))], (list) => cb(Object.fromEntries(list.map(({ id, ...v }) => [id, v]))), err),
    watchBailiffs: (cb, err, { h } = {}) => snap(h ? F.query(c('bailiffs'), F.where('h', '==', h)) : c('bailiffs'), (s) => cb(Object.fromEntries(s.docs.map((x) => [x.id, x.data()]))), err), // a lawyer reads only the papers he registered
    saveBailiff: (id, v) => F.setDoc(d('bailiffs', id), JSON.parse(JSON.stringify({ ...v, got: !!v.got, upd: Date.now() }))),
    deleteBailiff: (id) => F.deleteDoc(d('bailiffs', id)),
    /** One-time move of the archive sheet and the POA book (replaces what was imported before). */
    importArchivePoa: async ({ files, boxes, poas }, onStep = () => {}) => {
      const wipe = async (name) => { const s = await F.getDocs(c(name)); let b = F.writeBatch(fs), n = 0; for (const x of s.docs) { b.delete(x.ref); if (++n % 400 === 0) { await b.commit(); b = F.writeBatch(fs); } } await b.commit(); };
      let b = F.writeBatch(fs), n = 0;
      const put = async (name, v) => { b.set(d(name, newId()), JSON.parse(JSON.stringify(v))); if (++n % 300 === 0) { await b.commit(); b = F.writeBatch(fs); } };
      if (files) { onStep('بيمسح الحفظ القديم…'); await wipe('archive'); await wipe('boxes'); onStep('بيكتب الصناديق والملفات…'); for (const x of boxes) await put('boxes', x); for (const x of files) await put('archive', x); }
      if (poas) { onStep('بيكتب التوكيلات…'); if (!files) { await b.commit(); b = F.writeBatch(fs); n = 0; } await wipe('poas'); for (const x of poas) await put('poas', x); }
      await b.commit();
    },

    // ---------- cases and sessions
    /** One-time move of the old program's cases: adds cases and their sessions; never deletes anything. items: [{doc, sessions}] */
    importCases: async (items, onStep = () => {}) => {
      // a case and all its sessions always go in the same batch, so a dropped connection never leaves a case with some of its sessions missing
      let b = F.writeBatch(fs), n = 0, done = 0;
      for (const it of items) {
        const need = 1 + it.sessions.length;
        if (n && n + need > 450) { await b.commit(); b = F.writeBatch(fs); n = 0; }
        const caseId = newId(); const ts = Date.now();
        const ss = it.sessions.map((s) => ({ ...s, id: newId() }));
        b.set(d('cases', caseId), JSON.parse(JSON.stringify({ ...it.doc, ts, by: actor.uid, sx: caseSummary(ss) })));
        for (const { id, ...s } of ss) b.set(d('sessions', id), JSON.parse(JSON.stringify({ ...s, caseId, ts, by: actor.uid, ...(s.status === 'done' ? { doneBy: actor.uid } : {}) }))); // no doneAt on purpose: it would flood the client-messages badge with old decisions
        n += need;
        if (++done % 25 === 0) onStep(`${done} من ${items.length} قضية…`);
      }
      if (n) await b.commit();
    },
    watchCases: (cb, err, { h } = {}) => snap(h ? F.query(c('cases'), F.where('lawyers', 'array-contains', h)) : c('cases'), (s) => cb(s.docs.map((x) => ({ id: x.id, ...x.data() }))), err),
    saveCase: (v) => { const { id, ...rest } = v; const ref = d('cases', id || newId()); return F.setDoc(ref, JSON.parse(JSON.stringify(rest))).then(() => ref.id); },
    deleteCase: async (id) => { const s = await F.getDocs(F.query(c('sessions'), F.where('caseId', '==', id))); for (const x of s.docs) await F.deleteDoc(d('sessions', x.id)); await F.deleteDoc(d('cases', id)); },
    watchSessions: (cb, err, { h } = {}) => snap(h ? F.query(c('sessions'), F.where('h', '==', h)) : c('sessions'), (s) => cb(s.docs.map((x) => ({ id: x.id, ...x.data() }))), err),
    /** The sessions the apps work with day to day, without reading years of history: every session from `since` on
     *  (recent ones and all upcoming) plus every one still waiting for its decision, however old. cb gets them merged. */
    watchLiveSessions: (cb, err, since) => {
      const parts = [new Map(), new Map()], got = [false, false];
      const emit = () => { if (got[0] && got[1]) { const m = new Map(parts[0]); for (const [k, v] of parts[1]) m.set(k, v); cb([...m.values()]); } };
      const on = (i) => (snap) => { parts[i] = new Map(snap.docs.map((x) => [x.id, { id: x.id, ...x.data() }])); got[i] = true; emit(); };
      const a = snap(F.query(c('sessions'), F.where('d', '>=', since)), on(0), err);
      const b = snap(F.query(c('sessions'), F.where('status', '==', 'upcoming')), on(1), err);
      return () => { a(); b(); };
    },
    /** All the sessions of some cases (a case file that's open, the cases clients follow in their app). cb gets them merged. */
    watchCaseSessions: (ids, cb, err) => {
      const list = [...new Set(ids)].filter(Boolean);
      if (!list.length) { cb([]); return () => {}; }
      const chunks = []; for (let i = 0; i < list.length; i += 30) chunks.push(list.slice(i, i + 30));
      const parts = chunks.map(() => null);
      const offs = chunks.map((ch, i) => snap(F.query(c('sessions'), F.where('caseId', 'in', ch)), (snap) => {
        parts[i] = snap.docs.map((x) => ({ id: x.id, ...x.data() }));
        if (parts.every(Boolean)) cb(parts.flat());
      }, err));
      return () => offs.forEach((f) => f());
    },
    getCaseSessions: async (caseId) => (await F.getDocs(F.query(c('sessions'), F.where('caseId', '==', caseId)))).docs.map((x) => ({ id: x.id, ...x.data() })),
    /** Rewrites what a case keeps about its sessions (its last decision, the steps done) from all of them. Never throws. */
    refreshCaseSummary: async (caseId) => {
      if (!caseId) return;
      try {
        const ss = (await F.getDocs(F.query(c('sessions'), F.where('caseId', '==', caseId)))).docs.map((x) => ({ id: x.id, ...x.data() }));
        const cs = await F.getDoc(d('cases', caseId));
        if (cs.exists()) await F.updateDoc(d('cases', caseId), { sx: caseSummary(ss) });
      } catch (e) { console.warn('case summary', e); }
    },
    /** Once per office: the summary of every case from all sessions, then the apps stop reading old sessions. */
    backfillSummaries: async (onStep = () => {}) => {
      const all = (await F.getDocs(c('sessions'))).docs.map((x) => ({ id: x.id, ...x.data() }));
      const by = new Map(); for (const s of all) { if (!by.has(s.caseId)) by.set(s.caseId, []); by.get(s.caseId).push(s); }
      const cases = (await F.getDocs(c('cases'))).docs;
      let b = F.writeBatch(fs), n = 0, done = 0;
      for (const x of cases) {
        b.update(d('cases', x.id), { sx: caseSummary(by.get(x.id) || []) });
        if (++n >= 400) { await b.commit(); b = F.writeBatch(fs); n = 0; }
        if (++done % 200 === 0) onStep(done, cases.length);
      }
      if (n) await b.commit();
      await F.setDoc(d('config', 'settings'), { sessWindow: 1 }, { merge: true });
      return cases.length;
    },
    /** quiet: the caller refreshes the case summary itself once (saving many sessions of one case). */
    saveSession: async (v, { quiet } = {}) => { const { id, ...rest } = v; await F.setDoc(d('sessions', id || newId()), JSON.parse(JSON.stringify(rest))); if (rest.status === 'done' && !quiet) await api.refreshCaseSummary(rest.caseId); },
    /** Only these fields of a session (a lawyer recording an old session's decision: the rules let him change these on his own). */
    patchSession: (id, patch) => F.setDoc(d('sessions', id), JSON.parse(JSON.stringify(patch)), { merge: true }),
    deleteSession: async (id, caseId) => { await F.deleteDoc(d('sessions', id)); if (caseId) await api.refreshCaseSummary(caseId); },
    /** Records what happened at a session and, if given, creates the next one (assigned to the same lawyer). */
    recordDecision: async (s, { decision, note, next, deadline, judgment, circuit, summary, need, att }, by) => {
      let nextId = s.nextId || '';
      if (next && !nextId) {
        nextId = newId();
        await F.setDoc(d('sessions', nextId), JSON.parse(JSON.stringify({ caseId: s.caseId, d: next, h: s.h, court: s.court || '', circuit: circuit || s.circuit || '', cc: s.cc || '', title: s.title || '', status: 'upcoming', prevId: s.id, ts: Date.now(), by, ...(need ? { need } : {}) })));
      } else if (nextId && need) {
        try { await F.updateDoc(d('sessions', nextId), { need }); } catch { /* the next session was removed: nothing to attach it to */ }
      }
      await F.updateDoc(d('sessions', s.id), JSON.parse(JSON.stringify({ decision, note: note || '', next: next || '', status: 'done', doneAt: Date.now(), doneBy: by, nextId, deadline: deadline || null, judgment: judgment || null, summary: summary || '', att: att || '' })));
      await api.refreshCaseSummary(s.caseId);
    },
    // ---------- proposals from lawyers (case data, a new session, a decision): they wait for the office's approval
    watchCaseEdits: (cb, err, { h } = {}) => snap(h ? F.query(c('caseedits'), F.where('h', '==', h)) : c('caseedits'), (s) => cb(s.docs.map((x) => ({ id: x.id, ...x.data() }))), err),
    proposeEdit: async (v) => { const id = newId(); await F.setDoc(d('caseedits', id), JSON.parse(JSON.stringify({ ...v, status: 'pending', ts: Date.now() }))); return id; },
    withdrawEdit: (id) => F.deleteDoc(d('caseedits', id)),
    decideEdit: (id, ok, by, why = '') => F.updateDoc(d('caseedits', id), JSON.parse(JSON.stringify({ status: ok ? 'approved' : 'rejected', decidedBy: by, decidedAt: Date.now(), ...(why ? { why } : {}) }))),
    markDeadline: (s, done) => F.updateDoc(d('sessions', s.id), { deadline: { ...s.deadline, done: done || null } }),

    // ---------- new clients from lawyers, statement closings
    watchNewClients: (cb, err, { uid, h } = {}) => snap(h ? F.query(c('newclients'), F.where('h', '==', h)) : uid ? F.query(c('newclients'), F.where('uid', '==', uid)) : c('newclients'), (s) => cb(s.docs.map((x) => ({ id: x.id, ...x.data() }))), err),
    // a lawyer proposes a client (person or company) with its data; it waits for the office. `phone` and `company` (registry/legal-rep data) ride along and are applied on approval
    proposeClient: (v) => { const base = { name: v.name, type: v.type, uid: v.uid, h: v.h, status: 'pending', ts: Date.now() }; if (v.phone) base.phone = String(v.phone); if (v.note) base.note = String(v.note); if (v.company) base.company = v.company; return F.setDoc(d('newclients', v.id), JSON.parse(JSON.stringify(base))); },
    // approves a lawyer's proposal — a NEW client (id not in the lists) or an EDIT of an existing one (same id). Applies name, phone and company data either way.
    approveClient: async (nc, patch = {}) => {
      const type = patch.type || nc.type;
      const name = (patch.name || nc.name || '').trim();
      await api.updateLists((cur) => { const ents = cur.entities || []; const i = ents.findIndex((e) => e.id === nc.id); if (i < 0) return { ...cur, entities: [...ents, { id: nc.id, name, type }] }; const next = ents.slice(); next[i] = { ...next[i], name, type }; return { ...cur, entities: next }; });
      if (nc.phone) { try { const ph = await F.getDoc(d('config', 'phones')); const map = { ...(ph.exists() ? ph.data().map || {} : {}) }; map[nc.id] = String(nc.phone); await F.setDoc(d('config', 'phones'), { map }); } catch { /* ignore */ } }
      if (type === 'company' && nc.company) { try { const ex = await F.getDoc(d('companies', nc.id)); const prev = ex.exists() ? ex.data() : {}; const merged = { ...prev, ...nc.company, reg: { ...(prev.reg || {}), ...(nc.company.reg || {}) }, upd: Date.now() }; await F.setDoc(d('companies', nc.id), JSON.parse(JSON.stringify(merged))); } catch { /* ignore */ } }
      await F.updateDoc(d('newclients', nc.id), { status: 'approved', name, type });
    },
    rejectClient: (id) => F.deleteDoc(d('newclients', id)),
    watchClosings: (cb, err) => snap(c('closings'), (s) => cb(Object.fromEntries(s.docs.map((x) => [x.id, x.data().list || []]))), err),
    closePeriod: (cc, list) => F.setDoc(d('closings', cc), { list: JSON.parse(JSON.stringify(list)) }),
    markSessionMsg: (s, field) => F.updateDoc(d('sessions', s.id), { [field]: Date.now() }),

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

    // ---------- full backup (everything) and restore
    async backupAll({ withPersonal = false } = {}) {
      const get = async (...p) => { try { const s = await F.getDoc(d(...p)); return s.exists() ? s.data() : null; } catch { return null; } };
      const all = async (...p) => { try { return (await F.getDocs(c(...p))).docs.map((x) => ({ id: x.id, ...x.data() })); } catch { return []; } };
      const out = { app: 'MINA MAAMOUN LAWFIRM', format: 1, at: new Date().toISOString(),
        config: { lists: await get('config', 'lists'), settings: await get('config', 'settings'), phones: await get('config', 'phones') },
        login: await get('public', 'login'), users: await all('users'), ledger: await all('ledger'), requests: await all('requests'), fees: await all('fees') };
      for (const name of EXTRA) out[name] = await all(name);
      if (withPersonal) {
        out.pbooks = {};
        for (const b of await all('pbooks')) {
          const { id, ...book } = b;
          out.pbooks[id] = { book, months: await all('pbooks', id, 'm'), meta: await all('pbooks', id, 'meta') };
        }
      }
      return out;
    },
    async restoreAll(bk, onProgress = () => {}) {
      if (!bk || bk.app !== 'MINA MAAMOUN LAWFIRM' || !Array.isArray(bk.ledger)) throw new Error('الملف ده مش نسخة احتياطية من البرنامج');
      const strip = ({ id, ...rest }) => rest;
      const wipe = async (...p) => { const s = await F.getDocs(c(...p)); let b = F.writeBatch(fs), n = 0; for (const x of s.docs) { b.delete(x.ref); if (++n % 400 === 0) { await b.commit(); b = F.writeBatch(fs); } } await b.commit(); };
      onProgress('بيمسح البيانات الحالية…');
      for (const name of ['ledger', 'lstmt', 'fees', 'requests', ...EXTRA.filter((x) => Array.isArray(bk[x]))]) await wipe(name);
      onProgress('بيكتب القوايم والإعدادات…');
      if (bk.config?.lists) await F.setDoc(d('config', 'lists'), bk.config.lists);
      if (bk.config?.settings) await F.setDoc(d('config', 'settings'), bk.config.settings);
      if (bk.config?.phones) await F.setDoc(d('config', 'phones'), bk.config.phones);
      if (bk.login) await F.setDoc(d('public', 'login'), bk.login);
      let b = F.writeBatch(fs), n = 0;
      const put = async (ref, v) => { b.set(ref, v); if (++n % 100 === 0) { await b.commit(); b = F.writeBatch(fs); } };
      onProgress('بيكتب الحركات…');
      const stm = {};
      for (const m of bk.ledger) { await put(d('ledger', m.id), strip(m)); for (const r of m.rows || []) if (r.h && r.h !== TREASURY) (stm[sKey(r.h, r.d)] ||= []).push(r); }
      for (const k in stm) { const [h, y] = k.split('_'); await put(d('lstmt', k), { h, year: +y, rows: stm[k] }); }
      for (const f of bk.fees || []) await put(d('fees', f.id), strip(f));
      for (const r of bk.requests || []) await put(d('requests', r.id), strip(r));
      for (const name of EXTRA) for (const x of bk[name] || []) await put(d(name, x.id), strip(x));
      for (const u of bk.users || []) if (u.role !== 'owner') await put(d('users', u.id), strip(u));
      if (bk.pbooks) for (const id in bk.pbooks) {
        const pb = bk.pbooks[id];
        await put(d('pbooks', id), pb.book);
        for (const m of pb.months || []) await put(d('pbooks', id, 'm', m.id), strip(m));
        for (const m of pb.meta || []) await put(d('pbooks', id, 'meta', m.id), strip(m));
      }
      await b.commit();
      onProgress('خلص');
    },

    // ---------- personal books (owner only)
    watchPBook: (book, cb, err) => snap(d('pbooks', book), (s) => cb(data(s)), err),
    savePBook: (book, v) => F.setDoc(d('pbooks', book), v),
    watchPMonth: (book, ym, cb, err) => snap(d('pbooks', book, 'm', ym), (s) => cb(data(s)?.tx || []), err),
    watchPMonths: (book, cb, err) => snap(c('pbooks', book, 'm'), (s) => { const o = {}; s.docs.forEach((x) => (o[x.id] = x.data().tx || [])); cb(o); }, err),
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
    watchPMeta: (book, key, cb, err) => snap(d('pbooks', book, 'meta', key), (s) => cb(data(s)?.items || []), err),
    savePMeta: (book, key, items) => F.setDoc(d('pbooks', book, 'meta', key), { items: JSON.parse(JSON.stringify(items)) }),

    // ---------- notification center (each person reads and writes only his own)
    watchInbox: (uid, cb, err) => snap(F.query(c('inbox', uid, 'n'), F.orderBy('at', 'desc'), F.limit(300)), (s) => cb(s.docs.map((x) => ({ id: x.id, ...x.data() }))), err),
    watchInboxPrefs: (uid, cb, err) => snap(d('inbox', uid), (s) => cb(data(s) || {}), err),
    saveInboxPrefs: (uid, v) => F.setDoc(d('inbox', uid), JSON.parse(JSON.stringify(v)), { merge: true }),
    /** Adds a notification once (the same id from another device is left as it is). Returns the one already there, or null. */
    async inboxAdd(uid, id, item) {
      const ref = d('inbox', uid, 'n', id); const s = await F.getDoc(ref);
      if (s.exists()) return s.data();
      await F.setDoc(ref, JSON.parse(JSON.stringify(item)));
      return null;
    },
    inboxRenew: (uid, id, item) => F.setDoc(d('inbox', uid, 'n', id), { ...JSON.parse(JSON.stringify(item)), read: false }),
    inboxRead: (uid, ids) => Promise.all(ids.map((id) => F.setDoc(d('inbox', uid, 'n', id), { read: true }, { merge: true }))),
    inboxDel: (uid, ids) => Promise.all(ids.map((id) => F.deleteDoc(d('inbox', uid, 'n', id)))),
  };
  return api;
}
