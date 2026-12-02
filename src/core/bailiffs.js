// «ورقة المحضرين»: every paper handed to a bailiffs' office (قلم المحضرين) — a case's announcement (إعلان) or a warning (إنذار) —
// until it comes back. Chosen when it comes back: «معلن» or «إجابة»; then «تم الاستلام» is ticked.
// A paper lights up when a case's session is near and it is still not back, or when it has been out for too long (days typed in the settings).
import { daysBetween } from './cases.js';
import { findCourt } from './legal.js';

export const KINDS = { case: 'قضية', warn: 'إنذار' };
// the keys stay as first saved (served / noans) so papers already recorded keep their status; only the words are the user's
export const STATUSES = { served: 'معلن', noans: 'إجابة' };
/** Days before the session when a paper that is still out starts to light up. */
export const BAILIFF_LEAD = 3;
/** Days since it was handed over after which a paper that is still out lights up (case or warning). 0 = never. */
export const BAILIFF_LATE = 20;

/** The two numbers typed in the settings (المُهَل والتنبيهات): {lead, late}. */
export function bailiffOpts(settings) {
  const a = settings?.alerts || {};
  const lead = +a.bailiffLead, late = a.bailiffLate == null || a.bailiffLate === '' ? BAILIFF_LATE : +a.bailiffLate;
  return { lead: lead > 0 ? lead : BAILIFF_LEAD, late: late >= 0 ? late : BAILIFF_LATE };
}

export const emptyPaper = (kind, handed) => ({ kind: kind === 'warn' ? 'warn' : 'case', court: '', office: '', no: '', cc: '', opp: '', handed: handed || '', session: '', status: '', got: false, gotAt: '', note: '' });

/** The bailiffs' offices set for a court in the settings. */
export const officesOf = (courts, courtName) => (findCourt(courts || [], courtName)?.bailiffs || []).map((b) => b.name).filter(Boolean);

/**
 * How urgent a paper that is still out is: late (session passed) · red (a day or less) · amber (within the lead, or out for `late` days) · '' (calm / back).
 * why: 'session' (a case's session is near) or 'age' (it has been with the bailiff too long, even with no session). days = to the session (cases), age = since handed over.
 */
export function paperLevel(p, today, opts) {
  const { lead, late } = { lead: BAILIFF_LEAD, late: BAILIFF_LATE, ...(opts || {}) };
  if (!p || p.got) return { level: '', days: null, age: null, why: '' };
  const days = p.kind === 'case' && p.session ? daysBetween(today, p.session) : null;
  const age = p.handed ? daysBetween(p.handed, today) : null;
  const bySession = days == null ? '' : days < 0 ? 'late' : days <= 1 ? 'red' : days <= lead ? 'amber' : '';
  if (bySession) return { level: bySession, days, age, why: 'session' };
  if (late > 0 && age != null && age >= late) return { level: 'amber', days, age, why: 'age' };
  return { level: '', days, age, why: '' };
}

/** Papers still out first (the nearest session first, warnings after the cases), then the ones that came back, newest first. */
export function sortPapers(list) {
  const key = (p) => (p.got ? '2' : '1') + (p.got ? '' : p.kind === 'case' && p.session ? '0' + p.session : '1' + (p.handed || ''));
  return [...list].sort((a, b) => {
    const ka = key(a), kb = key(b);
    if (a.got && b.got) return (b.gotAt || b.handed || '') < (a.gotAt || a.handed || '') ? -1 : 1;
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });
}

const RANK = { late: 0, red: 1, amber: 2 };
/** {rows: [{id, p, level, days, age, why}] for the papers still out that need a look (the most urgent first), count}. */
export function paperWatch(papers, today, opts) {
  const rows = [];
  for (const [id, p] of Object.entries(papers || {})) {
    const lv = paperLevel(p, today, opts);
    if (lv.level) rows.push({ id, p, ...lv });
  }
  rows.sort((a, b) => RANK[a.level] - RANK[b.level] || (a.days ?? 1e6) - (b.days ?? 1e6) || (b.age ?? 0) - (a.age ?? 0));
  return { rows, count: rows.length };
}

/** What to say about a level in words: «متأخر ٢ يوم» / «بكرة» / «بعد ٣ يوم». */
export const levelText = (days, num = String) => (days < 0 ? `الجلسة عدّت من ${num(-days)} يوم` : days === 0 ? 'الجلسة النهارده' : days === 1 ? 'الجلسة بكرة' : `الجلسة بعد ${num(days)} يوم`);

/** The words for a paper's level: the session (if that is why it lights up) or how long it has been out. */
export const paperTag = (lv, num = String) => (lv.why === 'age' ? `بقاله ${num(lv.age)} يوم عند المحضر` : levelText(lv.days, num));
