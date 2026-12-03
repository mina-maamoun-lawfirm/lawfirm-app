// One-time move of the cases list exported from the old program ("التقرير": one row per case).
// Pure functions: read the sheet, then plan what to write (cases + sessions + clients). Nothing here touches the database.
import { ensureEntities, ymd } from './archive.js';
import { suggestDeadline, deadlineFor, caseTitle } from './cases.js';

const tidy = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const norm = (s) => tidy(s).replace(/[ً-ْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');

// ---------------------------------------------------------------- reading
export function readCasesReport(XLSX, wb) {
  const ws = wb.Sheets['التقرير'] || wb.Sheets[wb.SheetNames[0]];
  const A = ws ? XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: false }) : [];
  const H = (A[0] || []).map(tidy); const col = (n) => H.indexOf(n);
  for (const n of ['رقم الدعوى', 'المحكمة', 'الموكل الأساسي']) if (col(n) < 0) throw new Error(`الملف ده مش تقرير القضايا من البرنامج القديم: مش لاقي عمود «${n}»`);
  const g = (r, n) => (col(n) < 0 ? null : r[col(n)]);
  return A.slice(1).filter((r) => r.some((x) => tidy(x))).map((r) => ({
    fileNo: tidy(g(r, 'رقم الملف')), cls: tidy(g(r, 'تصنيف القضية')), status: tidy(g(r, 'الحالة')), next: ymd(g(r, 'الجلسة القادمة') ?? ''), decision: tidy(g(r, 'آخر قرار')),
    last: ymd(g(r, 'أحدث جلسة') ?? ''), year: tidy(g(r, 'لسنة')), no: tidy(g(r, 'رقم الدعوى')), opponent: tidy(g(r, 'الخصم الأساسي')), client: tidy(g(r, 'الموكل الأساسي')),
    court: tidy(g(r, 'المحكمة')), title: tidy(g(r, 'العنوان')),
  }));
}
/** Several pages of the same report (the old program exports one page at a time): joined, the same file number only once. */
export function joinReports(pages) {
  const seen = new Set(); const out = [];
  for (const rows of pages) for (const r of rows) { const k = r.fileNo || JSON.stringify(r); if (seen.has(k)) continue; seen.add(k); out.push(r); }
  return out;
}

// ---------------------------------------------------------------- courts
const WORD_FIX = { القاهره: 'القاهرة', الجديده: 'الجديدة', الدوله: 'الدولة', الخيمه: 'الخيمة', الجيزه: 'الجيزة', الجيزئيه: 'الجزئية', الجيزئية: 'الجزئية', حلون: 'حلوان', الاسكندريه: 'الاسكندرية' };
function rawCourt(name) {
  let s = tidy(name); const m = s.match(/^(.{6,}?)\s*\1$/); if (m) s = tidy(m[1]); // «محكمة Xمحكمة X» typed twice
  return s;
}
/** Same court, different typing: no «محكمة» in front, ه/ة, ي/ى, a doubled name, the common «حلون» slip. */
export function courtKey(name) {
  let s = norm(rawCourt(name)); if (!s) return '';
  s = s.split(' ').map((w) => norm(WORD_FIX[w] || w)).join(' ');
  return s.replace(/^(محكمه\s+)+/, '').replace(/\s/g, '');
}
function courtLabel(raw) {
  let s = rawCourt(raw); if (!s) return '';
  s = s.replace(/^محكمه(?=\s|$)/, 'محكمة').split(' ').map((w) => WORD_FIX[w] || w.replace(/يه$/, 'ية')).join(' ');
  return /^(محكمة|دار القضاء)/.test(s) ? s : 'محكمة ' + s;
}
/** Short key without «الكلية / الجزئية / الابتدائية»: two courts that differ only by that are shown for a second look (never merged). */
const similarKey = (k) => k.replace(/(الكليه|الجزئيه|الابتدائيه|الاستئنافيه)$/, '');

// ---------------------------------------------------------------- year, kind, degree, decision
export function yearOf(raw) {
  const s = tidy(raw); if (!s) return { year: '', flag: 'من غير سنة' };
  if (s === '1900') return { year: '', flag: 'السنة مش معروفة في القديم (١٩٠٠)' };
  const n = +s; if (!Number.isFinite(n)) return { year: s, flag: 'سنة غريبة' };
  if (n >= 1990 && n <= 2100) return { year: s };
  if (n > 0 && n < 400) return { year: s + ' ق', judicial: true }; // «لسنة ١٤٠ ق»: the court's own count of years, used by appeals
  return { year: s, flag: 'سنة غريبة' };
}
// Patterns are written the way people type and normalised with norm() (ى→ي, ة→ه, أ→ا) before use.
const KIND_RULES = [
  ['إداري', 'محو احكام|الغاء قرار لجنة|ضريبة|قرار اداري'],
  ['تنفيذ', 'اشكال في تنفيذ|اشكال فى تنفيذ|صيغة تنفيذية|صيغه تنفيذيه|صيغه تنفذيه'],
  ['أحوال شخصية', 'نفقة|نشوز|رؤية|حضانة|طاعة|مصروفات دراسية|مصاريف دراسية|اجر مسكن|مسكن|تطليق|زنا|وراثة|اعلام شرعي|ضبط واشهاد|ظبط واشهاد|تمكين|ولاية|وصاية|طلاق|خلع|مفروض'],
  ['عمال', 'فصل|عمال|رصيد اجازات|حقوق عمالية|مكتب عمل|مستحقات'],
  ['جنح', 'جنح|ايصال امانة|شيك|ضرب|اتلاف|استيلاء على تيار|فك اختام|فض اختام|فك اخام|ادارة منشا|انقضاء الدعوى الجنائية|سب وقذف|تشهير|اختلاس|سلعة مجهولة|مخالفة تامينات'],
  ['مستعجل', 'امر وقتي|منع من السفر|مستعجل'],
  ['إيجارات', 'ايجار|اخلاء|طرد'],
  ['مدني', 'صحة توقيع|صحة توكيل|صحة ونفاذ|امر اداء|فسخ|تعويض|الزام|عقد|ملكية|رجوع على البائع|عدم الاعتداد|تدخل هجومي|احقية|براءة ذمة|براءة زمة|برئة ذمة|برائة ذمة|مطالبة'],
].map(([k, src]) => [k, new RegExp(norm(src))]);
export function kindOf(title, court) {
  const t = norm(title), c = norm(court);
  if (/مجلس الدوله/.test(c)) return 'إداري';
  for (const [k, re] of KIND_RULES) if (re.test(t)) return k;
  return '';
}
export function degreeOf({ title, court, judicial }) {
  const c = norm(court), t = norm(title);
  if (/مجلس الدوله/.test(c)) return 'أول درجة';
  if (/^استئناف|استئناف|دار القضاء العالي/.test(t) || /استئناف/.test(c) || /دار القضاء العالي/.test(c)) return 'استئناف';
  return judicial ? 'استئناف' : 'أول درجة';
}
const JUDGMENT = /^(قبول|رفض|الزام|براءه|عدم قبول|عدم جواز|الغاء|انقضاء|حبس|غيابي|تصالح|تعديل|تاييد|بسقوط|ببراءه|ظبط|ضبط)/;
/** What the old «آخر قرار» text means for the app: the decisions it acts on are mapped, anything else stays as typed. */
export function decisionOf(text, { open = false } = {}) {
  const raw = tidy(text); const n = norm(raw); if (!n) return { decision: '', note: '' };
  if (/^حجز/.test(n) && /حكم/.test(n)) return { decision: 'حجز للحكم', note: raw };
  if (/^مد (ال)?اجل/.test(n)) return { decision: 'مد أجل الحكم', note: raw };
  if (/^شطب/.test(n)) return { decision: 'شطب', note: raw };
  if (/^وقف/.test(n) && !/جزايي|جزائي/.test(n)) return { decision: 'وقف', note: raw };
  if (open && JUDGMENT.test(n)) return { decision: 'حكم', note: raw };
  return { decision: raw, note: '' };
}
/** «وشريكته (…)» / «وآخرين» after a client's name: the first name is the client, the rest goes to the notes. */
export function splitClient(name) {
  const s = tidy(name); const m = s.match(/^(.*?)\s+(وشريك.*|وآخر.*|واخر.*|وشركاه.*|وشركاؤه.*)$/);
  return m && m[1] ? { name: m[1], extra: m[2] } : { name: s, extra: '' };
}

// ---------------------------------------------------------------- planning
/**
 * rows: from readCasesReport / joinReports.
 * ctx: { entities, owners, existing (cases already in the app), knownCourts (names), settings, today, mkId }
 * Returns { items: [{ doc, sessions }], entities, ids, stats } — items are ready to write; nothing is deleted.
 */
export function planCases(rows, { entities = [], owners = [], existing = [], knownCourts = [], settings = {}, today = '', mkId = () => 'x' + Math.random().toString(36).slice(2, 8) } = {}) {
  // 1) courts: one canonical name per key (a court already in the app wins, then the most-used typing)
  const byKey = new Map(); const used = {};
  for (const r of rows) { const k = courtKey(r.court); if (!k) continue; (byKey.get(k) || byKey.set(k, new Map()).get(k)).set(courtLabel(r.court), ((byKey.get(k).get(courtLabel(r.court))) || 0) + 1); }
  const canon = new Map(); const merged = [];
  for (const [k, variants] of byKey) {
    const known = knownCourts.find((x) => courtKey(x) === k);
    const best = known || [...variants.entries()].sort((a, b) => b[1] - a[1])[0][0];
    canon.set(k, best);
    const raws = new Set(rows.filter((r) => courtKey(r.court) === k).map((r) => tidy(r.court)));
    if (raws.size > 1 || (known && [...raws].some((x) => x !== known))) merged.push({ to: best, from: [...raws], n: rows.filter((r) => courtKey(r.court) === k).length });
  }
  const bySim = new Map(); for (const [k, v] of canon) (bySim.get(similarKey(k)) || bySim.set(similarKey(k), []).get(similarKey(k))).push(v);
  const similar = [...bySim.values()].filter((v) => v.length > 1);

  // 2) group rows that are the same case (court + number + year + client); several rows = several sessions
  const clientOf = (r) => splitClient(r.client);
  const groups = new Map();
  for (const r of rows) {
    const y = yearOf(r.year).year; const k = r.no ? [courtKey(r.court), norm(r.no), y, norm(clientOf(r).name)].join('|') : 'file:' + r.fileNo;
    (groups.get(k) || groups.set(k, []).get(k)).push(r);
  }
  const have = new Set(existing.filter((c) => !c.work || c.wasCase).map((c) => [courtKey(c.court), norm(c.no), c.year || ''].join('|')));
  // the old program's file number is the case's own id there: the same numbers already in the app mean the same case (also covers cases with no number)
  const haveFile = new Set(existing.filter((c) => !c.work || c.wasCase).flatMap((c) => String(c.fileNo || '').split('،').map((x) => x.trim()).filter(Boolean)));

  // 3) clients
  const names = [...new Set([...groups.values()].map((g) => clientOf(g[0]).name).filter(Boolean))];
  const { entities: ents, ids } = ensureEntities(entities, names, mkId, owners);
  const office = entities.find((e) => e.type === 'office');
  const toOffice = [...new Set(names)].filter((n) => office && ids[n] === office.id);

  const items = []; const stats = { rows: rows.length, cases: 0, open: 0, closed: 0, mergedRows: 0, skipped: 0, flags: {}, noNext: 0, guessedKind: 0, noKind: 0, judicial: 0, deadlines: 0 };
  const flag = (f, doc) => { stats.flags[f] = (stats.flags[f] || 0) + 1; (doc.imp ||= []).push(f); };
  for (const g of groups.values()) {
    const first = g[0]; const yi = yearOf(first.year); const court = canon.get(courtKey(first.court)) || '';
    const fns = g.map((r) => r.fileNo).filter(Boolean);
    if ((first.no && have.has([courtKey(first.court), norm(first.no), yi.year].join('|'))) || (fns.length && fns.every((f) => haveFile.has(f)))) { stats.skipped++; continue; }
    const cl = clientOf(first);
    const open = g.some((r) => r.status === 'Open');
    const doc = {
      no: first.no, year: yi.year, kind: kindOf(first.title, court), degree: degreeOf({ title: first.title, court, judicial: yi.judicial }), court, circuit: '',
      cc: ids[cl.name] || '', clientRole: '', opponent: first.opponent, oppRole: '', subject: first.title, poa: '', box: '', lawyers: [], closed: !open,
      fileNo: g.map((r) => r.fileNo).filter(Boolean).join('، '), notes: '', ts: Date.now(), imp: [],
    };
    const notes = [];
    if (cl.extra) notes.push(`الموكل في القديم: ${first.client}`);
    if (g.length > 1) { notes.push(`اتجمّع من ${g.length} ملفات في القديم`); stats.mergedRows += g.length - 1; }
    doc.notes = notes.join(' — ');
    if (!doc.no) flag('من غير رقم دعوى', doc);
    if (yi.flag) flag(yi.flag, doc); if (yi.judicial) stats.judicial++;
    if (!court) flag('من غير محكمة', doc); else if (/000|\.\.\./.test(court)) flag('اسم المحكمة غير مكتمل', doc);
    if (doc.kind) stats.guessedKind++; else { stats.noKind++; doc.kind = 'أخرى'; flag('نوع الدعوى مش معروف', doc); }
    if (!doc.cc) flag('من غير موكل', doc);

    const sessions = []; const base = { h: '', court, circuit: '', cc: doc.cc, title: caseTitle(doc) };
    for (const r of [...g].sort((a, b) => (a.last < b.last ? -1 : 1))) {
      const rowOpen = r.status === 'Open';
      if (r.next && rowOpen) sessions.push({ ...base, d: r.next, status: 'upcoming', note: r.decision });
      else if (r.last) {
        const m = decisionOf(r.decision, { open: rowOpen });
        sessions.push({ ...base, d: r.last, status: 'done', decision: m.decision || 'تم', note: m.note, next: '' });
      }
    }
    // an open case whose last session ended in a judgment: the appeal deadline starts from it
    if (open) {
      const lastDone = sessions.filter((s) => s.status === 'done').sort((a, b) => (a.d < b.d ? 1 : -1))[0];
      const hasUp = sessions.some((s) => s.status === 'upcoming');
      if (!hasUp) { stats.noNext++; }
      if (lastDone?.decision === 'حكم' && !hasUp) {
        const dl = deadlineFor(suggestDeadline(doc, 'حكم'), lastDone.d, settings);
        if (dl && (!today || dl.due >= today)) { lastDone.deadline = dl; stats.deadlines++; }
      }
    }
    stats.cases++; open ? stats.open++ : stats.closed++;
    items.push({ doc, sessions });
  }
  return { items, entities: ents, ids, toOffice, stats: { ...stats, newClients: ents.length - entities.length, linkedClients: names.length - (ents.length - entities.length), courts: { before: new Set(rows.map((r) => tidy(r.court)).filter(Boolean)).size, after: canon.size, merged, similar } } };
}

const dg = (x) => String(x ?? '').replace(/[٠-٩]/g, (c) => c.charCodeAt(0) - 1632).replace(/\s+/g, '');
/** Archive files that look like the same case but are not linked to it (the archive sheet was imported before the cases were). The person links them by hand; nothing is linked automatically. */
export function matchArchive(c, archive = []) {
  if (!c || !c.no || !c.year) return [];
  const n = dg(c.no), y = dg(c.year).replace(/ق/g, ''), ck = c.court ? courtKey(c.court) : '';
  return archive.filter((f) => !f.caseId && dg(f.caseNo) === n && dg(f.year).replace(/ق/g, '') === y && (!ck || !f.court || courtKey(f.court) === ck));
}
