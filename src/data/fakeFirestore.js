// In-memory stand-in for the subset of firebase/firestore used by db.js. For tests and the offline demo.
export function createFakeFirestore() {
  const store = new Map(); // path -> data
  const listeners = new Set();
  // reads: what real Firestore would bill — every document a listener receives the first time, then only the changed ones
  const fs = { store, reads: 0, readsBy: {} };
  const ver = new Map(); // collection path or doc path -> change counter (listeners re-run only when theirs changed)
  const byCol = new Map(); // collection path -> Set of doc paths
  const colOf = (p) => p.slice(0, p.lastIndexOf('/'));
  const bump = (p) => { ver.set(p, (ver.get(p) || 0) + 1); const c = colOf(p); ver.set(c, (ver.get(c) || 0) + 1); };
  const track = (p, on) => { const c = colOf(p); if (!byCol.has(c)) byCol.set(c, new Set()); on ? byCol.get(c).add(p) : byCol.get(c).delete(p); };
  const origSet = store.set.bind(store), origDel = store.delete.bind(store);
  store.set = (p, v) => { if (!store.has(p)) track(p, true); bump(p); return origSet(p, v); };
  store.delete = (p) => { if (store.has(p)) { track(p, false); bump(p); } return origDel(p); };
  const count = (path, n) => { fs.reads += n; const c = path.split('/')[0]; fs.readsBy[c] = (fs.readsBy[c] || 0) + n; };
  const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  const notify = () => queueMicrotask(() => listeners.forEach((l) => l()));
  const docSnap = (path) => ({ id: path.split('/').pop(), ref: { path, id: path.split('/').pop(), kind: 'doc' }, exists: () => store.has(path), data: () => clone(store.get(path)) });
  const inCol = (colPath, p) => p.startsWith(colPath + '/') && p.split('/').length === colPath.split('/').length + 1;
  const match = (q, data) => (q.conds || []).filter((c) => Array.isArray(c)).every(([f, op, v]) => { const x = data?.[f]; return op === '==' ? x === v : op === 'in' ? v.includes(x) : op === 'array-contains' ? (x || []).includes(v) : x === undefined ? false : op === '>=' ? x >= v : op === '>' ? x > v : op === '<=' ? x <= v : op === '<' ? x < v : op === '!=' ? x !== v : true; });
  const qSnap = (q) => {
    let keys = [...(byCol.get(q.path) || [])].filter((p) => inCol(q.path, p) && match(q, store.get(p))).sort();
    for (const c of q.conds || []) {
      if (c?.orderBy) keys.sort((a, b) => { const x = store.get(a)?.[c.orderBy], y = store.get(b)?.[c.orderBy]; return (x < y ? -1 : x > y ? 1 : 0) * (c.dir === 'desc' ? -1 : 1); });
      if (c?.limit) keys = keys.slice(0, c.limit);
    }
    const docs = keys.map(docSnap);
    return { docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false, hasPendingWrites: false } };
  };
  const write = (path, data, opt) => { store.set(path, opt?.merge ? { ...(store.get(path) || {}), ...clone(data) } : clone(data)); };

  const F = {
    doc: (_fs, ...p) => { const path = p.join('/'); return { path, id: p[p.length - 1], kind: 'doc' }; },
    collection: (_fs, ...p) => ({ path: p.join('/'), kind: 'col' }),
    query: (col, ...conds) => ({ ...col, conds: [...(col.conds || []), ...conds] }),
    where: (f, op, v) => [f, op, v],
    orderBy: (f, dir = 'asc') => ({ orderBy: f, dir }),
    limit: (n) => ({ limit: n }),
    serverTimestamp: () => Date.now(),
    onSnapshot(ref, next, _err) {
      let last = -1, seen = null;
      const run = () => {
        const v = ver.get(ref.path) || 0;
        if (v === last) return; last = v;
        const s = ref.kind === 'doc' ? docSnap(ref.path) : qSnap(ref);
        if (ref.kind === 'doc') count(ref.path, 1);
        else if (!seen) { count(ref.path, Math.max(1, s.size)); seen = new Map(s.docs.map((d) => [d.id, JSON.stringify(store.get(d.ref.path))])); }
        else { let n = 0; const now = new Map(); for (const d of s.docs) { const j = JSON.stringify(store.get(d.ref.path)); now.set(d.id, j); if (seen.get(d.id) !== j) n++; } seen = now; if (n) count(ref.path, n); }
        next(ref.kind === 'doc' ? { ...s, metadata: { fromCache: false } } : s);
      };
      listeners.add(run); queueMicrotask(run);
      return () => listeners.delete(run);
    },
    getDoc: async (ref) => { count(ref.path, 1); return docSnap(ref.path); },
    getDocs: async (q) => { const s = qSnap(q); count(q.path, Math.max(1, s.size)); return s; },
    setDoc: async (ref, data, opt) => { write(ref.path, data, opt); notify(); },
    updateDoc: async (ref, data) => { if (!store.has(ref.path)) throw new Error('no doc'); write(ref.path, data, { merge: true }); notify(); },
    deleteDoc: async (ref) => { store.delete(ref.path); notify(); },
    async runTransaction(_fs, fn) {
      const ops = [];
      const tx = {
        get: async (ref) => docSnap(ref.path),
        set: (ref, data, opt) => { ops.push(() => write(ref.path, data, opt)); return tx; },
        update: (ref, data) => { ops.push(() => write(ref.path, data, { merge: true })); return tx; },
        delete: (ref) => { ops.push(() => store.delete(ref.path)); return tx; },
      };
      const res = await fn(tx);
      ops.forEach((o) => o()); notify();
      return res;
    },
    writeBatch() {
      const ops = [];
      return {
        set: (ref, data, opt) => ops.push(() => write(ref.path, data, opt)),
        update: (ref, data) => ops.push(() => write(ref.path, data, { merge: true })),
        delete: (ref) => ops.push(() => store.delete(ref.path)),
        commit: async () => { ops.forEach((o) => o()); notify(); },
      };
    },
  };
  return { F, fs };
}
