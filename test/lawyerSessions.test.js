import { describe, it, expect } from 'vitest';
import { monthGrid, shiftMonth, weekStart, dayMap, dayTone, rollGroups, rollText, casesByStatus, caseTimeline, stepRows, tickStep, tickDoc, stepLines, parseSteps } from '../src/core/lawyerSessions.js';

describe('calendar', () => {
  it('month grid starts on Saturday and pads to whole weeks', () => {
    const g = monthGrid('2026-12'); // 1 Dec 2026 is a Tuesday
    expect(g.every((w) => w.length === 7)).toBe(true);
    expect(g[0][0].d).toBe('2026-11-28'); // the Saturday before
    expect(g[0][3]).toEqual({ d: '2026-12-01', inMonth: true });
    expect(g[0][0].inMonth).toBe(false);
    expect(g.at(-1).some((x) => x.d === '2026-12-31')).toBe(true);
    expect(g.flat().filter((x) => x.inMonth)).toHaveLength(31);
  });
  it('a month that starts on the first day of the week has no lead days', () => {
    const g = monthGrid('2026-08'); // 1 Aug 2026 is a Saturday
    expect(g[0][0]).toEqual({ d: '2026-08-01', inMonth: true });
  });
  it('shifts months across a year and finds the week start', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(weekStart('2026-12-03')).toBe('2026-11-28'); // Thursday → the Saturday before
    expect(weekStart('2026-11-28')).toBe('2026-11-28');
  });
  it('colours a day by what is on it', () => {
    const t = '2026-12-03';
    const m = dayMap([
      { d: '2026-12-01', status: 'upcoming' }, { d: '2026-12-02', status: 'done' }, { d: '2026-12-02', status: 'upcoming', pd: 'x' },
      { d: t, status: 'upcoming' }, { d: '2026-12-09', status: 'upcoming' },
    ], t);
    expect(dayTone(m['2026-12-01'], '2026-12-01', t)).toBe('late');
    expect(dayTone(m['2026-12-02'], '2026-12-02', t)).toBe('done'); // a decision sent for approval is not «missing»
    expect(dayTone(m[t], t, t)).toBe('today');
    expect(dayTone(m['2026-12-09'], '2026-12-09', t)).toBe('up');
    expect(dayTone(undefined, '2026-12-05', t)).toBe('');
  });
});

describe('tomorrow\'s roll', () => {
  const cIdx = { a: { no: '2' }, b: { no: '1' }, c: { no: '9' } };
  const ss = [
    { id: 1, caseId: 'a', court: 'جنوب', circuit: '5', title: 't2' }, { id: 2, caseId: 'b', court: 'جنوب', circuit: '5', title: 't1' },
    { id: 3, caseId: 'c', court: 'شمال', circuit: '12', title: 't9' },
  ];
  it('groups by court and circuit and orders the cases', () => {
    const g = rollGroups(ss, cIdx, (c) => c?.no);
    expect(g.map((x) => x.court)).toEqual(['جنوب', 'شمال']);
    expect(g[0].items.map((x) => x.c.no)).toEqual(['1', '2']);
  });
  it('writes the roll as a message', () => {
    const g = rollGroups(ss, cIdx, (c) => c?.no);
    const t = rollText('جلسات بكرة', g, ({ c, s }) => `${c.no}${s.need ? ' — ' + s.need : ''}`);
    expect(t.split('\n')).toEqual(['جلسات بكرة', '', 'جنوب — دائرة 5', '1) 1', '2) 2', '', 'شمال — دائرة 12', '1) 9']);
  });
});

describe('cases by status', () => {
  it('counts per status (works have their own) and finds the next session', () => {
    const t = '2026-12-03';
    const cases = [{ id: 'a' }, { id: 'b' }, { id: 'w', work: true }, { id: 'p', pending: true }, { id: 'z', closed: true }];
    const ss = [
      { caseId: 'a', d: '2026-12-10', status: 'upcoming' },
      { caseId: 'b', d: '2026-11-01', status: 'done', decision: 'حجز للحكم' }, { caseId: 'b', d: '2026-12-20', status: 'upcoming' },
    ];
    const { rows, counts } = casesByStatus(cases, ss, t);
    expect(rows).toHaveLength(5);
    expect(counts).toMatchObject({ all: 5, open: 1, reserved: 1, closed: 1, pending: 1, work: 1 });
    expect(rows.find((r) => r.c.id === 'a').next.d).toBe('2026-12-10');
  });
});

describe('case timeline', () => {
  it('merges sessions and notes, newest first, session before the notes of the same day', () => {
    const c = { id: 'a', log: [{ d: '2026-12-01', h: 'h2', t: 'اتصلت بالموكل' }, { d: '2026-11-01', h: 'h2', t: 'قديمة' }] };
    const ss = [{ id: 's1', caseId: 'a', d: '2026-12-01' }, { id: 's2', caseId: 'a', d: '2026-12-09' }, { id: 'x', caseId: 'other', d: '2026-12-02' }];
    const t = caseTimeline(c, ss);
    expect(t.map((e) => e.kind + e.d)).toEqual(['session2026-12-09', 'session2026-12-01', 'note2026-12-01', 'note2026-11-01']);
  });
});

describe('work steps', () => {
  const L = { workTypes: [{ name: 'تأسيس', steps: ['حجز الاسم', 'العقد', 'السجل'], docs: { العقد: ['عقد التأسيس', 'صورة البطاقة'] } }] };
  const c = { id: 'w', work: true, workType: 'تأسيس', stepsDone: ['حجز الاسم'], stepLog: { 'حجز الاسم': { d: '2026-11-20', h: 'h2' } }, docsDone: { العقد: ['عقد التأسيس'] } };
  it('shows who did a step and when, from a tick or from a follow-up result', () => {
    const ss = [{ caseId: 'w', status: 'done', decision: 'العقد', d: '2026-12-01', h: 'h2', att: 'h3' }];
    const r = stepRows(c, ss, L);
    expect(r[0]).toMatchObject({ step: 'حجز الاسم', done: true, via: 'tick', d: '2026-11-20', h: 'h2' });
    expect(r[1]).toMatchObject({ done: true, via: 'follow', d: '2026-12-01', h: 'h3', docs: ['عقد التأسيس', 'صورة البطاقة'], docsDone: ['عقد التأسيس'] });
    expect(r[2]).toMatchObject({ done: false, via: '', d: '' });
  });
  it('a step the office ticked long ago has no date but is still done', () => {
    expect(stepRows({ ...c, stepLog: undefined }, [], L)[0]).toMatchObject({ done: true, d: '', h: '' });
  });
  it('ticking a step records the date and the lawyer; unticking removes both', () => {
    const on = tickStep(c, 'العقد', { d: '2026-12-03', h: 'h2' });
    expect(on.stepsDone).toEqual(['حجز الاسم', 'العقد']);
    expect(on.stepLog['العقد']).toEqual({ d: '2026-12-03', h: 'h2' });
    const off = tickStep({ ...c, ...on }, 'العقد', { d: 'x', h: 'y' });
    expect(off.stepsDone).toEqual(['حجز الاسم']);
    expect(off.stepLog).toEqual({ 'حجز الاسم': { d: '2026-11-20', h: 'h2' } });
  });
  it('ticks and unticks a paper, dropping an empty step', () => {
    expect(tickDoc(c, 'العقد', 'صورة البطاقة').docsDone['العقد']).toEqual(['عقد التأسيس', 'صورة البطاقة']);
    expect(tickDoc(c, 'العقد', 'عقد التأسيس').docsDone).toEqual({});
  });
});

describe('step lines in the settings editor', () => {
  it('round-trips steps with their papers', () => {
    const t = { steps: ['حجز الاسم', 'العقد'], docs: { العقد: ['عقد التأسيس', 'صورة البطاقة'] } };
    expect(stepLines(t)).toEqual(['حجز الاسم', 'العقد: عقد التأسيس، صورة البطاقة']);
    expect(parseSteps(stepLines(t))).toEqual(t);
  });
  it('ignores blank lines and accepts a western comma', () => {
    expect(parseSteps(['  ', 'أ: ب, ج', 'د:'])).toEqual({ steps: ['أ', 'د'], docs: { أ: ['ب', 'ج'] } });
  });
});

import { fileInfo } from '../src/core/lawyerSessions.js';
describe('file info for the lists', () => {
  const T = '2026-12-04';
  const L = { workTypes: [{ name: 'تأسيس', steps: ['أ', 'ب'] }] };
  it('a case: status, the next session, the last decision', () => {
    const ss = [{ caseId: 'a', d: '2026-11-01', status: 'done', decision: 'تأجيل' }, { caseId: 'a', d: '2026-12-10', status: 'upcoming', need: 'مذكرة' }, { caseId: 'x', d: '2026-12-05' }];
    const r = fileInfo({ id: 'a' }, ss, L, T);
    expect(r).toMatchObject({ st: 'open', lateDays: 0, p: null });
    expect(r.next.need).toBe('مذكرة'); expect(r.last.decision).toBe('تأجيل');
  });
  it('a work whose follow-up passed is late; a finished one has no next', () => {
    const late = fileInfo({ id: 'w', work: true, workType: 'تأسيس', stepsDone: ['أ'] }, [{ caseId: 'w', d: '2026-12-01', status: 'upcoming' }], L, T);
    expect(late).toMatchObject({ st: 'wlate', lateDays: 3 });
    expect(late.p.done).toEqual(['أ']);
    expect(fileInfo({ id: 'w', work: true, workType: 'تأسيس', closed: true }, [{ caseId: 'w', d: '2026-12-01', status: 'upcoming' }], L, T)).toMatchObject({ st: 'wdone', next: null });
    expect(fileInfo({ id: 'w', work: true, pending: true }, [], L, T).st).toBe('pending');
  });
});
