// Recurring bills (الثابت الشهري), retainer subscriptions (اشتراكات) and client profitability. Pure functions.
const n = (v) => +v || 0;
const r2 = (v) => Math.round(v * 100) / 100;
const pad = (x) => String(x).padStart(2, '0');

/** 'YYYY-MM' + k months */
export function addMonths(ym, k) {
  const [y, m] = ym.split('-').map(Number);
  const t = y * 12 + (m - 1) + k;
  return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`;
}
const monthsBetween = (a, b) => { const [y1, m1] = a.split('-').map(Number), [y2, m2] = b.split('-').map(Number); return (y2 - y1) * 12 + (m2 - m1); };
/** Date in month ym at day dd (clamped to the month's length). */
export function dayIn(ym, dd) {
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${ym}-${pad(Math.min(Math.max(1, n(dd) || 1), last))}`;
}
const AR_M = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
export const monthName = (ym) => `${AR_M[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}`;
export function periodLabel(ym, every) {
  every = Math.max(1, n(every) || 1);
  if (every === 1) return monthName(ym);
  const end = addMonths(ym, every - 1);
  return ym.slice(0, 4) === end.slice(0, 4) ? `${AR_M[+ym.slice(5, 7) - 1]} – ${monthName(end)}` : `${monthName(ym)} – ${monthName(end)}`;
}

const DAY = 864e5;
const daysTo = (d, today) => Math.round((Date.parse(d) - Date.parse(today)) / DAY);

/**
 * Periods of a bill from its start up to the period that is due next.
 * bill: { start:'YYYY-MM', every:N, dueDay, paid:{[ym]: rowId|'skip'}, off }
 * The bill for period ym is due on dueDay of ym (you pay the bill of a period during that period).
 */
export function billPeriods(bill, today) {
  if (!bill?.start) return [];
  const every = Math.max(1, n(bill.every) || 1);
  const out = [];
  const tm = today.slice(0, 7);
  for (let k = 0, ym = bill.start; k < 600; k++, ym = addMonths(bill.start, k * every)) {
    const due = dayIn(ym, bill.dueDay);
    const st = bill.paid?.[ym];
    out.push({ ym, due, label: periodLabel(ym, every), done: !!st, skipped: st === 'skip', row: st && st !== 'skip' ? st : null, left: daysTo(due, today) });
    if (ym > tm || due > today) break;
  }
  return out;
}
/** Bills that need paying: overdue, or due within `days`. */
export function billAlerts(bills, today, days = 3) {
  const out = [];
  for (const b of bills || []) {
    if (b.off) continue;
    for (const p of billPeriods(b, today)) if (!p.done && p.left <= days) out.push({ bill: b, ...p, overdue: p.left < 0 });
  }
  return out.sort((a, b) => a.left - b.left);
}

/**
 * Subscription (retainer) dues.
 * fee: { type:'sub', monthly, every:N, mode:'pre'|'post', start:'YYYY-MM', end?:'YYYY-MM', dueDay }
 * Period k covers N months from start + k*N. 'pre' is due at its first month, 'post' after it ends
 * (dueDay of the month following the period). Returns periods due so far plus the next one.
 */
export function subPeriods(fee, today) {
  if (!fee?.start) return [];
  const every = Math.max(1, n(fee.every) || 1), amt = r2(n(fee.monthly) * every);
  const out = [];
  for (let k = 0; k < 600; k++) {
    const ym = addMonths(fee.start, k * every);
    if (fee.end && ym > fee.end) break;
    const dueYm = fee.mode === 'post' ? addMonths(ym, every) : ym;
    const d = dayIn(dueYm, fee.dueDay);
    out.push({ ym, d, amt, label: periodLabel(ym, every) });
    if (d > today) break;
  }
  return out;
}

/**
 * Profitability per client for rows/payments dated within [from, to].
 * direct = fees collected − expenses not covered by the client's own deposits.
 * overhead (office running costs, direction kind 'expense') is shared by each client's share of collected fees.
 */
export function profitability({ rows, fees, lists, from = '0000-01-01', to = '9999-12-31' }) {
  // fixed assets (furniture, devices…) are a purchase, not running cost, so they stay out of the overhead
  const kind = Object.fromEntries((lists.dirs || []).map((d) => [d.id, d.kind === 'expense' && /[أا]صول/.test(d.name || '') ? 'asset' : d.kind]));
  const ents = (lists.entities || []).filter((e) => e.type !== 'office');
  const by = {};
  const get = (cc) => (by[cc] ||= { cc, fees: 0, exp: 0, dep: 0 });
  let overhead = 0;
  for (const r of rows) {
    if (r.d < from || r.d > to) continue;
    const k = kind[r.dir];
    if (k === 'carried') continue;
    if (r.cc === lists.officeCc) { if (k === 'expense') overhead += n(r.o); continue; }
    if (!r.cc) continue;
    const c = get(r.cc);
    c.exp += n(r.o); c.dep += n(r.i);
  }
  for (const f of fees || []) for (const p of f.pays || []) if (p.d >= from && p.d <= to && f.cc !== lists.officeCc) get(f.cc).fees += n(p.amt);
  const totalFees = Object.values(by).reduce((a, c) => a + c.fees, 0);
  const list = ents.filter((e) => by[e.id]).map((e) => {
    const c = by[e.id];
    const uncovered = Math.max(0, c.exp - c.dep);
    const direct = c.fees - uncovered;
    const share = totalFees > 0 ? c.fees / totalFees : 0;
    const oh = overhead * share;
    return { cc: e.id, name: e.name, type: e.type, fees: r2(c.fees), exp: r2(c.exp), dep: r2(c.dep), uncovered: r2(uncovered), direct: r2(direct), share, overhead: r2(oh), net: r2(direct - oh) };
  });
  list.sort((a, b) => b.net - a.net);
  return { list, overhead: r2(overhead), totalFees: r2(totalFees), totalDirect: r2(list.reduce((a, x) => a + x.direct, 0)) };
}
