// Monthly client statements: who qualifies for a month (pure).
import { statement } from './calc.js';
const r2 = (v) => Math.round(v * 100) / 100;

export function monthBounds(ym) {
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, '0')}` };
}
export function prevMonth(today) { const [y, m] = today.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; }

/**
 * Clients to send a statement for month ym.
 * A client qualifies when what was spent on them that month reaches the threshold for their type,
 * or when what they owe the office at the end of the month reaches it. Threshold 0/empty = type off.
 */
export function monthlyCandidates(rows, lists, ym, { company = 0, person = 0 } = {}) {
  const { from, to } = monthBounds(ym);
  const lim = { company: +company || 0, person: +person || 0 };
  const carried = new Set((lists.dirs || []).filter((d) => d.kind === 'carried').map((d) => d.id));
  const spent = {}, has = {};
  for (const r of rows) {
    if (!r.cc || r.cc === lists.officeCc) continue;
    if (r.d <= to) has[r.cc] = true;
    if (r.d >= from && r.d <= to && !carried.has(r.dir)) spent[r.cc] = (spent[r.cc] || 0) + (+r.o || 0);
  }
  const out = [];
  for (const e of lists.entities || []) {
    if (e.type === 'office' || !has[e.id]) continue;
    const t = lim[e.type]; if (!t) continue;
    const st = statement(rows, (r) => r.cc === e.id, { from, to });
    const owed = st.closing < 0 ? -st.closing : 0, m = r2(spent[e.id] || 0);
    const why = [m >= t && 'spent', owed >= t && 'owed'].filter(Boolean);
    if (why.length) out.push({ cc: e.id, name: e.name, type: e.type, spent: m, owed: r2(owed), closing: st.closing, why, st });
  }
  return out.sort((a, b) => b.spent + b.owed - (a.spent + a.owed));
}
