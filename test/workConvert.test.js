import { describe, it, expect } from 'vitest';
import { suggestWork, workCandidates, convertToWork, revertToCase, listsAfter } from '../src/core/workConvert.js';
import { legalLists, FOLLOW } from '../src/core/legal.js';
import { caseStatus } from '../src/core/cases.js';
import { planCases } from '../src/core/casesImport.js';

const cs = (id, subject, extra = {}) => ({ id, subject, no: '123', year: '2024', court: 'محكمة مصر الجديدة', kind: 'مدني', degree: 'أول درجة', cc: 'k1', closed: true, fileNo: id, ...extra });

describe('which cases look like administrative works', () => {
  it('finds the papers that are not lawsuits by what they are called, spelled any way', () => {
    const t = (subject, extra) => suggestWork(cs('a', subject, extra));
    expect(t('اعلام ماده وراثه بتاريخ 18/11/2024')).toMatchObject({ id: 'inherit', type: 'إعلام وراثة', sure: true });
    expect(t('ضبط واشهاد وفاه المرحومة سمية')).toMatchObject({ id: 'inherit', sure: true });
    expect(t('اعلام شرعى للمرحومه / راحيل')).toMatchObject({ id: 'inherit' });
    expect(t('استصدار صيغه تنفذيه لحكم طلاق خارج مصر')).toMatchObject({ id: 'exec', sure: true });
    expect(t('اصدار صيغه تنفيذيه للمره الثانيه')).toMatchObject({ id: 'exec' });
    expect(t('شكوي مكتب عمل عن الفصل')).toMatchObject({ id: 'labour', sure: true });
  });

  it('leaves lawsuits alone, including ones that only mention a similar word', () => {
    for (const s of ['تعويض عن الفصل التعسفى', 'جنحه ضرب', 'طرد واخلاء', 'محضر شيك رقم 47890435', 'شيك رقم 47890434', '.', '', 'صحة ونفاذ على بيع حصة فى سيارة', 'حبس متجمد نفقه']) {
      expect(suggestWork(cs('a', s)), s).toBeNull();
    }
  });

  it('signature authentication, erasing, seals and insurance are only suggested: the office decides', () => {
    expect(suggestWork(cs('a', 'صحه توقيع على عقد الهبة المؤرخ فى 25-9-2026'))).toMatchObject({ id: 'sign', type: 'صحة توقيع بالمحكمة', sure: false });
    expect(suggestWork(cs('a', 'صحه توكيل علي العقد'))).toMatchObject({ id: 'sign', sure: false });
    expect(suggestWork(cs('a', 'فك اختام وادارة منشأء بدون ترخيص'))).toMatchObject({ id: 'seal', sure: false });
    expect(suggestWork(cs('a', 'محو احكام'))).toMatchObject({ id: 'erase', type: 'محو أحكام', sure: false });
    expect(suggestWork(cs('a', 'فض أختام'))).toMatchObject({ id: 'seal' });
    expect(suggestWork(cs('a', 'مخالفة تأمينات'))).toMatchObject({ id: 'insur', sure: false });
  });

  it('a signature paper with no court and no number was done at the notary: it is sure, and it is the notary type', () => {
    expect(suggestWork(cs('a', 'صحة توقيع على عقد بيع', { court: '', no: '', year: '' }))).toMatchObject({ id: 'sign', type: 'توثيق / صحة توقيع بالشهر العقاري', sure: true });
  });

  it('skips works, and cases the office said are not works', () => {
    expect(suggestWork({ ...cs('a', 'محو احكام'), work: true })).toBeNull();
    expect(suggestWork(cs('a', 'محو احكام', { notWork: true }))).toBeNull();
    expect(suggestWork(null)).toBeNull();
  });

  it('groups the candidates, the sure groups first', () => {
    const g = workCandidates([cs('1', 'صحه توقيع على عقد'), cs('2', 'اعلام وراثه'), cs('3', 'اشهاد وراثه'), cs('4', 'جنحه ضرب'), cs('5', 'فض أختام')]);
    expect(g.map((x) => [x.id, x.sure, x.items.length])).toEqual([['inherit', true, 2], ['sign', false, 1], ['seal', false, 1]]);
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
