// Tasks (المهام): the office gives a lawyer a task, or the lawyer keeps one for himself.
// A task can point at a case or an administrative work, have a due date, be marked urgent, and repeat every week or month.
// A repeating task is never closed: when it is done it moves to its next date, and the dates it was done on are kept in `log`.
import { addDays, daysBetween } from './cases.js';
import { addMonths, dayIn } from './recurring.js';

export const REPEATS = { weekly: 'كل أسبوع', monthly: 'كل شهر' };

/** The date after `d` for a repeat; monthly keeps the day of the month (clamped: 31 → 30 / 28). */
export function stepDate(d, repeat) {
  if (repeat === 'weekly') return addDays(d, 7);
  if (repeat === 'monthly') return dayIn(addMonths(d.slice(0, 7), 1), +d.slice(8, 10));
  return d;
}

/** The next due date of a repeating task done on `today`: one step on from its date, and still ahead of today (a long-forgotten one doesn't come back overdue). */
export function nextDue(task, today) {
  if (!REPEATS[task.repeat]) return '';
  let d = task.due || today;
  for (let i = 0; i < 400; i++) { d = stepDate(d, task.repeat); if (d > today) return d; }
  return d;
}

/** The fields to write when a task is marked done: a plain task is closed, a repeating one moves on. */
export function completion(task, { today, now = Date.now(), note = '' } = {}) {
  if (REPEATS[task.repeat]) return { status: 'open', doneAt: 0, doneNote: '', due: nextDue(task, today), log: [...(task.log || []), { due: task.due || today, at: now, ...(note ? { note } : {}) }] };
  return { status: 'done', doneAt: now, doneNote: note };
}

/** «late» (due date passed) · «today» · «soon» (within 2 days) · '' */
export function taskLevel(task, today) {
  if (!task || task.status === 'done' || !task.due) return '';
  const n = daysBetween(today, task.due);
  return n < 0 ? 'late' : n === 0 ? 'today' : n <= 2 ? 'soon' : '';
}
const RANK = { late: 0, today: 1, soon: 2, '': 3 };

/** Open tasks first: overdue, then today, then urgent ones, then by date; tasks with no date last. Done ones after, newest first. */
export function sortTasks(list, today) {
  const open = list.filter((x) => x.status !== 'done');
  const done = list.filter((x) => x.status === 'done');
  open.sort((a, b) => RANK[taskLevel(a, today)] - RANK[taskLevel(b, today)] || (b.urgent ? 1 : 0) - (a.urgent ? 1 : 0) || (a.due || '9') .localeCompare(b.due || '9') || (a.ts || 0) - (b.ts || 0));
  done.sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  return [...open, ...done];
}

/** What the lawyer's home shows about tasks: the ones that need him today (overdue, due today, urgent), and the total open. */
export function taskWatch(tasks, today) {
  const open = tasks.filter((x) => x.status !== 'done');
  const need = sortTasks(open, today).filter((x) => x.urgent || ['late', 'today'].includes(taskLevel(x, today)));
  return { open: open.length, late: open.filter((x) => taskLevel(x, today) === 'late').length, today: open.filter((x) => taskLevel(x, today) === 'today').length, need };
}

/** A new task a lawyer keeps for himself (the rules allow him to create only these). */
export const selfTask = ({ me, uid, title, note = '', due = '', caseId = '', urgent = false, repeat = '', now = Date.now() }) => ({
  h: me.h, name: me.name, self: true, title: String(title || '').trim(), note: String(note || '').trim(), due, ...(caseId ? { caseId } : {}), ...(urgent ? { urgent: true } : {}), ...(REPEATS[repeat] ? { repeat } : {}),
  by: uid, ts: now, status: 'open', doneAt: 0, doneNote: '',
});
