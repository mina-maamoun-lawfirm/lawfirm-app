// In-memory stand-in for the subset of firebase/firestore used by db.js. For tests and the offline demo.
export function createFakeFirestore() {
  const store = new Map(); // path -> data
  const listeners = new Set();
  const fs = { store };
  const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  const notify = () => queueMicrotask(() => listeners.forEach((l) => l()));
  const docSnap = (path) => ({ id: path.split('/').pop(), ref: { path, id: path.split('/').pop(), kind: 'doc' }, exists: () => store.has(path), data: () => clone(store.get(path)) });
  const inCol = (colPath, p) => p.startsWith(colPath + '/') && p.split('/').length === colPath.split('/').length + 1;
  const match = (q, data) => (q.conds || []).filter((c) => Array.isArray(c)).every(([f, op, v]) => op === '==' ? data?.[f] === v : op === 'in' ? v.includes(data?.[f]) : op === 'array-contains' ? (data?.[f] || []).includes(v) : true);
  const qSnap = (q) => {
    let keys = [...store.keys()].filter((p) => inCol(q.path, p) && match(q, store.get(p))).sort();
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
      let last = {};
      const run = () => {
        const s = ref.kind === 'doc' ? docSnap(ref.path) : qSnap(ref);
        const key = JSON.stringify(ref.kind === 'doc' ? [s.exists(), s.data() ?? null] : s.docs.map((d) => [d.id, d.data()]));
        if (key === last) return; last = key;
        next(ref.kind === 'doc' ? { ...s, metadata: { fromCache: false } } : s);
      };
      listeners.add(run); queueMicrotask(run);
      return () => listeners.delete(run);
    },
    getDoc: async (ref) => docSnap(ref.path),
    getDocs: async (q) => qSnap(q),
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
