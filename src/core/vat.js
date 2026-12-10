// Value-added tax on the office's invoices (فواتير القيمة المضافة), the quarterly return, and the monthly chores.
// Pure: no UI, no database. Dates are 'YYYY-MM-DD'.
const r2 = (v) => Math.round((+v || 0) * 100) / 100;
const pad = (n) => String(n).padStart(2, '0');
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m 1..12

export const VAT_DEFAULTS = { rate: 10, whRate: 5, lead: 15 };

/** An invoice's figures: the tax, the amount withheld at source (if ticked) and what the client pays. */
export function invoiceFigures(inv, vat = {}) {
  const rate = inv.rate ?? vat.rate ?? VAT_DEFAULTS.rate;
  const net = +inv.amt || 0;
  const tax = r2(net * rate / 100);
  const wh = inv.wh ? r2(net * (inv.whRate ?? vat.whRate ?? VAT_DEFAULTS.whRate) / 100) : 0;
  return { net, tax, wh, due: r2(net + tax - wh), rate };
}

/** «2026-Q1» for a date. */
export const quarterOf = (d) => { const y = +d.slice(0, 4), m = +d.slice(5, 7); return `${y}-Q${Math.ceil(m / 3)}`; };
/** The quarter's first and last day, its months' names, and the last day to file its return (end of the month after it). */
export function quarterInfo(q) {
  const y = +q.slice(0, 4), n = +q.slice(-1);
  const m0 = (n - 1) * 3 + 1, m1 = m0 + 2;
  const dueY = n === 4 ? y + 1 : y, dueM = n === 4 ? 1 : m1 + 1;
  return { q, y, n, from: `${y}-${pad(m0)}-01`, to: `${y}-${pad(m1)}-${pad(lastDay(y, m1))}`, due: `${dueY}-${pad(dueM)}-${pad(lastDay(dueY, dueM))}`,
    label: ['الربع الأول', 'الربع التاني', 'الربع التالت', 'الربع الرابع'][n - 1] + ' ' + y, months: MONTHS.slice(m0 - 1, m1) };
}
export const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const nextQ = (q) => { const y = +q.slice(0, 4), n = +q.slice(-1); return n === 4 ? `${y + 1}-Q1` : `${y}-Q${n + 1}`; };
const addDays = (d, n) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);

/**
 * Every quarter from the first invoice (or `since`) to the last one that has ended, newest first:
 * {q, info, list, net, tax, wh, zero, ret, paid, diff, days (to the due date), level: 'done'|'late'|'red'|'amber'|'' }
 * A return not marked filed stays due (late) however long ago it fell due.
 */
export function quarters(vat = {}, today) {
  const inv = vat.invoices || [];
  const first = [vat.since, ...inv.map((x) => x.d)].filter(Boolean).sort()[0];
  if (!first) return [];
  const lead = +vat.lead || VAT_DEFAULTS.lead;
  const out = [];
  for (let q = quarterOf(first); quarterInfo(q).from <= today; q = nextQ(q)) {
    const info = quarterInfo(q);
    const list = inv.filter((x) => x.d >= info.from && x.d <= info.to).sort((a, b) => (a.d < b.d ? -1 : 1));
    const f = list.map((x) => invoiceFigures(x, vat));
    const net = r2(f.reduce((a, x) => a + x.net, 0)), tax = r2(f.reduce((a, x) => a + x.tax, 0)), wh = r2(f.reduce((a, x) => a + x.wh, 0));
    const ret = (vat.returns || {})[q] || {};
    const ended = info.to < today;
    const days = daysBetween(today, info.due);
    const level = ret.filed ? 'done' : !ended ? '' : days < 0 ? 'late' : days <= 7 ? 'red' : days <= lead ? 'amber' : '';
    out.push({ q, info, list, net, tax, wh, zero: !list.length, ret, paid: r2(ret.paid), diff: ret.filed ? r2(tax - (+ret.paid || 0)) : 0, days, ended, level });
  }
  return out.reverse();
}

/** The invoices the client hasn't paid yet. */
export const unpaid = (vat = {}) => (vat.invoices || []).filter((x) => !x.paid).map((x) => ({ ...x, ...invoiceFigures(x, vat) }));

/** Next invoice number: one after the highest. */
export const nextInvoiceNo = (vat = {}) => String(Math.max(0, ...(vat.invoices || []).map((x) => parseInt(x.no, 10) || 0)) + 1);

// ---------------------------------------------------------------- monthly chores
export const MONTHLY_DEFAULTS = [
  ['سداد فيزا كريدي', 26], ['سداد فيزا الأهلي', 26], ['سداد فيزا CIB', 5], ['أتعاب سان بيتر', 1], ['أتعاب هاندلر', 1],
  ['قراية عداد الكهرباء', 1], ['الإيجار', 1], ['الكهرباء', 1], ['الغاز', 1], ['المياه', 1], ['شهرية البواب', 1], ['شهرية النظافة', 1],
].map(([name, day], i) => ({ id: 'm' + (i + 1), name, day }));

/** «2026-12» for a date. */
export const monthOf = (d) => d.slice(0, 7);
/** The day an item falls on in a month (a 31 on a 30-day month is its last day). */
export const itemDate = (it, ym) => { const y = +ym.slice(0, 4), m = +ym.slice(5, 7); return `${ym}-${pad(Math.min(Math.max(+it.day || 1, 1), lastDay(y, m)))}`; };

/**
 * The chores to watch today: this month's items not marked done whose day is within `lead` days (or passed),
 * and last month's still not done. {it, ym, date, days, level: 'late'|'red'|'amber'}
 */
export function monthlyWatch(m = {}, today, lead = 3) {
  const items = m.items || [];
  const done = m.done || {};
  const ym = monthOf(today);
  const prev = monthOf(addDays(`${ym}-01`, -1));
  const out = [];
  for (const it of items) {
    if (it.off) continue;
    for (const k of [prev, ym]) {
      if ((done[k] || []).includes(it.id)) continue;
      if (k === prev && (m.start || '') > prev) continue;
      const date = itemDate(it, k), days = daysBetween(today, date);
      if (days > lead) continue;
      out.push({ it, ym: k, date, days, level: days < 0 ? 'late' : days <= 1 ? 'red' : 'amber' });
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}
