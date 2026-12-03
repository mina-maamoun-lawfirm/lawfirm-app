import { describe, it, expect } from 'vitest';
import { suggestWork, workCandidates, convertToWork, revertToCase, listsAfter } from '../src/core/workConvert.js';
import { legalLists, FOLLOW } from '../src/core/legal.js';
import { caseStatus } from '../src/core/cases.js';
import { planCases } from '../src/core/casesImport.js';

const cs = (id, subject, extra = {}) => ({ id, subject, no: '123', year: '2024', court: 'محكمة مصر الجديدة', kind: 'مدني', degree: 'أول درجة', cc: 'k1', closed: true, fileNo: id, ...extra });

describe('which cases may be administrative works', () => {
  it('a small number (under 100) where the case number goes, with Arabic digits too', () => {
    expect(suggestWork(cs('a', 'صحه توقيع علي عقد البيع', { no: '10', year: '1900' }))).toMatchObject({ id: 'small', sure: false, noYear: true, type: 'توثيق / صحة توقيع بالشهر العقاري' });
    expect(suggestWork(cs('a', 'اخلاء', { no: '58', year: '2023' }))).toMatchObject({ id: 'small', sure: false, noYear: false, type: 'أخرى' });
    expect(suggestWork(cs('a', 'x', { no: '٣٧' }))).toMatchObject({ id: 'small' });
    expect(suggestWork(cs('a', 'x', { no: '99' }))).toMatchObject({ id: 'small' });
  });

  it('a real case number is never suggested, whatever the title says', () => {
    for (const [no, subject] of [['100', 'x'], ['4432', 'اعلام ماده وراثه'], ['9611', 'صحه توقيع على عقد الهبة'], ['810', 'جنحه ضرب'], ['2025/3', 'x'], ['0', 'x'], ['', 'اعلام وراثه']]) {
      expect(suggestWork(cs('a', subject, { no })), `${no} ${subject}`).toBeNull();
    }
  });

  it('a paper with no number and no court was never a lawsuit: it is sure', () => {
    expect(suggestWork(cs('a', 'صحة توقيع على عقد بيع', { court: '', no: '', year: '' }))).toMatchObject({ id: 'blank', sure: true, noYear: true, type: 'توثيق / صحة توقيع بالشهر العقاري' });
    expect(suggestWork(cs('a', 'x', { court: '', no: '' }))).toMatchObject({ id: 'blank', type: 'أخرى' });
  });

  it('skips works, and cases the office said are not works', () => {
    expect(suggestWork({ ...cs('a', 'x', { no: '10' }), work: true })).toBeNull();
    expect(suggestWork(cs('a', 'x', { no: '10', notWork: true }))).toBeNull();
    expect(suggestWork(null)).toBeNull();
  });

  it('groups the candidates, the sure group first and the smallest numbers first', () => {
    const g = workCandidates([cs('1', 'x', { no: '63' }), cs('2', 'x', { no: '', court: '' }), cs('3', 'x', { no: '10' }), cs('4', 'x', { no: '4432' })]);
    expect(g.map((x) => [x.id, x.sure, x.items.map((i) => i.c.id)])).toEqual([['blank', true, ['2']], ['small', false, ['3', '1']]]);
  });
});

describe('turning a case into a work', () => {
  const L = legalLists({}, []);
  const c = cs('c1', 'اعلام وراثه', { opponent: 'فلان', notes: 'ملاحظة', imp: ['من غير رقم دعوى', 'اسم المحكمة غير مكتمل'], lawyers: [] });
  const ss = [
    { id: 's1', caseId: 'c1', d: '2024-11-10', status: 'done', decision: 'حكم', note: 'ضبط واشهاد', court: c.court, circuit: '٣', deadline: { type: 'app', due: '2024-12-10' }, title: '123 لسنة 2024 مدني' },
    { id: 's2', caseId: 'c1', d: '2024-12-01', status: 'upcoming', title: 'x' },
    { id: 's9', caseId: 'other', d: '2024-12-01', status: 'done', decision: 'حكم' },
  ];

  it('keeps the case fields, adds the work ones, and puts the old number and opponent in the notes', () => {
    const { doc } = convertToWork(c, ss, 'إعلام وراثة');
    expect(doc).toMatchObject({ id: 'c1', work: true, workType: 'إعلام وراثة', wasCase: true, kind: 'مدني', degree: 'أول درجة', court: 'محكمة مصر الجديدة', cc: 'k1', closed: true, fileNo: 'c1', stepsDone: [] });
    expect(doc.notes).toBe('ملاحظة — كانت قضية: دعوى 123 لسنة 2024 — الخصم: فلان');
    expect(doc.ino).toBeUndefined();
    expect(doc.imp).toEqual(['اسم المحكمة غير مكتمل']);
  });

  it('takes the number typed by hand, and gives none when nothing was typed', () => {
    expect(convertToWork(c, [], 'إعلام وراثة', { ino: '41', iyr: '2025' }).doc).toMatchObject({ ino: 41, iyr: '2025' });
    expect(convertToWork(c, [], 'إعلام وراثة', { ino: '', iyr: '' }).doc.ino).toBeUndefined();
    expect(convertToWork(c, [], 'إعلام وراثة').doc.iyr).toBeUndefined();
  });

  it('turns decided sessions into plain follow-ups that remember the decision, and drops appeal deadlines', () => {
    const { sessions } = convertToWork(c, ss, 'إعلام وراثة');
    expect(sessions).toHaveLength(2);
    const [done, up] = sessions;
    expect(done).toMatchObject({ id: 's1', status: 'done', decision: FOLLOW, note: 'حكم — ضبط واشهاد', circuit: '', title: 'إعلام وراثة — اعلام وراثه', was: { decision: 'حكم', note: 'ضبط واشهاد', deadline: { type: 'app', due: '2024-12-10' } } });
    expect(done.deadline).toBeUndefined();
    expect(up).toMatchObject({ id: 's2', status: 'upcoming', title: 'إعلام وراثة — اعلام وراثه' });
  });

  it('a converted work is not «judged» even if the session said judgment, and stays closed when the case was', () => {
    const { doc, sessions } = convertToWork(c, ss, 'إعلام وراثة');
    expect(caseStatus({ ...c, closed: false }, ss.slice(0, 1))).toBe('judged');
    expect(caseStatus({ ...doc, closed: false }, sessions.slice(0, 1))).toBe('open');
    expect(caseStatus(doc, sessions)).toBe('closed');
  });

  it('puts it back exactly as a case: decisions and deadlines return', () => {
    const { doc, sessions } = convertToWork(c, ss, 'إعلام وراثة');
    const back = revertToCase(doc, sessions);
    expect(back.doc.work).toBe(false);
    expect(back.doc.workType).toBeUndefined(); expect(back.doc.wasCase).toBeUndefined(); expect(back.doc.stepsDone).toBeUndefined(); expect(back.doc.wasNotes).toBeUndefined();
    expect(back.doc.notes).toBe('ملاحظة');
    expect(revertToCase({ ...doc, ino: 4, iyr: '2025' }, []).doc.ino).toBeUndefined();
    expect(back.sessions[0]).toMatchObject({ id: 's1', decision: 'حكم', note: 'ضبط واشهاد', deadline: { type: 'app', due: '2024-12-10' }, title: '123 لسنة 2024 مدني' });
    expect(back.sessions[0].was).toBeUndefined();
    expect(back.sessions[1].title).toBe('123 لسنة 2024 مدني');
  });

  it('adds the new types and the bodies to the lists, and only when something is missing', () => {
    const { doc } = convertToWork(c, [], 'إعلام وراثة');
    const out = listsAfter(L, [doc]);
    expect(out.workTypes.map((t) => t.name)).toEqual([...L.workTypes.map((t) => t.name), 'إعلام وراثة']);
    expect(out.bodies).toEqual(['محكمة مصر الجديدة']);
    expect(listsAfter({ workTypes: out.workTypes, bodies: out.bodies }, [doc])).toBeNull();
    expect(listsAfter(L, [{ workType: 'أخرى', court: '' }])).toBeNull();
  });
});

describe('re-importing a report after a case became a work', () => {
  it('does not bring the same case back', () => {
    const row = { fileNo: '173', no: '4432', year: '2024', court: 'محكمة مصر الجديدة', client: 'موكل تجربة', opponent: '', title: 'اعلام ماده وراثه', status: 'Closed', last: '2024-12-21', next: '', decision: 'ضبط واشهاد' };
    const existing = [{ id: 'w1', work: true, wasCase: true, no: '4432', year: '2024', court: 'محكمة مصر الجديدة', fileNo: '173' }];
    expect(planCases([row], { existing }).stats.skipped).toBe(1);
    expect(planCases([row], { existing: [{ ...existing[0], wasCase: undefined }] }).stats.skipped).toBe(0);
  });
});
