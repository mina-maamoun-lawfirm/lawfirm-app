import { describe, it, expect } from 'vitest';
import { caseSummary, withSummary, caseStatus, sessionsSince, splitSessions, courtSessions, workSessions } from '../src/core/cases.js';
import { workProgress } from '../src/core/legal.js';
import { stepRows, fileInfo } from '../src/core/lawyerSessions.js';
import { casesWithoutNext } from '../src/core/agenda.js';

const old = [
  { id: 'a', caseId: 'c', d: '2024-01-10', status: 'done', decision: 'تأجيل للمذكرات', h: 'h2' },
  { id: 'b', caseId: 'c', d: '2024-03-10', status: 'done', decision: 'حجز للحكم', h: 'h2', circuit: '7', judgment: { outcome: 'لصالحنا', x: 1 } },
];

describe('case summary (what a case keeps about its old sessions)', () => {
  it('keeps the latest decision and the decided steps', () => {
    const s = caseSummary([...old, { id: 'u', caseId: 'c', d: '2027-01-01', status: 'upcoming' }]);
    expect(s.n).toBe(2);
    expect(s.last).toEqual({ id: 'b', d: '2024-03-10', decision: 'حجز للحكم', judgment: { outcome: 'لصالحنا' }, circuit: '7', court: '' });
    expect(s.steps['تأجيل للمذكرات']).toEqual({ d: '2024-01-10', h: 'h2' });
    expect(caseSummary([]).last).toBeNull();
  });

  it('the status of a case whose decisions are no longer loaded still comes out right', () => {
    const c = { id: 'c', sx: caseSummary(old) };
    expect(caseStatus({ id: 'c' }, [])).toBe('open'); // without the summary it would look open
    expect(caseStatus(c, [])).toBe('reserved');
    expect(caseStatus(c, [{ id: 'n', caseId: 'c', d: '2026-11-01', status: 'done', decision: 'حكم' }])).toBe('judged'); // a newer loaded decision wins
  });

  it('adds the remembered decision only when nothing as new is loaded', () => {
    const c = { id: 'c', sx: caseSummary(old) };
    expect(withSummary(c, old)).toBe(old);
    const w = withSummary(c, []);
    expect(w).toHaveLength(1);
    expect(w[0]).toMatchObject({ caseId: 'c', status: 'done', decision: 'حجز للحكم', fromSummary: true });
    expect(withSummary({ id: 'x' }, old)).toBe(old);
  });

  it('a work keeps the steps its old follow-ups did', () => {
    const L = { workTypes: [{ name: 'تأسيس', steps: ['حجز الاسم', 'العقد'] }] };
    const w = { id: 'w', work: true, workType: 'تأسيس', sx: caseSummary([{ id: 'f', caseId: 'w', d: '2024-05-01', status: 'done', decision: 'حجز الاسم', att: 'h3' }]) };
    expect(workProgress(w, [], L).done).toEqual(['حجز الاسم']);
    expect(stepRows(w, [], L)[0]).toMatchObject({ done: true, via: 'follow', d: '2024-05-01', h: 'h3' });
    expect(fileInfo(w, [], L, '2026-12-04').last).toMatchObject({ decision: 'حجز الاسم' });
  });

  it('a case with no upcoming session is listed with its remembered last decision', () => {
    const c = { id: 'c', sx: { ...caseSummary(old), last: { ...caseSummary(old).last, decision: 'تأجيل للإعلان' } } };
    const r = casesWithoutNext([c], [], '2026-12-04');
    expect(r).toHaveLength(1);
    expect(r[0].last).toMatchObject({ d: '2024-03-10' });
  });

  it('the window starts SESS_WINDOW days back', () => {
    expect(sessionsSince('2026-12-04')).toBe('2026-08-06');
  });
});

it('court sessions and works follow-ups are kept apart', () => {
  const cases = [{ id: 'c1' }, { id: 'w1', work: true }];
  const sessions = [{ id: 's1', caseId: 'c1' }, { id: 's2', caseId: 'w1' }, { id: 's3', caseId: 'gone' }];
  expect(courtSessions(sessions, cases).map((s) => s.id)).toEqual(['s1', 's3']);
  expect(workSessions(sessions, cases).map((s) => s.id)).toEqual(['s2']);
  expect(splitSessions(sessions, cases)).toBe(splitSessions(sessions, cases)); // cached
  expect(workSessions(sessions, [{ id: 'w1' }])).toEqual([]); // a new cases list is read again
});
