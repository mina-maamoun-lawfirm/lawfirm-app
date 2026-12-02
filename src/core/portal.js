// Client portal (pure): what a client may see in his own phone app, built from the office's data.
// Rules the office relies on:
//  - only cases the office marked «ظاهرة للموكل» (case.portal === true) are in it, never an administrative work;
//  - internal notes, deadlines, the work number, the box, the lawyers' proposals never leave the office;
//  - a decision that is bad news (حكم / شطب / وقف, or any session carrying a judgment) is HELD: the client only
//    reads «المكتب سيتواصل معك»; it appears once the office publishes it (session.pub = true);
//  - the office can also hide any single decision (session.pub = false).
import { caseTitle, caseStatus, CASE_STATUS } from './cases.js';
import { feeStatus } from './calc.js';
import { companyDues } from './companies.js';
import { isCompany } from './archive.js';

export const PORTAL_VERSION = 1;
/** Decisions held until the lawyer has talked to the client. */
export const HOLD = new Set(['حكم', 'شطب', 'وقف']);
/** What each decision reads like for a client. Anything else is shown as the office wrote it. */
export const PLAIN = {
  'تأجيل للاطلاع': 'تأجلت الدعوى للاطلاع',
  'تأجيل لتقديم مستندات': 'تأجلت الدعوى لتقديم المستندات',
  'تأجيل للإعلان': 'تأجلت الدعوى لإعلان الخصم',
  'تأجيل للمذكرات': 'تأجلت الدعوى لتقديم المذكرات',
  'تأجيل لسداد الأمانة': 'تأجلت الدعوى لسداد الأمانة',
  'إحالة للخبراء': 'أُحيلت الدعوى إلى الخبراء',
  'إحالة لدائرة أخرى': 'أُحيلت الدعوى إلى دائرة أخرى',
  'حجز للحكم': 'حُجزت الدعوى للحكم',
  'مد أجل الحكم': 'تأجل النطق بالحكم',
  // shown only after the office publishes them
  'حكم': 'صدر حكم في الدعوى',
  'شطب': 'شُطبت الدعوى',
  'وقف': 'وُقفت الدعوى',
};
export const NEUTRAL = 'سيتواصل معك المكتب بنتيجة الجلسة';
export const plainDecision = (d) => PLAIN[d] || String(d || '').trim();

const n = (v) => +v || 0;
const r2 = (v) => Math.round(v * 100) / 100;

/** A decided session whose decision the client must not read yet (held bad news, or hidden by the office). */
export const isHeld = (s) => !!s && s.status === 'done' && !!s.decision && s.pub !== true && (s.pub === false || HOLD.has(s.decision) || !!s.judgment);
/** Held and still waiting for the office (not hidden on purpose): these are listed for the lawyer to publish. */
export const isWaiting = (s) => isHeld(s) && s.pub !== false;

/** The cases of a client that can be shown in the portal at all. */
export const portalCases = (ent, cases) => cases.filter((c) => c.cc === ent?.id && !c.work && !c.pending);

/** Decisions waiting to be published for a client: [{c, s}] newest first. */
export function heldDecisions(ent, cases, sessions) {
  const mine = new Map(portalCases(ent, cases).filter((c) => c.portal === true).map((c) => [c.id, c]));
  return sessions.filter((s) => mine.has(s.caseId) && isWaiting(s)).map((s) => ({ c: mine.get(s.caseId), s })).sort((a, b) => (a.s.d < b.s.d ? 1 : -1));
}

function caseView(c, all, today) {
  const done = all.filter((s) => s.status === 'done');
  const visible = all.filter((s) => !isHeld(s));
  const status = caseStatus(c, visible);
  const upcoming = all.filter((s) => s.status !== 'done' && s.d >= today).sort((a, b) => (a.d < b.d ? -1 : 1));
  const last = [...done].sort((a, b) => (a.d < b.d ? 1 : -1))[0];
  const history = [
    ...done.map((s) => (isHeld(s) ? { d: s.d, text: NEUTRAL, neutral: true } : { d: s.d, text: plainDecision(s.decision) || 'نُظرت الجلسة' })),
    // a session whose date passed without a recorded decision
    ...all.filter((s) => s.status !== 'done' && s.d < today).map((s) => ({ d: s.d, text: 'نُظرت الجلسة، جارٍ تسجيل القرار', neutral: true })),
  ].sort((a, b) => (a.d < b.d ? 1 : -1)).slice(0, 12);
  const nx = upcoming[0];
  const latest = [...all].sort((a, b) => (a.d < b.d ? 1 : -1))[0];
  return {
    id: c.id, title: caseTitle(c), kind: c.kind || '', degree: c.degree || '', court: c.court || '',
    circuit: (nx || latest || {}).circuit || c.circuit || '',
    role: c.clientRole || '', opp: c.opponent || '', oppRole: c.oppRole || '', subject: c.subject || '',
    status, statusText: last && isHeld(last) && !upcoming.length ? 'المكتب سيتواصل معك بآخر المستجدات' : CASE_STATUS[status] || '',
    next: nx ? { d: nx.d, circuit: nx.circuit || c.circuit || '', court: nx.court || c.court || '' } : null,
    history,
  };
}

/** The cases part of a client's portal: {cases, dues, office, name, type}. Days left are worked out on the phone from the dates, so the copy does not change every day. */
export function buildCases({ ent, cases, sessions, company, settings, today }) {
  const by = {}; for (const s of sessions) (by[s.caseId] ||= []).push(s);
  const mine = portalCases(ent, cases).filter((c) => c.portal === true).map((c) => caseView(c, by[c.id] || [], today))
    .sort((a, b) => (a.next ? 0 : 1) - (b.next ? 0 : 1) || (a.next?.d || '9').localeCompare(b.next?.d || '9'));
  const co = isCompany(ent);
  const dues = co && company ? companyDues(company, today).filter((x) => x.days <= 400).slice(0, 30).map((x) => ({ label: x.label, date: x.date, level: x.level })) : [];
  const o = settings?.office || {};
  return {
    v: PORTAL_VERSION, cc: ent.id, name: ent.name || '', type: co ? 'company' : 'person',
    cases: mine, dues,
    office: { name: o.name || '', phone: o.phone || '', address: o.address || '' },
  };
}

/** The money part: the fee agreements of the client, as he should read them. */
export function buildFees({ ent, fees, rows, dirIsCase, today }) {
  return fees.filter((f) => f.cc === ent.id).map((f) => {
    const s = feeStatus(f, rows, dirIsCase, fees, today);
    const sub = f.type === 'sub';
    const rem = r2(s.rem);
    const instNext = (s.inst || []).filter((x) => !x.covered && x.d).sort((a, b) => (a.d < b.d ? -1 : 1))[0];
    return {
      label: f.case || (sub ? 'اشتراك شهري' : 'أتعاب'), sub, d: f.d || '',
      agreed: sub ? r2(s.due) : r2(n(f.amt)), ded: r2(s.ded || 0), due: r2(s.due), paid: r2(s.paid), rem,
      state: rem === 0 ? 'done' : rem < 0 ? 'over' : s.paid > 0 ? 'part' : 'none',
      pays: (f.pays || []).filter((p) => n(p.amt) > 0).map((p) => ({ d: p.d || '', amt: r2(n(p.amt)) })).sort((a, b) => (a.d < b.d ? 1 : -1)).slice(0, 30),
      inst: (s.inst || []).filter((x) => x.d).map((x) => ({ d: x.d, amt: r2(n(x.amt)), covered: !!x.covered })),
      next: instNext ? { d: instNext.d, amt: r2(n(instNext.amt)) } : null,
    };
  }).sort((a, b) => (b.d || '').localeCompare(a.d || ''));
}

/** A short fingerprint of a part, to write only what changed (53-bit cyrb53 + length). */
export function fingerprint(obj) {
  const str = JSON.stringify(obj); let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36) + '.' + str.length.toString(36);
}

/** Login code → the e-mail used behind the scenes (the client never sees it). */
export const clientEmail = (code, domain) => `${String(code).trim().toLowerCase()}@${domain}`;
export const genClientCode = () => String(Math.floor(100000 + Math.random() * 900000));
const PW = 'abcdefghjkmnpqrstuvwxyz23456789';
export const genClientPassword = () => Array.from({ length: 6 }, () => PW[Math.floor(Math.random() * PW.length)]).join('');

/** The message the office sends the client with his login. */
export function loginMessage({ name, code, password, office, link }) {
  return `أهلًا ${name || ''}\nتم تفعيل حسابك على تطبيق ${office || 'المكتب'} لمتابعة قضاياك وحسابك.\n${link ? `نزّل التطبيق من هنا:\n${link}\n` : ''}كود الدخول: ${code}\nكلمة السر: ${password}\nيمكنك تغيير كلمة السر من داخل التطبيق.`;
}
