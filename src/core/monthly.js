// Client statements triggered by spending: a client is due a statement when what was spent on him
// since his last statement reaches the limit for his type (pure).
import { statement } from './calc.js';
const r2 = (v) => Math.round(v * 100) / 100;
const p2 = (n) => String(n).padStart(2, '0');

/** Local calendar day (YYYY-MM-DD) of a timestamp. */
export const dayOf = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
export const nextDay = (d) => new Date(Date.parse(d + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10);

export function monthBounds(ym) {
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${ym}-01`, to: `${ym}-${p2(last)}` };
}
export function prevMonth(today) { const [y, m] = today.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${p2(m - 1)}`; }

/**
 * The day each client's last statement ended: the latest of the «sent» marks (stmts/<ym> → {cc: {at}})
 * and the periods closed from the client statement panel (closings → {cc: [{to}]}).
 */
export function lastStatement(marks = {}, closings = {}) {
  const out = {};
  for (const m of Object.values(marks)) for (const [cc, v] of Object.entries(m || {})) if (v?.at) { const d = dayOf(v.at); if (!out[cc] || d > out[cc]) out[cc] = d; }
  for (const [cc, list] of Object.entries(closings)) for (const x of list || []) if (x?.to && (!out[cc] || x.to > out[cc])) out[cc] = x.to;
  return out;
}

/**
 * Clients whose spending since their last statement (or since `yearFrom` when none was ever sent) reached the limit of their type
 * AND who still owe the office something (a client who paid up, or is in credit, has nothing to be chased for).
 * Threshold 0/empty = type off. Carried-forward balances are not spending. Biggest first.
 */
export function overLimit(rows, lists, { company = 0, person = 0 } = {}, last = {}, { today, yearFrom }) {
  const lim = { company: +company || 0, person: +person || 0 };
  const carried = new Set((lists.dirs || []).filter((d) => d.kind === 'carried').map((d) => d.id));
  const fromOf = (cc) => (last[cc] ? nextDay(last[cc]) : yearFrom);
  const spent = {};
  for (const r of rows) {
    if (!r.cc || r.cc === lists.officeCc || carried.has(r.dir)) continue;
    if (r.d >= fromOf(r.cc) && r.d <= today) spent[r.cc] = (spent[r.cc] || 0) + (+r.o || 0);
  }
  const out = [];
  for (const e of lists.entities || []) {
    if (e.type === 'office') continue;
    const t = lim[e.type]; if (!t) continue;
    const m = r2(spent[e.id] || 0); if (m < t) continue;
    const from = fromOf(e.id);
    const closing = statement(rows, (r) => r.cc === e.id, { from, to: today }).closing;
    if (closing >= 0) continue;
    out.push({ cc: e.id, name: e.name, type: e.type, spent: m, limit: t, from, last: last[e.id] || '', closing });
  }
  return out.sort((a, b) => b.spent - a.spent);
}

/** Over-limit clients that were not put off (a put-off only lasts until that client is sent a statement). */
export const unsnoozed = (list, snooze = {}) => list.filter((x) => snooze[x.cc] !== x.from);
