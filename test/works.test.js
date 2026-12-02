import { describe, it, expect } from 'vitest';
import { inoLabel, workYear, nextIno, inoTaken, numberOld, approveCase } from '../src/core/works.js';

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
