// A lawyer never changes a case, adds a session or records a decision by himself: he sends a proposal
// (collection «caseedits») and the office approves or rejects it. Nothing here touches the database.

export const KINDS = { case: 'تعديل بيانات القضية', session: 'جلسة جديدة', decision: 'قرار جلسة', note: 'ملاحظة متابعة', step: 'خطوة / ورقة', resched: 'تغيير ميعاد' };

/** Fields a lawyer may propose to change, in the order they are shown. «closed» is the closing / re-opening of the file. */
export const CASE_FIELDS = ['no', 'year', 'court', 'circuit', 'kind', 'degree', 'cc', 'clientRole', 'opponent', 'oppRole', 'subject', 'lawyers', 'poa', 'poaId', 'box', 'notes', 'closed'];
export const WORK_FIELDS = ['no', 'year', 'workType', 'court', 'cc', 'subject', 'lawyers', 'poa', 'poaId', 'box', 'notes', 'stepsDone', 'closed'];
export const FIELD_LABEL = {
  no: 'رقم الدعوى', year: 'لسنة', court: 'المحكمة', circuit: 'الدائرة', kind: 'النوع', degree: 'الدرجة', cc: 'الموكل', clientRole: 'صفة الموكل', opponent: 'الخصم', oppRole: 'صفة الخصم',
  subject: 'الموضوع', lawyers: 'المحامين', poa: 'التوكيل', poaId: 'التوكيل (من الدفتر)', box: 'مكان الملف', notes: 'ملاحظات', closed: 'حالة الملف', workType: 'نوع العمل', stepsDone: 'الخطوات اللي خلصت',
};
export const fieldsOf = (c) => (c?.work ? WORK_FIELDS : CASE_FIELDS);

const clean = (v) => (Array.isArray(v) ? v.map((x) => String(x)) : typeof v === 'boolean' ? v : String(v ?? '').replace(/\s+/g, ' ').trim());
const same = (a, b) => {
  const x = clean(a), y = clean(b);
  if (Array.isArray(x) || Array.isArray(y)) return JSON.stringify([...(Array.isArray(x) ? x : x ? [x] : [])].sort()) === JSON.stringify([...(Array.isArray(y) ? y : y ? [y] : [])].sort());
  if (typeof x === 'boolean' || typeof y === 'boolean') return !!x === !!y;
  return x === y;
};

/** What differs between the case as it is and the form the lawyer filled: only the allowed fields, only real changes. */
export function diffCase(orig, next, fields = fieldsOf(orig)) {
  const out = {};
  for (const f of fields) if (!same(orig?.[f], next?.[f])) out[f] = clean(next?.[f] ?? (f === 'lawyers' || f === 'stepsDone' ? [] : f === 'closed' ? false : ''));
  return out;
}

/** The case with an approved proposal applied. */
export function applyChanges(c, changes) {
  const out = { ...c };
  for (const [k, v] of Object.entries(changes || {})) { if (v === '' && k === 'poaId') delete out[k]; else out[k] = v; }
  if ('closed' in (changes || {})) { if (out.closed && !c?.closed) out.closedAt = Date.now(); else if (!out.closed) delete out.closedAt; } // when it was closed, for the monthly report
  return out;
}

/** Pending proposals grouped the way the screens need them. */
export function indexEdits(edits = []) {
  const pending = edits.filter((e) => e.status === 'pending');
  const byCase = {}; const decisionOf = {};
  for (const e of edits) (byCase[e.caseId] ||= []).push(e);
  for (const e of pending) if (e.kind === 'decision' && e.sessionId) decisionOf[e.sessionId] = e;
  return { pending, byCase, decisionOf };
}

/** Sessions with a decision already sent for approval are marked (pd), so they stop showing as «no decision yet». */
export const markPending = (sessions, edits) => {
  const { decisionOf } = indexEdits(edits);
  return sessions.map((s) => (decisionOf[s.id] ? { ...s, pd: decisionOf[s.id].id || true } : s));
};

/** Validation of the date a lawyer proposes for a new session. */
export const sessionProblem = (d, today = '') => (!d ? 'اختار التاريخ' : today && d < today ? 'التاريخ فات' : '');
