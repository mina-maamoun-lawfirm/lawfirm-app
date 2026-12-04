// Agenda helpers: the strip of days with their session counts, the running cases that have no coming session,
// and a day's roll as rows (Excel) and as text (WhatsApp).
import { addDays, caseStatus, caseTitle, withSummary } from './cases.js';

/** `days` consecutive days from `from`, each with how many sessions fall on it (after `keep`) and whether one of them passed without a decision. */
export function dayStrip(sessions, from, days = 8, keep = () => true, today = '') {
  const list = Array.from({ length: days }, (_, i) => ({ d: addDays(from, i), n: 0, miss: false }));
  const at = Object.fromEntries(list.map((x) => [x.d, x]));
  for (const s of sessions) {
    const x = at[s.d]; if (!x || !keep(s)) continue;
    x.n++; if (s.status !== 'done' && s.d < today) x.miss = true;
  }
  return list;
}

/** Who an upcoming session belongs to once the case's lawyers are set: kept if he is still on the case, otherwise the first lawyer (a session from the import has none). */
export const sessionHolder = (s, lawyers = []) => (lawyers.length && (!s.h || !lawyers.includes(s.h)) ? lawyers[0] : s.h);

/**
 * Running cases (not closed, not an administrative work) with no coming session. Left out on purpose:
 * a case with a session that passed without a decision (record the decision first, it asks for the next date)
 * and a case with a deadline still open (the deadlines tab follows it). Oldest last session first.
 */

export function casesWithoutNext(cases, sessions, today) {
  const by = {}; for (const s of sessions) (by[s.caseId] ||= []).push(s);
  const out = [];
  for (const c of cases) {
    if (c.work || c.closed || c.pending) continue;
    const ss = withSummary(c, by[c.id] || []);
    if (ss.some((s) => s.status !== 'done')) continue;
    if (ss.some((s) => s.deadline?.due && !s.deadline.done)) continue;
    const status = caseStatus(c, ss);
    if (status === 'closed') continue;
    const last = ss.filter((s) => s.status === 'done').sort((a, b) => (a.d < b.d ? 1 : -1))[0] || null;
    out.push({ c, last, status });
  }
  return out.sort((a, b) => (a.last?.d || '') < (b.last?.d || '') ? -1 : (a.last?.d || '') > (b.last?.d || '') ? 1 : 0);
}

const byCircuit = (a, b) => String(a || '').localeCompare(String(b || ''), 'ar', { numeric: true });
/** Roll order: date, court, circuit (numbers compared as numbers). */
export const sortRoll = (items, circuitOf = (s) => s.circuit) => [...items].sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0) || (a.court || '').localeCompare(b.court || '', 'ar') || byCircuit(circuitOf(a), circuitOf(b)));

export const ROLL_HEAD = ['التاريخ', 'المحكمة', 'الدائرة', 'الدعوى', 'الموكل', 'الخصم', 'آخر قرار', 'المحامي'];
const lastDecision = (p) => (p ? `${p.decision || ''}${p.note ? ' — ' + p.note : ''}` : 'أول جلسة');
const detail = (s, { cIdx, ent, hol, prevOf }) => { const c = cIdx[s.caseId]; return { circuit: s.circuit || c?.circuit || '', title: caseTitle(c) || s.title || '', client: ent[c?.cc || s.cc]?.name || '', opp: c?.opponent || '', last: lastDecision(prevOf(s)), lawyer: hol[s.h]?.name || '' }; };

/** Rows for the Excel file (first row is the header). ctx: { cIdx, ent, hol, prevOf }. */
export function rollRows(items, ctx) {
  const circuitOf = (s) => s.circuit || ctx.cIdx[s.caseId]?.circuit;
  return [ROLL_HEAD, ...sortRoll(items, circuitOf).map((s) => { const x = detail(s, ctx); return [s.d, s.court || '', x.circuit, x.title, x.client, x.opp, x.last, x.lawyer]; })];
}

/** The roll as a WhatsApp message (*bold* is WhatsApp's own marking). */
export function rollText(label, items, ctx, office = '') {
  const circuitOf = (s) => s.circuit || ctx.cIdx[s.caseId]?.circuit;
  const lines = [`*رول جلسات ${label}*`]; if (office) lines.push(office);
  let court = null, n = 0;
  for (const s of sortRoll(items, circuitOf)) {
    if ((s.court || '—') !== court) { court = s.court || '—'; lines.push('', `*${court}*`); }
    const x = detail(s, ctx);
    lines.push(`${++n}) ${x.circuit ? `دائرة ${x.circuit} — ` : ''}${x.title}`);
    if (x.client || x.opp) lines.push(`   ${[x.client, x.opp].filter(Boolean).join(' ضد ')}`);
    lines.push(`   آخر قرار: ${x.last}`);
    if (x.lawyer) lines.push(`   المحامي: ${x.lawyer}`);
  }
  lines.push('', `الإجمالي: ${items.length} جلسة`);
  return lines.join('\n');
}
