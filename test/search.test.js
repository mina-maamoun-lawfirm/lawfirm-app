import { describe, it, expect } from 'vitest';
import { searchAll, matches } from '../src/core/search.js';

const entities = [{ id: 'e1', name: 'شركة النور للتجارة', type: 'company' }, { id: 'e2', name: 'مينا جرجس حنا فهمي', type: 'person' }, { id: 'e3', name: 'مكتب', type: 'office' }, { id: 'e4', name: 'نور قديم', type: 'person', off: true }];
const phones = { e1: '01001234567', e2: '0122 555 7788' };
const cases = [
  { id: 'c1', no: '7844', year: '2026', kind: 'مدني', court: 'محكمة شمال القاهرة', opponent: 'مصنع الأمل', cc: 'e1' },
  { id: 'c2', no: '311', year: '2025', kind: 'عمال', court: 'استئناف القاهرة', opponent: 'شركة الفجر', cc: 'e2' },
  { id: 'w1', work: true, workType: 'تأسيس شركة', subject: 'شركة الأمل', court: 'السجل التجاري', cc: 'e2', ino: 12, iyr: '2025' },
  { id: 'c9', no: '1', year: '2026', cc: 'e1', pending: true, by: 'u1', court: 'محكمة x' },
];
const poas = [{ id: 'p1', no: '4521', letter: 'ب', year: '2024', names: ['مينا جرجس حنا فهمي'], onBehalf: '' }];
const archive = [{ id: 'f1', cc: 'e1', caseNo: '55', year: '2022', box: 'صندوق ٣', no: 7, subject: 'عقد إيجار', status: 'بالحفظ' }, { id: 'f2', pending: true, cc: 'e1', caseNo: '1' }];
const A = { entities, cases, poas, archive, phones };
const g = (r, k) => r.find((x) => x.g === k)?.items || [];

describe('search matching', () => {
  it('every word has to be there, in any order, ignoring letter variants', () => {
    expect(matches('شركة النور للتجارة 2024', 'نور ٢٠٢٤'.replace('٢٠٢٤', '2024'))).toBe(true);
    expect(matches('شركه النور', 'شركة')).toBe(true);
    expect(matches('شركة النور', 'نور فجر')).toBe(false);
    expect(matches('abc', '   ')).toBe(false);
  });
});

describe('searching clients, cases, works, powers of attorney and archive files', () => {
  it('finds a client by name and shows the phone; offices and hidden clients never show', () => {
    const r = searchAll('نور', A);
    expect(g(r, 'clients').map((x) => x.id)).toEqual(['e1']);
    expect(g(r, 'clients')[0]).toMatchObject({ phone: '01001234567', sub: '01001234567' });
  });

  it('finds a client by a part of the phone typed with spaces or Arabic digits', () => {
    expect(g(searchAll('0122 555', A), 'clients').map((x) => x.id)).toEqual(['e2']);
    expect(g(searchAll('٠١٠٠١٢٣', A), 'clients').map((x) => x.id)).toEqual(['e1']);
    expect(g(searchAll('7788', A), 'clients').map((x) => x.id)).toEqual(['e2']);
  });

  it('a short number is not taken as a phone', () => {
    expect(g(searchAll('12', A), 'clients')).toEqual([]);
  });

  it('keeps cases and administrative works in their own groups', () => {
    const r = searchAll('الأمل', A);
    expect(g(r, 'cases').map((x) => x.id)).toEqual(['c1']);
    expect(g(r, 'works').map((x) => x.id)).toEqual(['w1']);
    expect(g(r, 'works')[0].sub).toContain('رقم 12/2025');
  });

  it('finds a case by «number/year», and a work by its internal number', () => {
    expect(g(searchAll('7844/2026', A), 'cases').map((x) => x.id)).toEqual(['c1']);
    expect(g(searchAll('٣١١ / ٢٠٢٥', A), 'cases').map((x) => x.id)).toEqual(['c2']);
    expect(g(searchAll('12/2025', A), 'works').map((x) => x.id)).toEqual(['w1']);
    expect(searchAll('7844/2025', A)).toEqual([]);
  });

  it('a case a lawyer filed and the office has not approved yet is still found', () => {
    expect(g(searchAll('محكمة x', A), 'cases').map((x) => x.id)).toEqual(['c9']);
  });

  it('finds a power of attorney and an archive file, but not an archive request still waiting', () => {
    expect(g(searchAll('4521', A), 'poas')[0].title).toContain('4521');
    expect(g(searchAll('4521/2024', A), 'poas').map((x) => x.id)).toEqual(['p1']);
    expect(g(searchAll('إيجار', A), 'archive').map((x) => x.id)).toEqual(['f1']);
    expect(g(searchAll('55/2022', A), 'archive').map((x) => x.id)).toEqual(['f1']);
  });

  it('caps each group and reports the total', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ id: 'x' + i, no: String(100 + i), year: '2020', court: 'محكمة كبيرة', cc: 'e1' }));
    const r = searchAll('كبيرة', { ...A, cases: many }, 5);
    expect(r[0]).toMatchObject({ g: 'cases', total: 20 });
    expect(r[0].items).toHaveLength(5);
  });

  it('nothing typed, nothing found', () => {
    expect(searchAll('', A)).toEqual([]);
    expect(searchAll('   ', A)).toEqual([]);
    expect(searchAll('لا يوجد شيء كده', A)).toEqual([]);
  });
});
