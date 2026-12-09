// Cases, sessions and appeal deadlines (pure).
const DAY = 864e5;
export const addDays = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / DAY);

export const CASE_KINDS = ['مدني', 'عمال', 'تجاري', 'اقتصادي', 'أحوال شخصية', 'إيجارات', 'جنح', 'جنايات', 'مستعجل', 'إداري', 'تنفيذ', 'أخرى'];
export const DEGREES = ['أول درجة', 'استئناف', 'نقض'];
export const CASE_STATUS = { open: 'متداولة', reserved: 'محجوزة للحكم', judged: 'صدر فيها حكم', struck: 'مشطوبة', stopped: 'موقوفة', closed: 'منتهية' };
export const DECISIONS = ['تأجيل للاطلاع', 'تأجيل لتقديم مستندات', 'تأجيل للإعلان', 'تأجيل للمذكرات', 'تأجيل لسداد الأمانة', 'إحالة للخبراء', 'حجز للحكم', 'مد أجل الحكم', 'شطب', 'وقف', 'حكم'];

/** Default deadlines (days). Editable in settings; always check them against the law that applies. */
export const DEFAULT_DEADLINES = [
  { id: 'app', name: 'استئناف (مدني / تجاري / عمال / أحوال شخصية)', days: 40 },
  { id: 'appU', name: 'استئناف حكم مستعجل', days: 15 },
  { id: 'cass', name: 'طعن بالنقض', days: 60 },
  { id: 'rev', name: 'التماس إعادة النظر', days: 40 },
  { id: 'appM', name: 'استئناف جنح ومخالفات', days: 10 },
  { id: 'opp', name: 'معارضة في حكم غيابي (من الإعلان)', days: 10 },
  { id: 'renew', name: 'تجديد من الشطب', days: 60 },
];
export const deadlineTypes = (settings) => (settings?.deadlines?.length ? settings.deadlines : DEFAULT_DEADLINES);

/** Which deadline normally follows a judgment / strike-out in this case. */
export function suggestDeadline(caseDoc, decision) {
  if (decision === 'شطب') return 'renew';
  const k = caseDoc?.kind, g = caseDoc?.degree || 'أول درجة';
  if (g === 'نقض') return '';
  if (g === 'استئناف') return 'cass';
  if (k === 'جنح') return 'appM';
  if (k === 'مستعجل') return 'appU';
  return 'app';
}
export function deadlineFor(typeId, from, settings) {
  const t = deadlineTypes(settings).find((x) => x.id === typeId);
  return t ? { type: t.id, name: t.name, from, due: addDays(from, +t.days || 0) } : null;
}

/** Status of a case from its sessions (latest decided session wins). */
export function caseStatus(caseDoc, sessions) {
  if (caseDoc?.closed) return 'closed';
  sessions = withSummary(caseDoc, sessions);
  const done = sessions.filter((s) => s.status === 'done').sort((a, b) => (a.d < b.d ? 1 : -1));
  const up = sessions.filter((s) => s.status !== 'done').sort((a, b) => (a.d < b.d ? -1 : 1));
  const last = done[0];
  if (!last) return 'open';
  if (last.decision === WORK_DONE && !up.length) return 'closed';
  if (last.decision === 'حكم') return 'judged';
  if (last.decision === 'حجز للحكم' || last.decision === 'مد أجل الحكم') return up.length ? 'reserved' : 'reserved';
  if (last.decision === 'شطب' && !up.length) return 'struck';
  if (last.decision === 'وقف' && !up.length) return 'stopped';
  return 'open';
}

/** Deadlines still running (from decided sessions), soonest first. */
export function openDeadlines(sessions, today) {
  const out = [];
  for (const s of sessions) {
    const dl = s.deadline;
    if (!dl?.due || dl.done) continue;
    out.push({ ...dl, session: s, left: daysBetween(today, dl.due) });
  }
  return out.sort((a, b) => a.left - b.left);
}

/** Sessions whose date passed with no decision recorded. */
/** Sessions that passed with no decision. One whose decision is already sent for approval (pd) is not «missing». */
export const missingDecisions = (sessions, today) => sessions.filter((s) => s.status !== 'done' && !s.pd && s.d < today).sort((a, b) => (a.d < b.d ? -1 : 1));

export const WORK_DONE = 'انتهى العمل';
/** A work's name: its type and subject; a type of «أخرى» (or none) says nothing, so the subject alone. */
export const workTitle = (c) => { const t = c.workType && c.workType !== 'أخرى' ? c.workType : ''; return t && c.subject ? `${t} — ${c.subject}` : (t || c.subject || 'عمل إداري'); };
export const caseTitle = (c) => (!c ? '' : c.work ? workTitle(c) : `${c.no || '؟'}${c.year ? ' لسنة ' + c.year : ''}${c.kind ? ' ' + c.kind : ''}`);

// ---------- sessions grouped by case, built once per sessions array (an office has thousands of each:
// filtering all sessions again for every case made big screens take seconds)
const _byCase = new WeakMap();
const NONE = Object.freeze([]);
/** Map caseId → its sessions (in the order given). Rebuilt only when a new sessions array comes in. */
export function sessionsByCase(sessions) {
  let m = _byCase.get(sessions);
  if (!m) { m = new Map(); for (const s of sessions) { let a = m.get(s.caseId); if (!a) m.set(s.caseId, (a = [])); a.push(s); } _byCase.set(sessions, m); }
  return m;
}
/** The sessions of one case. Shared — copy before sorting in place. */
export const sessionsOf = (sessions, caseId) => sessionsByCase(sessions).get(caseId) || NONE;

// ---------- what a case keeps about its old sessions
// The apps load only recent sessions (the last SESS_WINDOW days), every upcoming one and every one still waiting for its decision,
// so they don't read years of sessions each time they open. What a case needs from its older sessions — the last decision
// (its status) and, for a work, the steps done by follow-ups — is kept on the case as `sx`, refreshed whenever a decision is saved.
export const SESS_WINDOW = 120;
export const sessionsSince = (today) => addDays(today, -SESS_WINDOW);

/** The summary of a case from all its sessions: {last: the latest decided session, steps: decision → {d, h} (works), n: decided count}. */
export function caseSummary(sessions) {
  const done = sessions.filter((s) => s.status === 'done' && s.d).sort((a, b) => (a.d < b.d ? 1 : -1));
  const l = done[0];
  const steps = {};
  for (const s of [...done].reverse()) if (s.decision) steps[s.decision] = { d: s.d, h: s.att || s.h || '' };
  return {
    n: done.length,
    last: l ? JSON.parse(JSON.stringify({ id: l.id || '', d: l.d, decision: l.decision || '', judgment: l.judgment ? { outcome: l.judgment.outcome || '' } : undefined, circuit: l.circuit || '', court: l.court || '' })) : null,
    steps,
  };
}

/** The case's sessions plus, when the latest decision is older than what was loaded, that decision (from the summary). */
export function withSummary(c, sessions) {
  const l = c?.sx?.last;
  if (!l || !l.d) return sessions;
  for (const s of sessions) if (s.status === 'done' && (s.id === l.id || s.d >= l.d)) return sessions;
  return [...sessions, { ...l, caseId: c.id, status: 'done', h: '', fromSummary: true }];
}

/**
 * Sessions of court cases apart from the follow-ups of administrative works (both live in «sessions»), so each list shows
 * its own: the sessions pages show court sessions only, the works pages the works' follow-ups. Cached per (sessions, cases).
 */
const splitCache = new WeakMap();
export function splitSessions(sessions = [], cases = []) {
  const hit = splitCache.get(sessions);
  if (hit && hit.cases === cases) return hit.v;
  const work = new Set();
  for (const c of cases || []) if (c.work) work.add(c.id);
  const v = { court: [], work: [] };
  for (const s of sessions || []) (work.has(s.caseId) ? v.work : v.court).push(s);
  splitCache.set(sessions, { cases, v });
  return v;
}
export const courtSessions = (sessions, cases) => splitSessions(sessions, cases).court;
export const workSessions = (sessions, cases) => splitSessions(sessions, cases).work;
