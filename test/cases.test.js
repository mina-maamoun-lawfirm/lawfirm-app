import { test, expect } from 'vitest';
import { addDays, suggestDeadline, deadlineFor, caseStatus, openDeadlines, missingDecisions } from '../src/core/cases.js';
test('deadlines', () => {
  expect(addDays('2026-11-29', 40)).toBe('2027-01-08');
  expect(suggestDeadline({ kind: 'عمال' }, 'حكم')).toBe('app');
  expect(suggestDeadline({ kind: 'مدني', degree: 'استئناف' }, 'حكم')).toBe('cass');
  expect(suggestDeadline({ kind: 'جنح' }, 'حكم')).toBe('appM');
  expect(suggestDeadline({}, 'شطب')).toBe('renew');
  expect(deadlineFor('cass', '2026-11-01')).toMatchObject({ due: '2026-12-31', type: 'cass' });
  expect(deadlineFor('app', '2026-11-01', { deadlines: [{ id: 'app', name: 'x', days: 30 }] }).due).toBe('2026-12-01');
});
test('status and lists', () => {
  const s = [{ id: 1, d: '2026-10-01', status: 'done', decision: 'تأجيل للاطلاع' }, { id: 2, d: '2026-11-01', status: 'done', decision: 'حجز للحكم' }, { id: 3, d: '2026-11-20', status: 'upcoming' }];
  expect(caseStatus({}, s)).toBe('reserved');
  expect(caseStatus({}, [{ d: '2026-11-01', status: 'done', decision: 'شطب' }])).toBe('struck');
  expect(caseStatus({ closed: true }, s)).toBe('closed');
  expect(missingDecisions(s, '2026-11-29').map((x) => x.id)).toEqual([3]);
  const dl = openDeadlines([{ deadline: { due: '2026-12-05' } }, { deadline: { due: '2026-12-01', done: true } }], '2026-11-29');
  expect(dl.map((x) => x.left)).toEqual([6]);
});
