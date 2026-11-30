import { describe, it, expect } from 'vitest';
import { courtKey, yearOf, kindOf, degreeOf, decisionOf, splitClient, planCases, joinReports, matchArchive } from '../src/core/casesImport.js';

const row = (o = {}) => ({ fileNo: '1', cls: 'أرشيف القضايا', status: 'Closed', next: '', decision: 'رفض الدعوى', last: '2022-03-01', year: '2022', no: '100', opponent: 'خصم', client: 'سالي عوني ناروز غالي', court: 'محكمة مصر الجديدة', title: 'نفقة صغار', ...o });
let n = 0; const mk = () => 'e' + ++n;

describe('courts', () => {
  it('spelling variants of one court share a key', () => {
    const k = courtKey('محكمة شبرا الخيمة');
    expect(courtKey('شبرا الخيمة')).toBe(k);
    expect(courtKey('محكمه  القاهره الجديده')).toBe(courtKey('القاهرة الجديدة'));
    expect(courtKey('محكمة القاهرة الجديدةمحكمة القاهرة الجديدة')).toBe(courtKey('محكمة القاهرة الجديدة'));
    expect(courtKey('محكمة حلون الجزئيه')).toBe(courtKey('حلوان الجزئية'));
  });
  it('a different level of the same town stays a different court', () => {
    expect(courtKey('محكمة بنها')).not.toBe(courtKey('محكمة بنها الكلية'));
    expect(courtKey('حلوان الابتدائية')).not.toBe(courtKey('حلوان الجزئية'));
  });
});

describe('years, kinds, degrees, decisions', () => {
  it('1900 means unknown; small numbers are the court year (ق)', () => {
    expect(yearOf('1900')).toMatchObject({ year: '' }); expect(yearOf('1900').flag).toBeTruthy();
    expect(yearOf('2023')).toEqual({ year: '2023' });
    expect(yearOf('140')).toEqual({ year: '140 ق', judicial: true });
    expect(yearOf('')).toMatchObject({ year: '' });
  });
  it('kind from the title', () => {
    expect(kindOf('فصل تعسفى', 'محكمة شبرا الخيمة')).toBe('عمال');
    expect(kindOf('نفقة صغار', 'محكمة القاهرة الجديدة')).toBe('أحوال شخصية');
    expect(kindOf('مصاريف دراسيه صوفيا 2024', 'محكمة مصر الجديدة')).toBe('أحوال شخصية');
    expect(kindOf('ايصال امانة', 'محكمة العبور الجزئية')).toBe('جنح');
    expect(kindOf('استيلاء على تيار كهربائى', 'محكمة مصر الجديدة')).toBe('جنح');
    expect(kindOf('محو احكام', 'محكمة مجلس الدولة بالدقى')).toBe('إداري');
    expect(kindOf('فسخ عقد الايجار', 'محكمة شمال القاهرة')).toBe('إيجارات'); // a lease is a rent case even when it asks for rescission
    expect(kindOf('فسخ عقد بيع', 'محكمة شمال القاهرة')).toBe('مدني');
    expect(kindOf('استئناف الحكم الصادر في الدعوى 828', 'محكمة شمال القاهرة')).toBe('');
  });
  it('degree: council of state is first degree; court-year or «استئناف» means appeal', () => {
    expect(degreeOf({ title: 'الغاء قرار', court: 'محكمة مجلس الدولة بالرحاب', judicial: true })).toBe('أول درجة');
    expect(degreeOf({ title: 'استئناف حكم النفقة', court: 'محكمة القاهرة الجديدة', judicial: false })).toBe('استئناف');
    expect(degreeOf({ title: 'زيادة مفروض', court: 'محكمة القاهرة الجديدة', judicial: true })).toBe('استئناف');
    expect(degreeOf({ title: 'نفقة', court: 'محكمة مصر الجديدة', judicial: false })).toBe('أول درجة');
  });
  it('decisions the app acts on are mapped; anything else stays as typed', () => {
    expect(decisionOf('حجز دعوه حكم')).toEqual({ decision: 'حجز للحكم', note: 'حجز دعوه حكم' });
    expect(decisionOf('شطب الدعوى').decision).toBe('شطب');
    expect(decisionOf('وقف تعليقى').decision).toBe('وقف');
    expect(decisionOf('وقف جزائى شهر لعدم تنفيذ قرار المحكمة').decision).toBe('وقف جزائى شهر لعدم تنفيذ قرار المحكمة'); // a penalty, not a stay
    expect(decisionOf('قبول الدعوى', { open: true }).decision).toBe('حكم');
    expect(decisionOf('قبول الدعوى', { open: false }).decision).toBe('قبول الدعوى');
    expect(decisionOf('للتقرير', { open: true }).decision).toBe('للتقرير');
  });
  it('a partner after the client name goes to the notes', () => {
    expect(splitClient('طارق فوزى زكى مسعود وشريكته (مسعود ستيل)')).toEqual({ name: 'طارق فوزى زكى مسعود', extra: 'وشريكته (مسعود ستيل)' });
    expect(splitClient('سالي عوني').extra).toBe('');
  });
});

describe('planCases', () => {
  const office = { id: 'o', name: 'المكتب', type: 'office' };
  const base = { entities: [office], owners: ['مينا مأمون جرجس'], today: '2026-11-30', mkId: mk };
  it('court names are unified and one canonical name is used', () => {
    const p = planCases([row({ fileNo: '1', court: 'شبرا الخيمة', no: '1' }), row({ fileNo: '2', court: 'محكمة شبرا الخيمة', no: '2' }), row({ fileNo: '3', court: 'محكمة شبرا الخيمة', no: '3' })], base);
    expect(new Set(p.items.map((i) => i.doc.court))).toEqual(new Set(['محكمة شبرا الخيمة']));
    expect(p.stats.courts).toMatchObject({ before: 2, after: 1 });
  });
  it('a court typed «محكمه» (with ه) gets one «محكمة» in front, not two', () => {
    const p = planCases([row({ court: 'محكمه جنوب الزقازيق الابتدائيه' })], base);
    expect(p.items[0].doc.court).toBe('محكمة جنوب الزقازيق الابتدائية');
    expect(courtKey('محكمة محكمه جنوب الزقازيق الابتدائية')).toBe(courtKey('محكمة جنوب الزقازيق الابتدائية'));
  });
  it('importing the same report twice adds nothing the second time (also cases with no number)', () => {
    const rows = [row({ fileNo: '1', court: 'محكمه جنوب الزقازيق الابتدائيه', no: '1150', year: '2023' }), row({ fileNo: '2', court: 'شبرا الخيمة', no: '' , year: ''}), row({ fileNo: '3', court: 'شبرا الخيمة', no: '9', year: '2021' })];
    const first = planCases(rows, base);
    expect(first.items).toHaveLength(3);
    const existing = first.items.map((i) => i.doc);
    const second = planCases(rows, { ...base, existing });
    expect(second.items).toHaveLength(0); expect(second.stats.skipped).toBe(3);
  });
  it('a court the app already knows keeps the app\'s spelling', () => {
    const p = planCases([row({ court: 'شمال القاهره' })], { ...base, knownCourts: ['محكمة شمال القاهرة'] });
    expect(p.items[0].doc.court).toBe('محكمة شمال القاهرة');
  });
  it('rows of the same case become one case with a session each', () => {
    const p = planCases([row({ fileNo: '55', last: '2022-11-13', decision: 'وقف جزائى شهر' }), row({ fileNo: '75', last: '2023-03-13', decision: 'قبول' })], base);
    expect(p.items).toHaveLength(1); expect(p.items[0].sessions).toHaveLength(2);
    expect(p.items[0].doc.fileNo).toBe('55، 75'); expect(p.stats.mergedRows).toBe(1);
  });
  it('a closed case gets one finished session and is closed; an open one with a date gets an upcoming session', () => {
    const p = planCases([row({ fileNo: '1', no: '1' }), row({ fileNo: '2', no: '2', status: 'Open', cls: 'متداول', next: '2026-12-14', last: '2026-12-14', decision: 'تأجيل للمستندات' })], base);
    const [a, b] = p.items;
    expect(a.doc.closed).toBe(true); expect(a.sessions).toEqual([expect.objectContaining({ status: 'done', d: '2022-03-01', decision: 'رفض الدعوى' })]);
    expect(b.doc.closed).toBe(false); expect(b.sessions).toEqual([expect.objectContaining({ status: 'upcoming', d: '2026-12-14', note: 'تأجيل للمستندات' })]);
    expect(p.stats).toMatchObject({ open: 1, closed: 1 });
  });
  it('an open case with no next date is counted; a judgment on it starts the appeal deadline', () => {
    const p = planCases([row({ no: '9', status: 'Open', next: '', last: '2026-11-20', decision: 'قبول الدعوى', title: 'فصل تعسفى', court: 'محكمة حلوان' })], base);
    expect(p.stats.noNext).toBe(1);
    const s = p.items[0].sessions[0];
    expect(s.decision).toBe('حكم'); expect(s.deadline).toMatchObject({ from: '2026-11-20', due: '2026-12-30' }); // 40 days
  });
  it('cases already in the app are skipped, never overwritten', () => {
    const p = planCases([row({ no: '100', year: '2022', court: 'شمال القاهرة' }), row({ fileNo: '2', no: '101' })], { ...base, existing: [{ id: 'c1', no: '100', year: '2022', court: 'محكمة شمال القاهرة' }] });
    expect(p.items).toHaveLength(1); expect(p.stats.skipped).toBe(1);
  });
  it('flags: unknown year, no number, unknown kind', () => {
    const p = planCases([row({ year: '1900', no: '5', title: 'حاجة غريبة' }), row({ fileNo: '2', no: '' })], base);
    expect(p.items[0].doc.year).toBe(''); expect(p.items[0].doc.imp.some((x) => /١٩٠٠/.test(x))).toBe(true); expect(p.items[0].doc.imp).toContain('نوع الدعوى مش معروف');
    expect(p.items[1].doc.imp).toContain('من غير رقم دعوى');
  });
  it('the owner as a client goes to the office; clients are created for review; sessions carry the case title', () => {
    const p = planCases([row({ client: 'مينا مأمون جرجس داود جرجس نصرالله', title: 'ايصال امانة', no: '1' }), row({ fileNo: '2', no: '2', client: 'شركة النور للتجارة' })], base);
    expect(p.items[0].doc.cc).toBe('o'); expect(p.toOffice).toHaveLength(1);
    const ent = p.entities.find((e) => e.name === 'شركة النور للتجارة'); expect(ent).toMatchObject({ type: 'company', review: 'import' }); expect(p.items[1].doc.cc).toBe(ent.id);
    expect(p.items[0].sessions[0].title).toMatch(/^1 لسنة 2022/);
  });
  it('the same file number in two pages is read once', () => {
    expect(joinReports([[row({ fileNo: '1' }), row({ fileNo: '2' })], [row({ fileNo: '1' }), row({ fileNo: '3' })]])).toHaveLength(3);
  });
});

describe('matchArchive', () => {
  const c = { id: 'c1', no: '1044', year: '2024', court: 'محكمة العبور الجزئية' };
  it('finds an unlinked archive file with the same number, year and court', () => {
    const a = [{ id: 'a1', caseNo: '١٠٤٤', year: '2024', court: 'العبور الجزئيه' }, { id: 'a2', caseNo: '1044', year: '2023', court: 'محكمة العبور الجزئية' }, { id: 'a3', caseNo: '1044', year: '2024', court: 'محكمة مصر الجديدة' }, { id: 'a4', caseNo: '1044', year: '2024', court: 'محكمة العبور الجزئية', caseId: 'x' }];
    expect(matchArchive(c, a).map((f) => f.id)).toEqual(['a1']);
  });
  it('needs a number and a year, and never matches a court-year case to a plain year', () => {
    expect(matchArchive({ id: 'c', no: '5', year: '', court: 'x' }, [{ id: 'a', caseNo: '5', year: '' }])).toEqual([]);
    expect(matchArchive({ id: 'c', no: '5', year: '140 ق', court: '' }, [{ id: 'a', caseNo: '5', year: '140' }]).length).toBe(1);
  });
});
