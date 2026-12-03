// Cases that are really administrative works (أعمال إدارية).
// The old program kept everything as «cases» with sessions, so some papers that are not lawsuits came in as cases
// (an inheritance deed, an executive formula, erasing records, a labour-office complaint…). This finds them from what
// they are called, and turns them into works without losing anything: the case keeps its own fields (kind, degree…)
// so it can be put back, and every session's decision is kept in its note.
import { FOLLOW } from './legal.js';
import { caseTitle } from './cases.js';

const squash = (s) => String(s ?? '').replace(/[ً-ْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();

/**
 * What a case may really be, by its title. `sure` = not a lawsuit by nature (ticked in the review window);
 * the rest look like lawsuits too (a signature-authentication suit has a court number and a judgment), so the
 * office decides, one by one.
 */
export const WORK_RULES = [
  { id: 'inherit', type: 'إعلام وراثة', sure: true, re: /وراث|اعلام شرعي|اشهاد|وفا[هة](\s|$)/, why: 'إعلام الوراثة طلب من غير خصومة (ضبط وإشهاد) مش دعوى' },
  { id: 'exec', type: 'صيغة تنفيذية', sure: true, re: /صيغ[هة]\s*تنف/, why: 'استصدار الصيغة التنفيذية إجراء على حكم موجود' },
  { id: 'erase', type: 'محو أحكام', sure: false, re: /^محو(\s|$)|محو\s*(ال)?احكام/, why: 'محو الأحكام إجراء، بس اتنظر قدام مجلس الدولة وصدر فيه قرار — راجعها' },
  { id: 'labour', type: 'شكوى مكتب عمل', sure: true, re: /مكتب\s*عمل/, why: 'شكوى إدارية قدام مكتب العمل' },
  { id: 'sign', type: 'صحة توقيع بالمحكمة', sure: false, re: /صح[هة]\s*(توقيع|توكيل)/, why: 'دعوى صحة التوقيع ليها رقم وجلسات وحكم — شوفها واحدة واحدة' },
  { id: 'seal', type: 'فك أختام', sure: false, re: /(فك|فض)\s*(ال)?(اختام|اخام)/, why: 'ممكن تكون إجراء إداري وممكن تكون جنحة — راجعها' },
  { id: 'insur', type: 'مخالفة تأمينات', sure: false, re: /مخالف[هة]\s*تامينات/, why: 'راجعها: ممكن تكون محضر إداري' },
];

/** A case with no court and no number was never a lawsuit. */
const NO_COURT = 'من غير محكمة ولا رقم دعوى';

/** {id, type, sure, why} when the case looks like an administrative work; null when it looks like a lawsuit. */
export function suggestWork(c) {
  if (!c || c.work || c.notWork) return null;
  const t = squash(c.subject);
  if (!t || t === '.') return null;
  const rule = WORK_RULES.find((r) => r.re.test(t));
  if (!rule) return null;
  const noCourt = !squash(c.court) && !squash(c.no);
  // with no court and no number the signature paper was done at the notary, not in court
  const type = noCourt && rule.id === 'sign' ? 'توثيق / صحة توقيع بالشهر العقاري' : rule.type;
  return { id: rule.id, type, sure: rule.sure || noCourt, why: noCourt ? NO_COURT : rule.why };
}

/** Every case that looks like a work, grouped by rule (the sure groups first). Each item: {c, ...suggestion}. */
export function workCandidates(cases = []) {
  const groups = new Map();
  for (const c of cases) {
    const s = suggestWork(c); if (!s) continue;
    const g = groups.get(s.id) || groups.set(s.id, { id: s.id, type: s.type, sure: true, why: WORK_RULES.find((r) => r.id === s.id).why, items: [] }).get(s.id);
    g.items.push({ c, ...s }); if (!s.sure) g.sure = false;
  }
  const order = WORK_RULES.map((r) => r.id);
  return [...groups.values()].sort((a, b) => (b.sure - a.sure) || (order.indexOf(a.id) - order.indexOf(b.id)));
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

