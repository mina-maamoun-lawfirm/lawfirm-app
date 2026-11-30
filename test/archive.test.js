import { test, expect, describe, it } from 'vitest';
import { nextNo, noTaken, boxStats, overdueOut, poaText, ensureEntities, addYears } from '../src/core/archive.js';

const files = [{ id: 1, box: 'A', no: 1 }, { id: 2, box: 'A', no: 2, status: 'تم إعدامه' }, { id: 3, box: 'B', no: 5, status: 'خرج مؤقتا', moveDate: '2026-11-01' }];
test('next number never reuses a number in the same box', () => {
  expect(nextNo(files, 'A')).toBe(3);
  expect(noTaken(files, 'A', 2)).toBe(true);
  expect(noTaken(files, 'A', 2, 2)).toBe(false);
  const st = boxStats([{ name: 'A', capacity: 30 }], files);
  expect(st[0]).toMatchObject({ count: 1, free: 29, next: 3 });
});
test('files out too long, review date', () => {
  expect(overdueOut(files, 7, '2026-11-30').map((f) => f.id)).toEqual([3]);
  expect(overdueOut(files, 0, '2026-11-30')).toEqual([]);
  expect(addYears('2016-05-05', 10)).toBe('2026-05-05');
});
test('POA wording and client matching', () => {
  expect(poaText({ type: 'توكيل رسمي عام في القضايا', no: '2391', letter: 'ب', year: '2015', office: 'مكتب توثيق العاشر من رمضان' })).toBe('بموجب توكيل رسمي عام في القضايا رقم 2391 حرف ب لسنة 2015 مكتب توثيق العاشر من رمضان');
  let n = 0;
  const { entities, ids } = ensureEntities([{ id: 'x', name: 'محمود نبيه السعيد محمد' }], ['محمود نبية السعيد محمد', 'شركة جديدة'], () => 'n' + n++);
  expect(ids['محمود نبية السعيد محمد']).toBe('x');
  expect(entities.find((e) => e.id === ids['شركة جديدة'])).toMatchObject({ type: 'company', review: 'import' });
});
import { clientIssues } from '../src/core/archive.js';
test('missing client data', () => {
  const e = { id: 'a', name: 'أحمد علي', type: 'person' };
  const poas = [{ id: 'p', seq: 7, ccs: ['a'], status: 'ملغي' }];
  const iss = clientIssues(e, { poas, active: [{ title: '12 لسنة 2026', poa: '7' }] });
  expect(iss).toContain('الاسم أقل من رباعي');
  expect(iss).toContain('مفيش تليفون');
  expect(iss).toContain('عنده قضايا شغالة ومفيش توكيل ساري');
  expect(iss.some((x) => x.includes('ملغي'))).toBe(true);
  expect(clientIssues({ id: 'o', type: 'office', name: 'المكتب' })).toEqual([]);
});
import { sameClient, suggestSame } from '../src/core/archive.js';
test('«maybe the same client»: three vs four parts and small spelling, never brothers', () => {
  const E = (id, name, x = {}) => ({ id, name, type: 'person', ...x });
  expect(sameClient(E(1, 'هاني حنا عبد الملاك شنوده'), E(2, 'هانى حنا عبد الملاك'))).toBeGreaterThan(0);
  expect(sameClient(E(1, 'فيفان جميل داود ميساك'), E(2, 'فيفيان جميل داود مساك'))).toBeGreaterThan(0);
  expect(sameClient(E(1, 'وليد نصحى فرج أبو اليمن'), E(2, 'وليد نصحى فرج أبو اليمين'))).toBeGreaterThan(0);
  expect(sameClient(E(1, 'سوزان ألبرت فليكس ونيس'), E(2, 'سوزان البرت فيلكس ونيس'))).toBeGreaterThan(0);
  expect(sameClient(E(1, 'ميمي شفيق رومان فرج'), E(2, 'مريم شفيق رومان فرج'))).toBe(0);
  expect(sameClient(E(1, 'سوزان ميشيل سلوانس دانيال'), E(2, 'سالى ميشيل سلوانس دانيال'))).toBe(0);
  expect(sameClient(E(1, 'أسماء كمال احمد على'), E(2, 'أسماء كمال احمد السيد'))).toBe(0);
  expect(sameClient(E(1, 'يوستينا عادل نجيب فرج'), E(2, 'مينا عادل نجيب فرج'))).toBe(0);
  const office = { id: 'o', name: 'مكتب الأستاذ مينا', type: 'office' };
  expect(suggestSame(E(9, 'مكتب المستشار مينا مامون المحامى', { review: 'import' }), [office]).id).toBe('o');
  expect(suggestSame(E(3, 'نبيل سلوانس دانيال', { review: 'import' }), [E(4, 'نبيل سلوانس دانيال جرجس', { review: 'import' }), E(5, 'سالى ميشيل سلوانس دانيال')]).id).toBe(4);
});


import { officeLike, ensureEntities as ensureE, companyLike, isCompany } from '../src/core/archive.js';
describe('office names are not clients', () => {
  const owners = ['مينا مأمون جرجس'];
  it('recognises the office and its owner', () => {
    for (const n of ['المكتب', 'مكتب المستشار مينا مامون المحامى', 'مكتب الأستاذ جورج وديع عزيز', 'مينا مأمون جرجس داود جرجس نصرالله']) expect(officeLike(n, owners), n).toBe(true);
  });
  it('keeps real clients', () => {
    for (const n of ['مينا عادل نجيب فرج', 'مينا مجدى اسعد رياض', 'عادل مأمون جرجس داود', 'مكتب هندسي للاستشارات', 'مستشفى سان بيتر التخصصى', 'مينا مأمون']) expect(officeLike(n, owners), n).toBe(false);
  });
  it('links them to the office entity', () => {
    const ents = [{ id: 'o', name: 'المكتب', type: 'office' }];
    let k = 0; const r = ensureE(ents, ['المكتب', 'مكتب المستشار مينا مامون المحامى', 'سمير علي حسن محمد'], () => 'n' + ++k, owners);
    expect(r.ids['المكتب']).toBe('o'); expect(r.ids['مكتب المستشار مينا مامون المحامى']).toBe('o');
    expect(r.entities.length).toBe(2);
  });
});

describe('companies have no phone and no four-part name', () => {
  it('a company is not asked for a phone or a long name', () => {
    expect(clientIssues({ id: 'c', type: 'company', name: 'ميمكو' }, {})).toEqual([]);
    // typed as a person by an import, but the name reads like a company
    expect(clientIssues({ id: 'c', type: 'person', name: 'الشركة المصرية للمطارات' }, {})).toEqual([]);
    expect(clientIssues({ id: 'c', type: 'person', name: 'دار مصر للتنمية السياحية' }, {})).toEqual([]);
  });
  it('a person still is', () => {
    expect(clientIssues({ id: 'p', type: 'person', name: 'سالي عوني' }, {})).toEqual(['الاسم أقل من رباعي', 'مفيش تليفون']);
    expect(clientIssues({ id: 'p', type: 'person', name: 'مينا مأمون جرجس سلوانس' }, { phone: '0100' })).toEqual([]);
  });
  it('a company still gets the power-of-attorney checks', () => {
    const iss = clientIssues({ id: 'c', type: 'company', name: 'كيانكو ستوك' }, { active: [{ title: '5 لسنة 2026' }] });
    expect(iss.some((x) => /توكيل/.test(x))).toBe(true);
    expect(iss.some((x) => /تليفون|رباعي/.test(x))).toBe(false);
  });
  it('company-like names', () => {
    for (const n of ['شركة المدينة الهندسية', 'مؤسسة الأهرام', 'ميمكو للمشروبات والأغذية', 'الشركة المصرية للمطارات', 'النصر ش.م.م', 'Hi Light Co.', 'بنك مصر', 'عبد الرحمن وشركاه']) expect(companyLike(n), n).toBe(true);
    for (const n of ['مينا مأمون جرجس', 'سالي عوني', 'عبد الله محمد', 'حماده الباز', 'ابراهيم سعيد']) expect(companyLike(n), n).toBe(false);
  });
  it('imports type them as companies; the saved type wins too', () => {
    const { entities } = ensureE([], ['ميمكو للمشروبات', 'أيمن محمد السيد'], (() => { let i = 0; return () => 'n' + ++i; })());
    expect(entities.map((e) => e.type)).toEqual(['company', 'person']);
    expect(isCompany({ type: 'company', name: 'بليكونى مصر' })).toBe(true);
    expect(isCompany({ type: 'person', name: 'بليكونى مصر' })).toBe(false);
  });
});
