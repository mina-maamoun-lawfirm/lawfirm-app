// Numbers for the home screen: today's money in and out, the last days, the latest entries,
// entries that still need to be linked to a client or a case, and a simple 30-day liquidity view.
// Everything here works on the rows that are already loaded: no extra reads.
import { cmpRow } from './calc.js';

const n = (v) => +v || 0;
const r2 = (v) => Math.round(v * 100) / 100;
/** Direction kinds that bring real money into the office. Custody handed to a lawyer is a transfer inside the office, so it is not counted. */
export const INCOME_KINDS = ['clientDeposit', 'ownerDeposit', 'cashIn'];
export const shift = (d, k) => new Date(Date.parse(d + 'T00:00:00Z') + k * 864e5).toISOString().slice(0, 10);

/** Received = money in from clients, the owner or cash deposits. Spent = every «منصرف» line. Net = received - spent. */
export function flowDays(rows, kinds, today, days = 7) {
  const list = Array.from({ length: days }, (_, i) => ({ d: shift(today, i - days + 1), in: 0, out: 0 }));
  const at = Object.fromEntries(list.map((x) => [x.d, x]));
  const from = list[0].d;
  for (const r of rows) {
    if (r.d < from || r.d > today) continue;
    const x = at[r.d]; if (!x) continue;
    x.out += n(r.o);
    if (INCOME_KINDS.includes(kinds[r.dir])) x.in += n(r.i);
  }
  for (const x of list) { x.in = r2(x.in); x.out = r2(x.out); x.net = r2(x.in - x.out); }
  return list;
}
export const flowToday = (rows, kinds, today) => flowDays(rows, kinds, today, 1)[0];

/** The newest k rows, newest first, in one pass (no sorting of the whole ledger). */
export function recentRows(rows, k = 8) {
  const out = [];
  for (const r of rows) {
    if (out.length === k && cmpRow(r, out[k - 1]) <= 0) continue;
    let i = out.length; while (i > 0 && cmpRow(r, out[i - 1]) > 0) i--;
    out.splice(i, 0, r); if (out.length > k) out.pop();
  }
  return out;
}

/** An expense whose cost centre is missing, no longer exists, or is the office although the direction says it belongs to a case. */
export const needsLink = (r, { kinds, ent, officeCc }) => n(r.o) > 0 && (!r.cc || !ent[r.cc] || (kinds[r.dir] === 'case' && r.cc === officeCc));

/** Simple 30-day view: today's treasury + fee instalments due - fixed bills due. Custody and client balances are shown beside it, not inside it (they are not cash in the drawer). */
export function liquidity({ treasury, fees = [], bills = [] }) {
  const feeIn = r2(fees.reduce((a, x) => a + n(x.inst?.amt), 0));
  const billOut = r2(bills.reduce((a, x) => a + n(x.bill?.amt), 0));
  return { feeIn, feeN: fees.length, billOut, billN: bills.length, billUnknown: bills.filter((x) => !n(x.bill?.amt)).length, after: r2(n(treasury) + feeIn - billOut) };
}
