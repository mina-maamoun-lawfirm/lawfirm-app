// Client statement in the office's sheet layout: spending per item for a period, deposits, and what is due.
const n = (v) => +v || 0;
const r2 = (v) => Math.round(v * 100) / 100;

/**
 * rows: ledger rows ; cc: client ; [from, to]
 * prevDue: what the client owed before the period (negative = the client had credit)
 * due = prevDue + expenses − deposits (positive = the client owes the office)
 */
export function clientSheet(rows, cc, { from = '0000-01-01', to = '9999-12-31', carried } = {}) {
  // carried-forward balances (year close) belong to «رصيد الفترة السابقة», not to the period's items
  const isCarried = (r) => carried && carried.has(r.dir);
  let before = 0;
  const items = {}, detail = [];
  let total = 0, dep = 0;
  for (const r of rows) {
    if (r.cc !== cc) continue;
    if (r.d < from || isCarried(r)) { if (r.d <= to) before += n(r.i) - n(r.o); continue; }
    if (r.d > to) continue;
    if (n(r.o)) { items[r.ana] = r2((items[r.ana] || 0) + n(r.o)); total += n(r.o); }
    if (n(r.i)) dep += n(r.i);
    detail.push(r);
  }
  detail.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : n(a.ts) - n(b.ts)));
  const prevDue = r2(-before);
  return { items: Object.entries(items).map(([ana, amt]) => ({ ana, amt })).sort((a, b) => b.amt - a.amt), total: r2(total), dep: r2(dep), prevDue, due: r2(prevDue + total - dep), detail };
}

/** Last closing of a client (sorted list of {to, due}), and where the next statement starts. */
export function nextPeriodStart(closings = [], fallback) {
  const last = [...closings].sort((a, b) => (a.to < b.to ? 1 : -1))[0];
  if (!last) return { from: fallback, last: null };
  const d = new Date(Date.parse(last.to + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10);
  return { from: d, last };
}

export const carriedDirs = (lists) => new Set((lists?.dirs || []).filter((d) => d.kind === 'carried').map((d) => d.id));
