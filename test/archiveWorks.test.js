import { describe, it, expect } from 'vitest';
import { adminFiles, caseFor, planWorks, workFromFile } from '../src/core/archiveWorks.js';

const f = (seq, caseNo, year, extra = {}) => ({ id: 'f' + seq, seq, d: `${year}-0${(seq % 9) + 1}-01`, cc: 'k' + seq, type: 'أوراق موكل', subject: 'أوراق خاصه بالموكل', opponent: 'الحفظ', caseNo: String(caseNo), year: String(year), last: 'تم', ...extra });
const bodies = ['وزاره التموين والتجاره', 'الضرائب العقاريه'];

describe('which archive files are administrative works to register', () => {
  it('takes the papers that are not cases, not linked yet and not a lawyer\'s pending request', () => {
    const list = [f(1, 1, 2018), f(2, 5, 2018, { type: 'قضية' }), f(3, 7, 2018, { caseId: 'c1' }), f(4, 9, 2018, { pending: true }), f(5, 2, 2018, { type: 'إجراءات وإنذارات' })];
    expect(adminFiles(list).map((x) => x.id)).toEqual(['f1', 'f5']);
  });

  it('a file belongs to an existing case only with the same number, year and client', () => {
    const cases = [{ id: 'c1', no: '105', year: '2022', cc: 'k1' }, { id: 'c2', no: '105', year: '2022', cc: 'k9' }, { id: 'w', work: true, no: '105', year: '2022', cc: 'k1' }];
    expect(caseFor(f(1, '105', 2022), cases)?.id).toBe('c1');
    expect(caseFor(f(1, '106', 2022), cases)).toBeNull();
    expect(caseFor(f(2, '105', 2022), cases)).toBeNull();
    expect(caseFor(f(1, '', 2022), cases)).toBeNull();
  });
});

describe('planning one work per archive file', () => {
  it('a number under 100 is the internal number, with its year', () => {
    const [p] = planWorks([f(1, '٧', 2018)]);
    expect(p).toMatchObject({ ino: 7, iyr: '2018', no: '', year: '2018', clash: '', workType: 'أوراق خاصه بالموكل' });
  });

  it('a number of 100 or more is the number of the paper, not an internal number', () => {
    const [p] = planWorks([f(1, 13975, 2018, { subject: 'محضر ادارى' })]);
    expect(p).toMatchObject({ ino: '', no: '13975', year: '2018', workType: 'محضر ادارى' });
  });

  it('the first file keeps a repeated number, the later one is left without it and says so', () => {
    const ps = planWorks([f(3, 1, 2025, { d: '2025-05-01' }), f(1, 1, 2025, { d: '2025-02-01' }), f(2, 1, 2024, { d: '2024-02-01' })]);
    expect(ps.map((p) => [p.f.seq, p.ino, p.clash])).toEqual([[2, 1, ''], [1, 1, ''], [3, '', '1/2025']]);
    expect(workFromFile(ps[2], { ino: '', iyr: '' }).notes).toContain('رقمه في شيت الحفظ كان 1/2025');
  });

  it('a number a work already has in that year is not given again', () => {
    const [p] = planWorks([f(1, 4, 2025)], { cases: [{ id: 'w', work: true, ino: 4, iyr: '2025' }] });
    expect(p).toMatchObject({ ino: '', clash: '4/2025' });
  });

  it('a year that is not a year gives no internal number', () => {
    expect(planWorks([f(1, 4, 0, { year: '' })])[0]).toMatchObject({ ino: '', no: '4', clash: '' });
  });

  it('the other side is the body when it is in the list, else a name kept in the notes, and «الحفظ» means nothing', () => {
    const ps = planWorks([f(1, 1, 2018, { opponent: 'وزاره التموين والتجاره' }), f(2, 2, 2018, { opponent: 'كرستين بكر فؤاد' }), f(3, 3, 2018, { opponent: 'الحفظ' })], { bodies });
    expect(ps.map((p) => [p.court, p.party])).toEqual([['وزاره التموين والتجاره', ''], ['', 'كرستين بكر فؤاد'], ['', '']]);
  });

  it('the type of work is the subject as the office wrote it, «أخرى» when there is none', () => {
    expect(planWorks([f(1, 1, 2018, { subject: 'مستندات تأسيس شركه' }), f(2, 2, 2018, { subject: '' })]).map((p) => p.workType)).toEqual(['مستندات تأسيس شركه', 'أخرى']);
  });

  it('marks the file that belongs to an existing case', () => {
    const [p] = planWorks([f(1, 105, 2022)], { cases: [{ id: 'c1', no: '105', year: '2022', cc: 'k1' }] });
    expect(p.ofCase?.id).toBe('c1');
  });
});

describe('the work made from a file', () => {
  it('is a closed work with the typed number, the client, the body and the notes', () => {
    const [p] = planWorks([f(1, 9, 2018, { opponent: 'كرستين', last: 'حفظ', poa: '12', d: '2018-06-01' })]);
    const w = workFromFile(p, { ino: 9, iyr: '2018' });
    expect(w).toMatchObject({ work: true, workType: 'أوراق خاصه بالموكل', cc: 'k1', court: '', closed: true, ino: 9, iyr: '2018', no: '', year: '2018', poa: '12', lawyers: [], stepsDone: [], fromArchive: true });
    expect(w.notes).toBe('الطرف الآخر: كرستين — آخر ما تم في الحفظ: حفظ');
    expect(new Date(w.ts).toISOString().slice(0, 10)).toBe('2018-06-01');
  });

  it('has no number when none is typed', () => {
    const [p] = planWorks([f(1, 9, 2018)]);
    expect(workFromFile(p, { ino: '', iyr: '' }).ino).toBeUndefined();
    expect(workFromFile(p).iyr).toBeUndefined();
  });
});
