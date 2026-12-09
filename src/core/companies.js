// Companies: the people in a company with their roles and terms, the legal representative, registry / tax data and due dates (pure).
// A company's data lives in companies/{entityId}; the company itself is an entity of the client list (type «company»).
import { daysBetween } from './cases.js';
import { loose } from './lists.js';
import { poaTitle, isCompany } from './archive.js';
import { nameKey } from './merge.js';

export const FORMS = { sa: 'شركة مساهمة', llc: 'شركة ذات مسؤولية محدودة', one: 'شركة شخص واحد', lp: 'شركة توصية بسيطة', gp: 'شركة تضامن', sole: 'مؤسسة فردية', branch: 'فرع شركة أجنبية', other: 'أخرى' };
/** How the form reads in a legal sentence: «شركة النور (شركة مساهمة مصرية)». */
export const FORM_PHRASE = { sa: 'شركة مساهمة مصرية', llc: 'شركة ذات مسئولية محدودة', one: 'شركة شخص واحد', lp: 'شركة توصية بسيطة', gp: 'شركة تضامن', sole: 'مؤسسة فردية', branch: 'فرع شركة أجنبية', other: '' };
export const ROLES = {
  chair: 'رئيس مجلس الإدارة', vice: 'نائب رئيس مجلس الإدارة', md: 'العضو المنتدب', member: 'عضو مجلس إدارة', shareholder: 'مساهم',
  manager: 'مدير', mgrchair: 'رئيس مجلس المديرين', partner: 'شريك', owner: 'مالك', gp: 'شريك متضامن', lpartner: 'شريك موصي', attorney: 'مفوّض بالتوقيع',
};
export const ROLES_BY_FORM = {
  sa: ['chair', 'vice', 'md', 'member', 'shareholder', 'attorney'], llc: ['manager', 'mgrchair', 'partner', 'attorney'], one: ['owner', 'manager', 'attorney'],
  lp: ['gp', 'lpartner', 'attorney'], gp: ['gp', 'attorney'], sole: ['owner', 'attorney'], branch: ['manager', 'attorney'], other: ['manager', 'partner', 'member', 'owner', 'attorney'],
};
/** A person in one of these roles runs the company: he is a legal representative unless the box is unticked. */
export const REP_ROLES = new Set(['chair', 'md', 'manager', 'mgrchair', 'owner', 'gp']);
const BOARD = new Set(['chair', 'vice', 'md', 'member']);
const MGMT = new Set(['manager', 'mgrchair']);
/** Roles with a term (مدة): the date they end is a due date. */
export const TERM_ROLES = new Set([...BOARD, ...MGMT, 'attorney']);
export const SIGN_CHOICES = ['منفرد', 'مجتمعين', 'مع عضو آخر'];

/** Alerts start this many days ahead (an item can set its own); red from half of it, at most 30 days. */
export const COMPANY_LEAD = 60;
/** The commercial register is renewed every 5 years. */
export const REG_YEARS = 5;
const addYears = (d, n) => { const [y, m, dd] = d.split('-').map(Number); const t = new Date(Date.UTC(y + n, m - 1, dd)); if (t.getUTCMonth() !== m - 1) t.setUTCDate(0); return t.toISOString().slice(0, 10); };
/** The renewals of the commercial register counted from the date the company was entered in it (reg.date): each period is
 *  5 years less one day (registered 10/5/2011 → renew by 9/5/2016, then 9/5/2021…). */
const regEnd = (from, k = 1) => addDays(addYears(from, REG_YEARS * k), -1);
export const regRenewals = (date, until) => { const out = []; if (!date) return out; for (let k = 1; k < 60; k++) { const d = regEnd(date, k); out.push(d); if (d > until) break; } return out; };
/** Next renewal of the commercial register.
 *  With the registration date: the next renewal after the last one marked renewed (reg.done); with none marked, the latest
 *  one that fell due. A renewal not marked stays due (late) until «اتجدد» is pressed, however long ago it was.
 *  Without it (older companies): 5 years after the last renewal recorded, or a «next renewal» typed by hand. */
export const regNext = (co, today = new Date().toISOString().slice(0, 10)) => {
  const r = co?.reg || {};
  if (r.date) {
    // a renewal stays due (late, however long) until «اتجدد» marks it done; with none marked, the latest one that is due
    if (r.done) return regRenewals(r.date, r.done).find((d) => d > r.done) || regEnd(r.date);
    const list = regRenewals(r.date, today), past = list.filter((d) => d < today);
    return past.length ? past[past.length - 1] : list[0];
  }
  return r.last ? regEnd(r.last) : r.renew || '';
};
const addDays = (d, n) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
export const redAt = (lead) => Math.min(30, Math.floor((+lead || COMPANY_LEAD) / 2));
export const REPEATS = { none: 'مرة واحدة', monthly: 'كل شهر', quarterly: 'كل 3 شهور', yearly: 'كل سنة' };
const STEP = { monthly: 1, quarterly: 3, yearly: 12 };
/** Quick adds for the due dates (the repeat is only a suggestion: the lawyer checks it). */
export const DUE_PRESETS = [
  { title: 'إقرار القيمة المضافة', repeat: 'monthly', lead: 10 }, { title: 'كشوف المرتبات للضرائب', repeat: 'quarterly', lead: 15 },
  { title: 'الإقرار الضريبي السنوي', repeat: 'yearly', lead: 60 }, { title: 'تجديد رخصة التشغيل', repeat: 'yearly', lead: 60 },
  { title: 'تجديد السجل الصناعي', repeat: 'none', lead: 60 }, { title: 'تجديد بطاقة الاستيراد والتصدير', repeat: 'none', lead: 60 },
  { title: 'تجديد العلامة التجارية', repeat: 'none', lead: 180 }, { title: 'انتهاء عقد إيجار المقر', repeat: 'none', lead: 90 },
  { title: 'تجديد وثيقة التأمين', repeat: 'yearly', lead: 30 },
];

export const emptyCompany = (form = 'other') => ({ form, people: [], reg: {}, tax: {}, custom: [] });

// ---------------------------------------------------------------- dates
/** Last day of month m (1-12; above 12 goes into the next year) of year y. */
export const endOfMonth = (y, m) => new Date(Date.UTC(y + Math.floor((m - 1) / 12), ((m - 1) % 12) + 1, 0)).toISOString().slice(0, 10);
/** d + n months, the day kept (or the month's last day when it is shorter). */
export function addMonths(d, n) {
  const y = +d.slice(0, 4), m = +d.slice(5, 7) - 1, day = +d.slice(8, 10);
  const t = new Date(Date.UTC(y, m + n, 1)); const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), Math.min(day, last))).toISOString().slice(0, 10);
}
const level = (days, lead) => (days < 0 ? 'late' : days <= redAt(lead) ? 'red' : days <= (+lead || COMPANY_LEAD) ? 'amber' : 'calm');

// ---------------------------------------------------------------- people and the legal representative
const isActive = (p, today) => (!p.from || p.from <= today) && (!p.to || p.to >= today);
export const activePeople = (co, today) => (co?.people || []).filter((p) => isActive(p, today));
export const legalReps = (co, today) => activePeople(co, today).filter((p) => p.rep);

/** The sentence a lawyer puts in a petition or a notice: «شركة كذا (شركة مساهمة مصرية) ويمثلها قانونًا السيد/ فلان بصفته رئيس مجلس الإدارة». */
export function repLine(name, co, today, nameOf) {
  const reps = legalReps(co, today);
  if (!reps.length) return '';
  const f = FORM_PHRASE[co?.form] || '';
  const one = (p) => `${p.fem ? 'السيدة' : 'السيد'}/ ${nameOf(p.cc)}${ROLES[p.role] ? ` بصفت${p.fem ? 'ها' : 'ه'} ${ROLES[p.role]}` : ''}`;
  return `${f ? `${name} (${f})` : name} ويمثلها قانونًا ${reps.length > 1 ? 'كل من ' : ''}${reps.map(one).join(' و')}`;
}

/** Companies a person is in (any role): [{id (company), role, active, rep}] — for the person's own screen. */
export function companiesOfPerson(personId, companies, today) {
  const out = [];
  for (const [id, co] of Object.entries(companies || {})) for (const p of co.people || []) if (p.cc === personId) out.push({ id, role: p.role, active: isActive(p, today), rep: !!p.rep });
  return out;
}

// ---------------------------------------------------------------- due dates
/** The annual general assembly of a joint-stock company: within 6 months of the end of the financial year (only when the year-end month is entered). */
export function nextGa(co, today) {
  if (co?.form !== 'sa' || !+co.fyEnd) return null;
  const m = +co.fyEnd, y0 = +today.slice(0, 4), last = co.ga?.last || '';
  for (let y = endOfMonth(y0, m) <= today ? y0 : y0 - 1; y <= y0 + 1; y++) {
    if (last && last > endOfMonth(y, m)) continue; // an assembly was held after that year ended
    return { year: y, date: endOfMonth(y, m + 6) };
  }
  return null;
}

/** The next date of a custom item (null when done). */
export const customDate = (it) => (it.done || !it.date ? null : it.date);

/** Every due date of a company, nearest first: {key, src, label, date, days, lead, level (late/red/amber/calm), itemId?}. */
export function companyDues(co, today) {
  if (!co) return [];
  const out = [];
  const push = (o) => { const days = daysBetween(today, o.date); const lead = o.lead || COMPANY_LEAD; out.push({ lead, ...o, days, level: level(days, lead) }); };
  const regDue = regNext(co, today);
  if (regDue) push({ key: 'reg', src: 'reg', label: 'تجديد السجل التجاري', date: regDue, lead: +co.reg?.lead || COMPANY_LEAD });
  // terms: a group (the board, the managers) is due when its active members' terms end; a group with only ended members is a late reminder to record the new one
  const groups = [['board', (p) => BOARD.has(p.role), 'مجلس الإدارة'], ['mgmt', (p) => MGMT.has(p.role), 'المديرين'], ['att', (p) => p.role === 'attorney', '']];
  for (const [g, inGroup, gName] of groups) {
    const all = (co.people || []).filter((p) => inGroup(p) && p.to);
    const act = all.filter((p) => isActive(p, today));
    if (act.length) {
      if (g === 'board') {
        const by = {}; for (const p of act) (by[p.to] ||= []).push(p);
        for (const [date, ps] of Object.entries(by)) push({ key: `term-${g}-${date}`, src: 'term', label: ps.length > 1 ? `انتهاء مدة مجلس الإدارة وتجديد الثقة (${ps.length} أعضاء)` : `انتهاء مدة ${ROLES[ps[0].role]} وتجديد الثقة`, date, people: ps.map((p) => p.cc) });
      } else for (const p of act) push({ key: `term-${p.id || p.cc}-${p.to}`, src: 'term', label: g === 'att' ? 'انتهاء التفويض بالتوقيع' : `انتهاء مدة ${ROLES[p.role]}`, date: p.to, people: [p.cc] });
    } else if (all.length && g !== 'att' && !(co.people || []).some((p) => inGroup(p) && !p.to && isActive(p, today))) {
      const date = all.map((p) => p.to).sort().pop();
      push({ key: `term-${g}-ended`, src: 'term', label: `مدة ${gName} انتهت. سجّل التشكيل الجديد`, date });
    }
  }
  const ga = nextGa(co, today);
  if (ga) push({ key: 'ga', src: 'ga', label: `الجمعية العامة العادية السنوية (عن سنة ${ga.year})`, date: ga.date });
  for (const it of co.custom || []) { const d = customDate(it); if (d) push({ key: `c-${it.id}`, src: 'custom', itemId: it.id, label: it.title, date: d, lead: +it.lead || COMPANY_LEAD, repeat: it.repeat || 'none' }); }
  return out.sort((a, b) => a.days - b.days);
}
/** The dues that need attention now (late, red or amber). */
export const warnDues = (co, today) => companyDues(co, today).filter((d) => d.level !== 'calm');

/** «Done» on a custom item: a repeating one moves to its next date, a one-off is closed. */
export function markDone(it, today) {
  const n = STEP[it.repeat];
  if (!n) return { ...it, done: true, doneAt: today };
  let d = addMonths(it.date, n); while (d < today) d = addMonths(d, n);
  return { ...it, date: d, lastDone: today };
}

// ---------------------------------------------------------------- what is wrong with a company's file
/** The powers of attorney of a company: linked to it, or issued on its behalf (the «بالصفة عن» text matches its name). */
export function poasOf(ent, poas = []) {
  // its own name and the names merged into it (a POA written «بصفته عن» an older spelling still belongs to it);
  // compared plain and without the company words («شركة»، «مصر»، «ش.م.م»…)
  const names = [ent?.name, ...(ent?.aka || [])].filter(Boolean);
  const keys = names.flatMap((x) => [loose(x), nameKey(x, true)]).filter((k) => k.length >= 5);
  const near = (o) => !!o && keys.some((n) => o === n || (o.length >= 5 && (o.includes(n) || n.includes(o))));
  const onBehalf = (p) => { const t = String(p.onBehalf || ''); return near(loose(t)) || near(nameKey(t, true)); };
  return poas.filter((p) => !p.pending && ((p.ccs || []).includes(ent.id) || (p.onBehalf && onBehalf(p))));
}

/**
 * Problems in a company's file, most serious first: [{k, level: 'red' | 'amber', text, ...}]
 *  norep (no legal representative in force) · repended (a power of attorney in force was issued by a person whose capacity ended).
 * Without a file (co = null) only «nofile» can come out, when the company has running cases.
 */
export function companyIssues(ent, co, { poas = [], cases = [], today, nameOf = (id) => id } = {}) {
  const out = [];
  const live = cases.filter((c) => c.cc === ent.id && !c.pending && !c.closed);
  const mine = poasOf(ent, poas).filter((p) => p.status === 'ساري');
  if (!co) { if (live.length) out.push({ k: 'nofile', level: 'amber', text: `عليها ${live.length} قضية شغالة ومفيش ملف بيانات ولا ممثل قانوني مسجّل` }); return out; }
  if (!legalReps(co, today).length) {
    const busy = live.length || mine.length;
    out.push({ k: 'norep', level: busy ? 'red' : 'amber', text: busy ? 'مفيش ممثل قانوني ساري وعليها قضايا أو توكيلات شغالة' : 'مفيش ممثل قانوني ساري' });
  }
  for (const p of mine) for (const cc of (p.ccs || []).filter((x) => x !== ent.id)) {
    const row = (co.people || []).filter((x) => x.cc === cc);
    if (row.length && !row.some((x) => isActive(x, today) && x.rep) && row.every((x) => x.to && x.to < today))
      out.push({ k: 'repended', level: 'red', poa: p, text: `التوكيل ${poaTitle(p)} صادر من ${nameOf(cc)} وصفته في الشركة انتهت ${row.map((x) => x.to).sort().pop()}` });
  }
  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === 'red' ? -1 : 1));
}

/**
 * Everything the office has to watch across the companies: the due dates that came near and the problems in the files.
 * rows: [{ent, co, dues: [...warn], issues: [...]}], companies without anything to say left out; most urgent first.
 * count = the dues that came near + the red problems (the number for the badge).
 */
export function companyWatch(entities, companies, { poas = [], cases = [], today, nameOf, officeCc } = {}) {
  const rows = []; let count = 0;
  for (const ent of entities) {
    if (ent.type === 'office' || ent.off || ent.noFile || ent.partner || ent.id === officeCc || !isCompany(ent)) continue;
    const co = companies?.[ent.id] || null;
    if (!co && !(cases || []).some((c) => c.cc === ent.id && !c.pending && !c.closed)) continue;
    const dues = warnDues(co, today), issues = companyIssues(ent, co, { poas, cases, today, nameOf });
    if (!dues.length && !issues.length) continue;
    count += dues.length + issues.filter((i) => i.level === 'red').length;
    rows.push({ ent, co, dues, issues, rank: Math.min(dues.length ? dues[0].days : 9999, issues.some((i) => i.level === 'red') ? -1 : 9999) });
  }
  return { rows: rows.sort((a, b) => a.rank - b.rank), count };
}

/** Steps when a legal representative changes (as tasks for a lawyer). */
export const REP_CHANGE_STEPS = ['تحديث السجل التجاري بالممثل القانوني الجديد', 'تحديث البطاقة الضريبية', 'تحديث بيانات التأمينات الاجتماعية', 'إخطار البنوك بتغيير المفوضين بالتوقيع', 'مراجعة قضايا الشركة وتوكيلاتها وتحديث الصفة'];

