import { describe, it, expect } from 'vitest';
import { diffCase, applyChanges, indexEdits, markPending, fieldsOf, sessionProblem, CASE_FIELDS } from '../src/core/edits.js';
import { missingDecisions } from '../src/core/cases.js';
import { toRecord } from '../src/core/legal.js';

const c = { id: 'c1', no: '100', year: '2024', court: 'محكمة شبرا الخيمة', circuit: '3', kind: 'مدني', degree: 'أول درجة', cc: 'e1', clientRole: 'مدعي', opponent: 'خصم', oppRole: 'مدعى عليه', subject: '', lawyers: ['h1'], poa: '', box: '', notes: '', closed: false };

describe('diffCase', () => {
  it('lists only what really changed', () => {
    expect(diffCase(c, { ...c, opponent: 'خصم جديد', notes: 'ملاحظة' })).toEqual({ opponent: 'خصم جديد', notes: 'ملاحظة' });
  });
  it('ignores spaces and empty vs missing', () => {
    expect(diffCase(c, { ...c, opponent: '  خصم ', subject: undefined, poa: '', circuit: ' 3 ' })).toEqual({});
  });
  it('compares lawyer lists without caring about the order', () => {
    expect(diffCase({ ...c, lawyers: ['a', 'b'] }, { ...c, lawyers: ['b', 'a'] })).toEqual({});
    expect(diffCase(c, { ...c, lawyers: ['h1', 'h2'] })).toEqual({ lawyers: ['h1', 'h2'] });
  });
  it('closing and re-opening are changes too', () => {
    expect(diffCase(c, { ...c, closed: true })).toEqual({ closed: true });
    expect(diffCase({ ...c, closed: true }, { ...c, closed: false })).toEqual({ closed: false });
    expect(diffCase({ ...c, closed: undefined }, { ...c, closed: false })).toEqual({});
  });
  it('never reports a field a lawyer may not touch', () => {
    expect(diffCase(c, { ...c, pending: true, by: 'x', ts: 5, imp: ['x'] })).toEqual({});
  });
  it('a work has its own fields', () => {
    const w = { work: true, workType: 'توكيل', no: '', year: '', court: 'الشهر العقاري', cc: 'e1', lawyers: [], stepsDone: [] };
    expect(fieldsOf(w)).not.toContain('opponent'); expect(fieldsOf(c)).toBe(CASE_FIELDS);
    expect(diffCase(w, { ...w, stepsDone: ['حجز موعد'] })).toEqual({ stepsDone: ['حجز موعد'] });
  });
});

describe('applyChanges', () => {
  it('puts the approved values on the case and leaves the rest', () => {
    const out = applyChanges(c, { opponent: 'جديد', lawyers: ['h2'] });
    expect(out).toMatchObject({ no: '100', opponent: 'جديد', lawyers: ['h2'] }); expect(c.opponent).toBe('خصم');
  });
  it('an emptied POA link is removed', () => {
    expect(applyChanges({ ...c, poaId: 'p1' }, { poaId: '' }).poaId).toBeUndefined();
  });
});

describe('pending decisions', () => {
  const edits = [{ id: 'e1', status: 'pending', kind: 'decision', sessionId: 's1', caseId: 'c1' }, { id: 'e2', status: 'rejected', kind: 'decision', sessionId: 's2', caseId: 'c1' }, { id: 'e3', status: 'pending', kind: 'case', caseId: 'c1' }];
  const ss = [{ id: 's1', d: '2026-11-01', status: 'upcoming' }, { id: 's2', d: '2026-11-02', status: 'upcoming' }];
  it('a session whose decision waits for approval is marked, a rejected one is not', () => {
    const m = markPending(ss, edits); expect(m[0].pd).toBe('e1'); expect(m[1].pd).toBeUndefined();
  });
  it('and it stops counting as «no decision yet»', () => {
    const m = markPending(ss, edits);
    expect(missingDecisions(m, '2026-11-30').map((s) => s.id)).toEqual(['s2']);
    expect(toRecord(m, '2026-11-30').map((s) => s.id)).toEqual(['s2']);
  });
  it('groups by case', () => { const i = indexEdits(edits); expect(i.pending).toHaveLength(2); expect(i.byCase.c1).toHaveLength(3); });
});

describe('sessionProblem', () => {
  it('asks for a date and refuses a past one', () => {
    expect(sessionProblem('')).toBeTruthy(); expect(sessionProblem('2026-01-01', '2026-11-30')).toBeTruthy(); expect(sessionProblem('2026-12-01', '2026-11-30')).toBe('');
  });
});
