// Cases that are really administrative works (أعمال إدارية).
// The old program had no place for an administrative work, so each one was written as a case, with the office's own small
// internal number (under 100) where the case number goes. This finds them by that, and turns them into works without
// losing anything: the case keeps its own fields (kind, degree…) so it can be put back, and every session's decision is
// kept in its note. A lawsuit in a small court can have a small number too, so nothing is converted until the office ticks it.
import { FOLLOW } from './legal.js';
import { caseTitle } from './cases.js';
import { digitsOnly } from './works.js';

const squash = (s) => String(s ?? '').replace(/[ً-ْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();

/** The biggest number (exclusive) the office gave an administrative work in place of a case number. */
export const SMALL_NO = 100;
export const WORK_RULES = [
  { id: 'small', title: 'رقم صغير (أقل من ١٠٠) مكان رقم القضية', sure: false, why: 'الأعمال الإدارية بتاخد رقم داخلي صغير مكان رقم القضية. بس قضية في محكمة صغيرة ممكن يبقى رقمها صغير كمان، فشوف باقي البيانات وأشّر على اللي عمل إداري فعلًا.' },
  { id: 'blank', title: 'من غير رقم ولا محكمة', sure: true, why: 'مفيش محكمة ولا رقم دعوى، فمش قضية.' },
];

const SIGN = /صح[هة]\s*(توقيع|توكيل)/;
const typeFor = (subject) => (SIGN.test(squash(subject)) ? 'توثيق / صحة توقيع بالشهر العقاري' : 'أخرى');
const plainNo = (no) => { const t = String(no ?? '').trim(); return /^[\d٠-٩۰-۹]+$/.test(t) ? +digitsOnly(t) : NaN; };
const noYear = (c) => { const y = String(c.year ?? '').trim(); return !y || y === '1900' || y === '0'; };

/** {id, type, sure, why, noYear} when the case may be an administrative work; null when it looks like a lawsuit. */
export function suggestWork(c) {
  if (!c || c.work || c.notWork) return null;
  const n = plainNo(c.no);
  const noCourt = !squash(c.court) && !squash(c.no);
  const rule = noCourt ? WORK_RULES[1] : n > 0 && n < SMALL_NO ? WORK_RULES[0] : null;
  if (!rule) return null;
  return { id: rule.id, type: typeFor(c.subject), sure: rule.sure, why: rule.why, noYear: noYear(c) };
}

/** Every case that may be a work, grouped by rule (the sure group first). Each item: {c, ...suggestion}. */
export function workCandidates(cases = []) {
  const groups = new Map();
  for (const c of cases) {
    const s = suggestWork(c); if (!s) continue;
    const r = WORK_RULES.find((x) => x.id === s.id);
    const g = groups.get(s.id) || groups.set(s.id, { id: s.id, title: r.title, sure: r.sure, why: r.why, items: [] }).get(s.id);
    g.items.push({ c, ...s });
  }
  for (const g of groups.values()) g.items.sort((x, y) => (plainNo(x.c.no) || 0) - (plainNo(y.c.no) || 0) || String(x.c.year).localeCompare(String(y.c.year)));
  return [...groups.values()].sort((a, b) => (b.sure - a.sure));
}

/** What a decided session turns into on a work: a plain follow-up that remembers what was decided. */
function toFollowUp(s) {
  if (s.status !== 'done') return s;
  const { deadline, ...rest } = s;
  const said = [s.decision && s.decision !== 'تم' && s.decision !== FOLLOW ? s.decision : '', s.note].filter(Boolean).join(' — ');
  return { ...rest, decision: FOLLOW, note: said, was: { decision: s.decision || '', note: s.note || '', ...(deadline ? { deadline } : {}) } };
}

/**
 * The docs to save when a case becomes a work: {doc, sessions}. The case keeps all its own fields; the court becomes the body;
 * the opponent and the old case number go into the notes (a work has no opponent field). The internal number is the one
 * typed by hand (num = {ino, iyr}); with none, the work has no number until one is typed in the works list.
 */
export function convertToWork(c, sessions = [], type, num) {
  const old = [c.no ? `دعوى ${c.no}${c.year ? ' لسنة ' + c.year : ''}` : '', c.opponent ? `الخصم: ${c.opponent}` : ''].filter(Boolean).join(' — ');
  const notes = [c.notes, old && `كانت قضية: ${old}`].filter(Boolean).join(' — ');
  const doc = { ...c, work: true, workType: type, wasCase: true, wasNotes: c.notes || '', notes, ...(+num?.ino > 0 ? { ino: +num.ino, iyr: String(num.iyr) } : {}), stepsDone: c.stepsDone || [], imp: (c.imp || []).filter((f) => !/نوع الدعوى|رقم دعوى/.test(f)) };
  const out = sessions.filter((s) => s.caseId === c.id).map((s) => ({ ...toFollowUp(s), circuit: '', title: `${type}${doc.subject ? ' — ' + doc.subject : ''}` }));
  return { doc, sessions: out };
}

/** Put a converted work back as the case it was (the decisions and appeal deadlines come back). */
export function revertToCase(c, sessions = []) {
  const { work, workType, wasCase, wasNotes, stepsDone, ino, iyr, ...doc } = c;
  const out = sessions.filter((s) => s.caseId === c.id).map((s) => {
    const { was, ...rest } = s;
    const back = was ? { ...rest, decision: was.decision || 'تم', note: was.note ?? rest.note, ...(was.deadline ? { deadline: was.deadline } : {}) } : rest;
    return { ...back, title: caseTitle({ ...doc, work: false }) };
  });
  return { doc: { ...doc, work: false, notes: wasNotes ?? doc.notes }, sessions: out };
}

/** The settings to save so the new types and bodies exist in the lists: null when nothing is missing. */
export function listsAfter(L, docs) {
  const types = [...L.workTypes]; const bodies = [...L.bodies];
  const seen = (a, n) => a.some((x) => squash(x.name ?? x) === squash(n));
  let changed = false;
  for (const d of docs) {
    if (d.workType && !seen(types, d.workType)) { types.push({ name: d.workType, steps: [] }); changed = true; }
    if (d.court && !seen(bodies, d.court)) { bodies.push(d.court); changed = true; }
  }
  return changed ? { workTypes: types, bodies } : null;
}

