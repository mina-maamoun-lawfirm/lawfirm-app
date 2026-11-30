import { test, expect } from 'vitest';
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
