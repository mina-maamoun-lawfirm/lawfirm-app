// Archive (الحفظ): boxes, archived files and their movement; power of attorney book (دفتر التوكيلات).
import { loose } from './lists.js';

export const FILE_STATUS = ['بالحفظ', 'خرج مؤقتا', 'تم تسليمه للموكل', 'تم إعدامه'];
export const FILE_TYPES = ['قضية', 'عمل إداري', 'عقد', 'أوراق موكل', 'أوراق شركات', 'إجراءات وإنذارات', 'أخرى'];
export const LAST_DONE = ['قبول الدعوى', 'رفض الدعوى', 'عدم قبول', 'شطب الدعوى', 'قبول ورفض وتأييد', 'قبول وإلغاء وتعديل', 'تم', 'حفظ'];
export const POA_STATUS = ['ساري', 'ملغي', 'منتهي'];
export const POA_ORIGIN = ['بالمكتب', 'مودع في قضية', 'مع الموكل', 'مفقود'];
export const POA_CAPACITY = ['عن نفسه', 'بالصفة', 'عن نفسه وبالصفة'];

const tidy = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
// Excel dates come back a few seconds before midnight sometimes; round to the nearest day (local time).
const p2 = (n) => String(n).padStart(2, '0');
export const ymd = (d) => { if (!(d instanceof Date)) return tidy(d).slice(0, 10); const x = new Date(d.getTime() + 432e5); return `${x.getFullYear()}-${p2(x.getMonth() + 1)}-${p2(x.getDate())}`; };
export const addYears = (d, n) => (d && n ? `${+d.slice(0, 4) + +n}${d.slice(4)}` : '');

/** Files that still take a place in a box (a destroyed file frees its place; numbers are never reused). */
const inBox = (f) => f.status !== 'تم إعدامه';
export function nextNo(files, box) { let m = 0; for (const f of files) if (f.box === box && +f.no > m) m = +f.no; return m + 1; }
export const noTaken = (files, box, no, exceptId) => files.some((f) => f.box === box && +f.no === +no && f.id !== exceptId);

export function boxStats(boxes, files) {
  return boxes.map((b) => {
    const fs = files.filter((f) => f.box === b.name && !f.pending);
    const count = fs.filter(inBox).length;
    return { ...b, count, free: b.capacity ? Math.max(0, +b.capacity - count) : null, next: nextNo(fs, b.name), out: fs.filter((f) => f.status === 'خرج مؤقتا').length };
  });
}

/** Files out with someone longer than the allowed days. */
export function overdueOut(files, days, today) {
  if (!days) return [];
  return files.filter((f) => f.status === 'خرج مؤقتا' && f.moveDate && (Date.parse(today) - Date.parse(f.moveDate)) / 864e5 > days);
}
export const dueForReview = (files, today) => files.filter((f) => f.review && f.review <= today && f.status === 'بالحفظ');

export const fileKey = (f, entName = '') => loose([entName || f.client, f.opponent, f.caseNo, f.year, f.court, f.subject, f.box, f.last].join(' '));

// ---------------------------------------------------------------- power of attorney
export function poaText(p) {
  return `بموجب ${p.type || 'توكيل'} رقم ${p.no || '…'}${p.letter ? ` حرف ${p.letter}` : ''}${p.year ? ` لسنة ${p.year}` : ''}${p.office ? ` ${p.office}` : ''}`;
}
export const poaTitle = (p) => `${p.no || '؟'}${p.letter ? ' ' + p.letter : ''}${p.year ? ' / ' + p.year : ''}`;
export const poaKey = (p) => loose([p.seq, p.no, p.letter, p.year, p.office, p.type, ...(p.names || []), p.onBehalf, ...(p.agents || [])].join(' '));

// ---------------------------------------------------------------- matching names to clients
/** Finds the client for a name (spelling differences like نبية/نبيه or ى/ي ignored). */
export function matchEntity(entities, name) {
  const k = loose(name); if (!k) return null;
  return entities.find((e) => loose(e.name) === k) || null;
}

/** Names that mean the office itself («المكتب»، «مكتب المستشار …»، «مكتب الأستاذ …») or its owner's own name:
 *  they belong to the office entity, never to a new client. owners: full names of the office owner. */
export function officeLike(name, owners = []) {
  const c = words(name); const n = c.join(' '); if (!n) return false;
  if (/^(ال)?مكتب$/.test(n)) return true;
  // old ledger names for the office's own expenses: «مصروف يتحمله المكتب»، «على حساب المكتب»، «مصروفات المكتب»
  if (/(يتحمله|يتحملها|علي|على|حساب|مصاريف|مصروفات|مصروف) (ال)?مكتب(\s|$)/.test(n)) return true;
  if (/^(ال)?مكتب (ال)?(مستشار|استاذ|استاذه|استاذة|محامي|محاميه|دكتور|اساتذه|اساتذة)(\s|$)/.test(n)) return true;
  return owners.some((o) => { const w = words(o); return w.length >= 2 && c.length >= Math.max(3, w.length) && w.every((x, i) => sim(x, c[i]) >= 0.85); });
}

/** Adds missing clients for names (marked for review) and returns {entities, ids for each name}.
 *  Names that mean the office (see officeLike) are linked to the office entity. */
export function ensureEntities(entities, names, mkId, owners = []) {
  const list = [...entities]; const ids = {};
  const office = list.find((e) => e.type === 'office');
  for (const raw of names) {
    const n = tidy(raw); if (!n || ids[n] !== undefined) continue;
    if (office && officeLike(n, owners)) { ids[n] = office.id; continue; }
    let e = matchEntity(list, n);
    if (!e) { e = { id: mkId(), name: n, type: companyLike(n) ? 'company' : 'person', review: 'import' }; list.push(e); }
    ids[n] = e.id;
  }
  return { entities: list, ids };
}

// ---------------------------------------------------------------- importing the two sheets
const rowsOf = (XLSX, wb, name) => (wb.Sheets[name] ? XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null }) : null);

/** Archive sheet → {boxes, files (client as name), names}. */
export function readArchiveSheet(XLSX, wb) {
  const A = rowsOf(XLSX, wb, 'ملفات الحفظ');
  if (!A) throw new Error('الملف ده مش شيت الحفظ: مش لاقي صفحة «ملفات الحفظ»');
  const H = A[0].map(tidy); const col = (n) => H.indexOf(n);
  const c = { d: col('تاريخ الحفظ'), seq: col('مسلسل'), client: col('الموكل'), opp: col('الخصم'), no: col('رقم الدعوى'), year: col('السنة'), court: col('المحكمة أو الجهة'), circuit: col('الدائرة'), box: col('الصندوق'), bno: col('م الحفظ'),
    subject: col('موضوع الدعوى'), type: col('نوع الملف'), last: col('اخر ما تم'), orig: col('أصول داخل الملف'), origNote: col('بيان الأصول'), status: col('حالة الملف'), move: col('تاريخ الحركة'), to: col('المستلم'), review: col('تاريخ المراجعة'), path: col('مسار النسخة الإلكترونية') };
  const v = (r, k) => (c[k] >= 0 ? r[c[k]] : null);
  const files = [];
  for (const r of A.slice(1)) {
    if (!tidy(v(r, 'client'))) continue;
    files.push({ seq: +v(r, 'seq') || files.length + 1, d: ymd(v(r, 'd')), client: tidy(v(r, 'client')), opponent: tidy(v(r, 'opp')), caseNo: tidy(v(r, 'no')), year: tidy(v(r, 'year')), court: tidy(v(r, 'court')), circuit: tidy(v(r, 'circuit')),
      box: tidy(v(r, 'box')), no: +v(r, 'bno') || 0, subject: tidy(v(r, 'subject')), type: tidy(v(r, 'type')) || 'قضية', last: tidy(v(r, 'last')), originals: !!tidy(v(r, 'orig')) && tidy(v(r, 'orig')) !== 'لا', originalsNote: tidy(v(r, 'origNote')),
      status: tidy(v(r, 'status')) || 'بالحفظ', moveDate: ymd(v(r, 'move')), to: tidy(v(r, 'to')), review: ymd(v(r, 'review')), path: tidy(v(r, 'path')) });
  }
  const B = rowsOf(XLSX, wb, 'الصناديق') || [];
  const hi = B.findIndex((r) => tidy(r?.[0]) === 'الصندوق');
  const boxes = [];
  for (const r of B.slice(hi + 1)) { const n = tidy(r?.[0]); if (!n || boxes.some((b) => b.name === n)) continue; boxes.push({ name: n, cabinet: tidy(r[1]), shelf: tidy(r[2]), capacity: +r[3] || 0, place: tidy(r[9]) }); }
  for (const f of files) if (f.box && !boxes.some((b) => b.name === f.box)) boxes.push({ name: f.box, cabinet: '', shelf: '', capacity: 0, place: '' });
  const T = rowsOf(XLSX, wb, 'التكويد') || [];
  const th = (T[0] || []).map(tidy); const listOf = (n) => { const i = th.indexOf(n); return i < 0 ? [] : T.slice(1).map((r) => tidy(r[i])).filter(Boolean); };
  return { files, boxes, lastDone: listOf('اخر ما تم'), types: listOf('أنواع الملفات'), bodies: listOf('الجهات الإدارية'), courts: listOf('المحاكم'), reviewYears: (() => { const i = th.indexOf('القيمة'); return i >= 0 ? +T[1]?.[i] || 10 : 10; })() };
}

/** POA book sheet → poas with client names. */
export function readPoaSheet(XLSX, wb) {
  const A = rowsOf(XLSX, wb, 'الفهرس');
  if (!A) throw new Error('الملف ده مش دفتر التوكيلات: مش لاقي صفحة «الفهرس»');
  const H = A[0].map(tidy); const col = (n) => H.indexOf(n);
  const names = [1, 2, 3, 4, 5, 6].map((i) => col('الموكل ' + i)).filter((i) => i >= 0);
  const agents = [1, 2, 3, 4, 5, 6, 7].map((i) => col('المحامي / الوكيل ' + i)).filter((i) => i >= 0);
  const g = (r, n) => { const i = col(n); return i >= 0 ? r[i] : null; };
  const poas = [];
  for (const r of A.slice(1)) {
    const ns = names.map((i) => tidy(r[i])).filter(Boolean); if (!ns.length) continue;
    const manual = tidy(g(r, 'تعديل الحالة يدويًا'));
    poas.push({ seq: +g(r, 'م') || poas.length + 1, binder: tidy(g(r, 'الملف')), names: ns, capacity: tidy(g(r, 'صفة الموكل')), onBehalf: tidy(g(r, 'بالصفة عن (الشركة / الأصيل)')),
      no: tidy(g(r, 'رقم التوكيل')), letter: tidy(g(r, 'الحرف')), year: tidy(g(r, 'السنة')), office: tidy(g(r, 'مكتب التوثيق')), type: tidy(g(r, 'نوع التوكيل')), date: ymd(g(r, 'تاريخ التوكيل')),
      agents: agents.map((i) => tidy(r[i])).filter(Boolean), status: POA_STATUS.includes(manual) ? manual : POA_STATUS.includes(tidy(g(r, 'حالة التوكيل'))) ? tidy(g(r, 'حالة التوكيل')) : 'ساري',
      revokes: tidy(g(r, 'هذا الإقرار يلغي التوكيل مسلسل')), revokedBy: tidy(g(r, 'أُلغي بالإقرار مسلسل')), origin: tidy(g(r, 'مكان أصل التوكيل')), notes: tidy(g(r, 'ملاحظات')) });
  }
  return { poas };
}

// ---------------------------------------------------------------- companies
const CO_FIRST = /^(شركه|مؤسسه|بنك|مجموعه|مصنع|مستشفي|مدرسه|جامعه|هيئه|جمعيه|نقابه|وزاره|محافظه|فندق|مطعم|صيدليه|معمل|مخبز|مكتب)$/;
/** A name that reads like a company (starts with «شركة / مؤسسة / بنك …» or carries «ش.م.م / للتجارة / Co.»). */
export function companyLike(name) {
  const raw = String(name || '').trim(); if (!raw) return false;
  if (/(^|[\s(])(ش\.?\s?م\.?\s?م|ذ\.?\s?م\.?\s?م|ش\.?\s?م\.?\s?ع)(?=$|[\s).،])/.test(raw)) return true;
  if (/\b(co|ltd|llc|inc|corp|group|company|holding|bank|gmbh|plc)\b\.?/i.test(raw)) return true;
  const w = words(raw).map((x) => x.replace(/^ال(?=.{3})/, '')); if (!w.length) return false;
  if (CO_FIRST.test(w[0])) return true;
  return w.slice(1).some((x) => /^لل.{3,}/.test(x) || /^(وشركاه|وشركاوه|واولاده|واخوانه|اخوان|المحدوده|مساهمه)$/.test(x));
}
/** Companies have no phone and no four-part name to ask for: by the saved type, or by how the name reads. */
export const isCompany = (e) => !!e && (e.type === 'company' || companyLike(e.name));

// ---------------------------------------------------------------- missing client data
/** What's missing for a client. active: the client's cases/works that are still running. */
// POAs grouped by client, built once per poas array (checking thousands of clients against thousands of POAs one by one was slow)
const _poaByCc = new WeakMap();
export function poasByClient(poas) {
  let m = _poaByCc.get(poas);
  if (!m) { m = new Map(); for (const p of poas) for (const cc of p.ccs || []) { let a = m.get(cc); if (!a) m.set(cc, (a = [])); a.push(p); } _poaByCc.set(poas, m); }
  return m;
}

export function clientIssues(e, { phone = '', poas = [], active = [] } = {}) {
  if (!e || e.type === 'office') return [];
  const out = [];
  if (!isCompany(e)) { // a company has no phone and no four-part name to ask for
    if (String(e.name || '').trim().split(/\s+/).length < 4) out.push('الاسم أقل من رباعي');
    if (!String(phone).trim()) out.push('مفيش تليفون');
  }
  const mine = (poasByClient(poas).get(e.id) || []).filter((p) => !p.pending);
  if (active.length && !mine.some((p) => p.status === 'ساري')) out.push('عنده قضايا شغالة ومفيش توكيل ساري');
  for (const c of active) {
    const p = mine.find((x) => x.id === c.poaId || (c.poa && String(x.seq) === String(c.poa)));
    if (!c.poa && !c.poaId) out.push(`«${c.title}» من غير توكيل`);
    else if (p && p.status !== 'ساري') out.push(`«${c.title}» على توكيل ${p.status} (${p.seq})`);
  }
  return out;
}

// ---------------------------------------------------------------- «maybe the same client»
const nm = (s) => loose(s).replace(/\s+/g, ' ');
const words = (s) => String(s || '').replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/عبد\s+/g, 'عبد').replace(/ابو\s+/g, 'ابو').trim().split(/\s+/).filter(Boolean);
function sim(a, b) { // share of characters in common order (cheap edit similarity)
  if (a === b) return 1; const m = a.length, n = b.length; if (!m || !n) return 0;
  const d = Array.from({ length: m + 1 }, (_, i) => [i]); for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return 1 - d[m][n] / Math.max(m, n);
}
/** Likely the same client written differently: one name is the other plus extra parts
 *  (three-part vs four-part), or a small spelling difference in a name of the same length.
 *  Different first names (brothers and sisters) never match. The office entity matches «مكتب …». */
export function sameClient(a, b) {
  if (a.id === b.id) return 0;
  if (a.type === 'office' || b.type === 'office') return /^مكتب/.test(String((a.type === 'office' ? b : a).name).trim()) ? 0.9 : 0;
  const x = words(a.name), y = words(b.name);
  if (x.length < 2 || y.length < 2) return 0;
  const [s, l] = x.length <= y.length ? [x, y] : [y, x];
  if (sim(s[0], l[0]) < 0.8) return 0;
  if (s.length >= 3 && s.every((w, i) => w === l[i])) return 0.95;
  if (s.length >= 3 && s.every((w, i) => sim(w, l[i]) >= 0.6) && sim(s.join(' '), l.slice(0, s.length).join(' ')) >= 0.9) return s.length === l.length ? 0.9 : 0.85;
  return 0;
}
/** Best existing client a reviewed name could be (not another unreviewed import unless nothing better). */
export function suggestSame(e, entities) {
  let best = null, score = 0;
  for (const o of entities) {
    if (o.id === e.id || o.off) continue;
    let sc = sameClient(e, o); if (!sc) continue;
    // two unreviewed imports: suggest only on one of them (the shorter name goes into the fuller one)
    if (o.review && e.review) { const a = words(e.name).length, b = words(o.name).length; if (b < a || (b === a && String(o.id) > String(e.id))) continue; }
    if (!o.review) sc += 0.05;
    if (sc > score) { score = sc; best = o; }
  }
  return best;
}
