import { describe, it, expect } from 'vitest';
import { inoLabel, workYear, nextIno, inoTaken, numberOld, approveCase, digitsOnly, suggestYear, checkTyped } from '../src/core/works.js';

const w = (id, ino, iyr, extra = {}) => ({ id, work: true, ino, iyr, ...extra });
const ts = (y, m = 5) => new Date(`${y}-${String(m).padStart(2, '0')}-10T10:00:00`).getTime();

describe('internal numbers of administrative works', () => {
  it('writes number/year, or nothing when there is none', () => {
    expect(inoLabel(w('a', 37, '2026'))).toBe('37/2026');
    expect(inoLabel({ id: 'b', work: true })).toBe('');
    expect(inoLabel(null)).toBe('');
  });

  it('starts at 1 in a new year and goes on from the biggest in the same year', () => {
    const cases = [w('a', 1, '2025'), w('b', 2, '2025'), w('c', 7, '2026'), w('d', 3, '2026')];
    expect(nextIno(cases, '2026')).toBe(8);
    expect(nextIno(cases, '2025')).toBe(3);
    expect(nextIno(cases, '2027')).toBe(1);
  });

  it('ignores ordinary cases and works with no number, and deleting never shifts the numbers', () => {
    const cases = [{ id: 'k', ino: 50, iyr: '2026' }, w('a', 1, '2026'), w('b', undefined, '2026'), w('d', 3, '2026')];
    expect(nextIno(cases, '2026')).toBe(4);
    expect(nextIno(cases.filter((c) => c.id !== 'a'), '2026')).toBe(4);
  });

  it('can leave out the work being edited', () => {
    const cases = [w('a', 5, '2026')];
    expect(nextIno(cases, '2026', 'a')).toBe(1);
    expect(inoTaken(cases, 5, '2026')).toBe(true);
    expect(inoTaken(cases, 5, '2026', 'a')).toBe(false);
    expect(inoTaken(cases, 5, '2025')).toBe(false);
  });

  it('a work belongs to the year stored, else the year it was registered', () => {
    expect(workYear({ iyr: '2025', ts: ts(2026) }, '2026')).toBe('2025');
    expect(workYear({ ts: ts(2024) }, '2026')).toBe('2024');
    expect(workYear({}, '2026')).toBe('2026');
  });

  it('numbers old works oldest first, each year from 1, after numbers already given', () => {
    const cases = [
      w('o1', undefined, undefined, { ts: ts(2025, 3) }),
      w('o2', undefined, undefined, { ts: ts(2026, 1) }),
      w('o3', undefined, undefined, { ts: ts(2026, 4) }),
      w('x', 4, '2026', { ts: ts(2026, 2) }),
      w('p', undefined, undefined, { ts: ts(2026, 6), pending: true }),
      { id: 'k', ts: ts(2026, 1) },
    ];
    expect(numberOld(cases, '2026')).toEqual([
      { id: 'o1', ino: 1, iyr: '2025' },
      { id: 'o2', ino: 5, iyr: '2026' },
      { id: 'o3', ino: 6, iyr: '2026' },
    ]);
  });

  it('approving a lawyer\'s work gives it the next number of this year; a case and a numbered work are left alone', () => {
    const cases = [w('a', 3, '2026')];
    expect(approveCase({ id: 'n', work: true, pending: true }, cases, '2026', 5)).toEqual({ id: 'n', work: true, pending: false, approvedAt: 5, ino: 4, iyr: '2026' });
    expect(approveCase({ id: 'k', pending: true }, cases, '2026', 5)).toEqual({ id: 'k', pending: false, approvedAt: 5 });
    expect(approveCase({ id: 'm', work: true, pending: true, ino: 9, iyr: '2025' }, cases, '2026', 5)).toMatchObject({ ino: 9, iyr: '2025' });
  });
});

describe('typing the old numbers by hand', () => {
  it('reads Arabic-Indic digits too', () => {
    expect(digitsOnly('٣٧')).toBe('37');
    expect(digitsOnly(' 12/ ')).toBe('12');
    expect(digitsOnly('۴۵')).toBe('45');
    expect(digitsOnly(null)).toBe('');
  });

  it('offers the work\'s own year, else the filing year, else the first session\'s, never a nonsense year', () => {
    expect(suggestYear({ id: 'a', iyr: '2021', year: '2024' })).toBe('2021');
    expect(suggestYear({ id: 'a', year: '2024' })).toBe('2024');
    expect(suggestYear({ id: 'a', year: '1900' }, [{ caseId: 'a', d: '2023-05-01' }, { caseId: 'a', d: '2022-03-02' }, { caseId: 'b', d: '2010-01-01' }])).toBe('2022');
    expect(suggestYear({ id: 'a', year: '76' })).toBe('');
  });

  it('accepts what is typed, skips empty rows, and keeps the number as a number', () => {
    const r = checkTyped([w('x', 5, '2024')], [{ id: 'a', ino: '٧', iyr: '2024' }, { id: 'b', ino: '', iyr: '2024' }, { id: 'c', ino: '8', iyr: '٢٠٢٤' }]);
    expect(r.bad).toEqual([]);
    expect(r.ok).toEqual([{ id: 'a', ino: 7, iyr: '2024' }, { id: 'c', ino: 8, iyr: '2024' }]);
  });

  it('refuses a number another work has in that year, one typed twice, and a missing or odd year', () => {
    const r = checkTyped([w('x', 5, '2024'), w('y', 5, '2023')], [
      { id: 'a', ino: '5', iyr: '2024' }, { id: 'b', ino: '5', iyr: '2023' }, { id: 'c', ino: '9', iyr: '2024' }, { id: 'd', ino: '9', iyr: '2024' }, { id: 'e', ino: '3', iyr: '' }, { id: 'f', ino: '3', iyr: '24' },
    ]);
    expect(r.ok.map((x) => x.id)).toEqual(['c']);
    expect(Object.fromEntries(r.bad.map((x) => [x.id, x.why]))).toMatchObject({ a: 'الرقم ده متاخد لعمل تاني في نفس السنة', b: 'الرقم ده متاخد لعمل تاني في نفس السنة', d: 'الرقم ده مكتوب مرتين في اللي كتبته', e: 'اكتب السنة (٤ أرقام)', f: 'اكتب السنة (٤ أرقام)' });
  });

  it('a work that is being renumbered does not clash with its own old number, and cases never clash', () => {
    const cases = [w('a', 5, '2024'), { id: 'k', ino: 5, iyr: '2024' }];
    expect(checkTyped(cases, [{ id: 'a', ino: '5', iyr: '2024' }]).ok).toEqual([{ id: 'a', ino: 5, iyr: '2024' }]);
  });

  it('the automatic number of a new work goes on after the biggest typed one', () => {
    const typed = checkTyped([], [{ id: 'a', ino: '41', iyr: '2025' }, { id: 'b', ino: '7', iyr: '2025' }]).ok;
    const cases = typed.map((t) => w(t.id, t.ino, t.iyr));
    expect(nextIno(cases, '2025')).toBe(42);
    expect(nextIno(cases, '2026')).toBe(1);
  });
});
