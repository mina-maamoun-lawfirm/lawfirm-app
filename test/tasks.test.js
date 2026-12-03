import { describe, it, expect } from 'vitest';
import { stepDate, nextDue, completion, taskLevel, sortTasks, taskWatch, selfTask } from '../src/core/tasks.js';

const T = '2026-12-03';
const task = (o) => ({ id: 'x', status: 'open', title: 't', ...o });

describe('repeating tasks', () => {
  it('steps a week or a month, keeping the day of the month (clamped)', () => {
    expect(stepDate('2026-12-03', 'weekly')).toBe('2026-12-10');
    expect(stepDate('2026-12-31', 'weekly')).toBe('2027-01-07');
    expect(stepDate('2026-11-30', 'monthly')).toBe('2026-12-30');
    expect(stepDate('2026-01-31', 'monthly')).toBe('2026-02-28');
    expect(stepDate('2026-12-15', 'monthly')).toBe('2027-01-15');
  });

  it('the next date is one step on, but never in the past', () => {
    expect(nextDue(task({ due: '2026-12-03', repeat: 'weekly' }), T)).toBe('2026-12-10');
    expect(nextDue(task({ due: '2026-11-01', repeat: 'weekly' }), T)).toBe('2026-12-06');
    expect(nextDue(task({ due: '2026-09-15', repeat: 'monthly' }), T)).toBe('2026-12-15');
    expect(nextDue(task({ repeat: 'weekly' }), T)).toBe('2026-12-10');
    expect(nextDue(task({ due: T }), T)).toBe('');
  });

  it('done moves a repeating task on and logs it; a plain task is closed', () => {
    const r = completion(task({ due: '2026-12-03', repeat: 'weekly', log: [{ due: '2026-11-26', at: 1 }] }), { today: T, now: 99, note: 'تمام' });
    expect(r).toMatchObject({ status: 'open', due: '2026-12-10', doneAt: 0, doneNote: '' });
    expect(r.log).toEqual([{ due: '2026-11-26', at: 1 }, { due: '2026-12-03', at: 99, note: 'تمام' }]);
    expect(completion(task({ due: T }), { today: T, now: 5, note: 'x' })).toEqual({ status: 'done', doneAt: 5, doneNote: 'x' });
  });
});

describe('levels and order', () => {
  it('late, today, soon, calm', () => {
    expect(taskLevel(task({ due: '2026-12-01' }), T)).toBe('late');
    expect(taskLevel(task({ due: T }), T)).toBe('today');
    expect(taskLevel(task({ due: '2026-12-05' }), T)).toBe('soon');
    expect(taskLevel(task({ due: '2026-12-20' }), T)).toBe('');
    expect(taskLevel(task({}), T)).toBe('');
    expect(taskLevel(task({ due: '2026-12-01', status: 'done' }), T)).toBe('');
  });

  it('orders overdue, today, urgent, then by date, undated last, done at the end', () => {
    const list = [
      task({ id: 'far', due: '2026-12-30' }), task({ id: 'none' }), task({ id: 'urg', due: '2026-12-25', urgent: true }),
      task({ id: 'late', due: '2026-11-30' }), task({ id: 'today', due: T }), task({ id: 'done', status: 'done', doneAt: 5, due: '2026-11-01' }),
    ];
    expect(sortTasks(list, T).map((x) => x.id)).toEqual(['late', 'today', 'urg', 'far', 'none', 'done']);
  });

  it('what the home shows: overdue, due today and urgent ones', () => {
    const w = taskWatch([task({ id: 'a', due: '2026-12-01' }), task({ id: 'b', due: T }), task({ id: 'c', urgent: true, due: '2026-12-30' }), task({ id: 'd', due: '2026-12-30' }), task({ id: 'e', status: 'done', due: '2026-12-01' })], T);
    expect(w).toMatchObject({ open: 4, late: 1, today: 1 });
    expect(w.need.map((x) => x.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('a task a lawyer keeps for himself', () => {
  it('is his own, open, with only the fields he filled', () => {
    const t = selfTask({ me: { h: 'h2', name: 'أحمد' }, uid: 'u2', title: ' راجع الملف ', due: T, caseId: 'k1', urgent: true, repeat: 'weekly', now: 7 });
    expect(t).toEqual({ h: 'h2', name: 'أحمد', self: true, title: 'راجع الملف', note: '', due: T, caseId: 'k1', urgent: true, repeat: 'weekly', by: 'u2', ts: 7, status: 'open', doneAt: 0, doneNote: '' });
    const p = selfTask({ me: { h: 'h2', name: 'أحمد' }, uid: 'u2', title: 'س', repeat: 'daily', now: 1 });
    expect(p).not.toHaveProperty('repeat'); expect(p).not.toHaveProperty('urgent'); expect(p).not.toHaveProperty('caseId');
  });
});
