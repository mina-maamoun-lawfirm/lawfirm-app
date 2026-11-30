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
export const caseTitle = (c) => (!c ? '' : c.work ? `${c.workType || 'عمل إداري'}${c.subject ? ' — ' + c.subject : ''}` : `${c.no || '؟'}${c.year ? ' لسنة ' + c.year : ''}${c.kind ? ' ' + c.kind : ''}`);
