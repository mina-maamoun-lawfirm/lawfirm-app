// Frequent-entry shortcuts and duplicate detection (pure, testable).
import { norm } from './lists.js';

const DAY = 864e5;
const amtOf = (x) => +(x.amt ?? x.o ?? x.i) || 0;

/**
 * Most-used item+statement combos from a list of past entries (newest data wins for amount).
 * entries: [{ana, st, amt|o, d, ts, dir?, h?}] ; pins: [key]
 * returns [{key, ana, st, amt, n, pinned, dir?, h?}]
 */
export function frequentCombos(entries, { pins = [], days = 90, limit = 6, today = new Date().toISOString().slice(0, 10), keyOf = (e) => e.ana + '|' + norm(e.st || '') } = {}) {
  const from = new Date(new Date(today).getTime() - days * DAY).toISOString().slice(0, 10);
  const map = new Map();
  const sorted = [...entries].sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : (a.ts || 0) - (b.ts || 0)));
  for (const e of sorted) {
    if (!e.ana || !(amtOf(e) > 0)) continue;
    const k = keyOf(e);
    const c = map.get(k) || { key: k, n: 0 };
    if (e.d >= from) c.n++;
    Object.assign(c, { ana: e.ana, st: (e.st || '').trim(), amt: amtOf(e), dir: e.dir, h: e.h, last: e.d });
    map.set(k, c);
  }
  const all = [...map.values()].map((c) => ({ ...c, pinned: pins.includes(c.key) }));
  const pinned = all.filter((c) => c.pinned);
  const rest = all.filter((c) => !c.pinned && c.n > 0).sort((a, b) => b.n - a.n || (a.last < b.last ? 1 : -1));
  return [...pinned, ...rest].slice(0, Math.max(limit, pinned.length));
}

/**
 * Possible duplicates of entry x (same day, same client, same item).
 * Compares against ledger rows and still-pending requests. Ignores x itself, the row made from the same
 * request, and automatic transport top-ups.
 * exact: same amount. soft: different amount (skipped for office expenses, where that's normal).
 */
export function findDuplicates(x, { rows = [], reqs = [], officeCc } = {}) {
  const a = amtOf(x);
  const out = { exact: [], soft: [] };
  if (!x.d || !x.cc || !x.ana) return out;
  const same = (y) => y.d === x.d && y.cc === x.cc && y.ana === x.ana;
  const cands = [
    ...rows.filter((r) => !r.of && +r.o > 0 && r.id !== x.id && r.id !== x.rowId && !(x.id && r.req === x.id) && !(x.req && r.req === x.req)).map((r) => ({ ...r, kind: 'row' })),
    ...reqs.filter((q) => q.type === 'exp' && q.status === 'pending' && q.id !== x.id && q.id !== x.req).map((q) => ({ ...q, kind: 'req' })),
  ];
  for (const y of cands) {
    if (!same(y)) continue;
    if (Math.abs(amtOf(y) - a) < 0.005) out.exact.push(y);
    else if (x.cc !== officeCc) out.soft.push(y);
  }
  return out;
}
