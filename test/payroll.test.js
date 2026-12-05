import { test, expect } from 'vitest';
import { attendanceMonth, leaveTaken, advanceDue, payLine, knownPlace, parseLatLng, workDaysBetween, paidDays, expenseDaysOf, expenseInfoOf, quietDays, leaveOver } from '../src/core/payroll.js';
test('attendance month statuses', () => {
  const a = attendanceMonth({ ym: '2026-11', today: '2026-11-10',
    checks: [{ d: '2026-11-01', at: 2, place: 'office' }, { d: '2026-11-02', at: 1, place: 'court' }],
    fixes: { '2026-11-03': { st: 'absent' } }, leaves: [{ from: '2026-11-04', to: '2026-11-05' }] });
  const st = Object.fromEntries(a.days.map((x) => [x.d, x.st]));
  expect(st['2026-11-01']).toBe('present'); expect(st['2026-11-02']).toBe('court'); expect(st['2026-11-03']).toBe('absent');
  expect(st['2026-11-04']).toBe('leave'); expect(st['2026-11-06']).toBe('off'); // Friday
  expect(st['2026-11-08']).toBe('missing'); expect(st['2026-11-10']).toBe('missing'); expect(st['2026-11-11']).toBe('future');
  expect(a).toMatchObject({ present: 2, leave: 2, absent: 1 });
  expect(a.missing).toBe(3); // 7(sat), 8, 9 — today not counted
});
test('leave taken, workdays', () => {
  expect(leaveTaken({ year: 2026, leaves: [{ from: '2026-11-05', to: '2026-11-08' }] })).toBe(3); // Thu, Sat, Sun (Fri off)
  expect(leaveTaken({ year: 2026, leaves: [{ from: '2026-11-05', to: '2026-11-08' }], fixes: { '2026-11-07': { st: 'present' }, '2026-11-10': { st: 'leave' } } })).toBe(3);
  expect(workDaysBetween('2026-11-05', '2026-11-08')).toBe(3);
});
test('advances and pay line', () => {
  const adv = { amt: 3000, months: 4, start: '2026-11' };
  expect(advanceDue(adv, '2026-10')).toBe(0); expect(advanceDue(adv, '2026-11')).toBe(750); expect(advanceDue(adv, '2027-02', 2700)).toBe(300);
  expect(payLine({ salary: 9000, allowance: 500, absent: 2, bonus: [{ amt: 1000 }], deduct: [{ amt: 200 }], advance: 750 })).toMatchObject({ dayRate: 300, absentAmt: 633.33, gross: 10500, net: 8916.67 }); // absence: (9000 + 500) ÷ 30 a day
});
test('work days from expenses, official holidays and a day-rate lawyer (Sun / Tue / Thu)', () => {
  const requests = [
    { h: 'h2', type: 'exp', d: '2026-11-03', status: 'pending' }, { h: 'h2', type: 'exp', d: '2026-11-05', status: 'approved' },
    { h: 'h2', type: 'exp', d: '2026-11-12', status: 'rejected' }, { h: 'h2', type: 'cust', d: '2026-11-19', status: 'approved' }, { h: 'h3', type: 'exp', d: '2026-11-17', status: 'approved' },
  ];
  expect(expenseDaysOf(requests, 'h2').sort()).toEqual(['2026-11-03', '2026-11-05']);
  const a = attendanceMonth({ ym: '2026-11', today: '2026-11-30', workDays: [0, 2, 4],
    checks: [{ d: '2026-11-01', at: 1, place: 'office' }], expenseDays: expenseDaysOf(requests, 'h2'),
    leaves: [{ from: '2026-11-08', to: '2026-11-08' }], holidays: ['2026-11-10', '2026-11-11'] });
  const st = Object.fromEntries(a.days.map((x) => [x.d, x.st]));
  expect(st['2026-11-01']).toBe('present'); expect(st['2026-11-03']).toBe('exp'); expect(st['2026-11-05']).toBe('exp');
  expect(st['2026-11-08']).toBe('leave'); expect(st['2026-11-10']).toBe('hol'); expect(st['2026-11-11']).toBe('off'); // holiday on a day he does not come: nothing to pay
  expect(st['2026-11-12']).toBe('missing'); // the rejected expense proves nothing
  expect(a).toMatchObject({ present: 3, exp: 2, leave: 1, holiday: 1 });
  expect(paidDays(a, 0.5)).toBe(4.5); expect(paidDays(a, 1)).toBe(5);
  expect(payLine({ salary: 400, perDay: true, days: paidDays(a, 0.5), allowance: 100, advance: 200 })).toMatchObject({ salary: 1800, dayRate: 400, absentAmt: 0, absent: 0, gross: 1900, net: 1700, perDay: true, days: 4.5 });
  // a check-in wins over an expense; an expense on a day off waits for the owner (not counted, flagged) until he approves it
  const b = attendanceMonth({ ym: '2026-11', today: '2026-11-30', workDays: [0, 2, 4], checks: [{ d: '2026-11-03', at: 1, place: 'court' }], expenseDays: ['2026-11-03', '2026-11-06'] });
  expect(Object.fromEntries(b.days.map((x) => [x.d, x.st]))).toMatchObject({ '2026-11-03': 'court', '2026-11-06': 'off' });
  expect(b.days.find((x) => x.d === '2026-11-06').flags).toEqual(['off']);
  const c = attendanceMonth({ ym: '2026-11', today: '2026-11-30', workDays: [0, 2, 4], expenseDays: ['2026-11-06'], fixes: { '2026-11-06': { st: 'present' } } });
  expect(c.days.find((x) => x.d === '2026-11-06')).toMatchObject({ st: 'present', flags: [] }); // approved
});
test('official holidays are not charged to the leave balance', () => {
  const leaves = [{ from: '2026-11-09', to: '2026-11-12' }]; // Mon..Thu, Mon+Thu are his... all work days for the default week
  expect(leaveTaken({ year: 2026, leaves })).toBe(4);
  expect(leaveTaken({ year: 2026, leaves, holidays: ['2026-11-10'] })).toBe(3);
  expect(workDaysBetween('2026-11-09', '2026-11-12')).toBe(4); expect(workDaysBetween('2026-11-09', '2026-11-12', undefined, ['2026-11-10'])).toBe(3);
  const a = attendanceMonth({ ym: '2026-11', today: '2026-11-30', leaves, holidays: ['2026-11-10'] });
  expect(a.days.find((x) => x.d === '2026-11-10').st).toBe('hol'); expect(a.leave).toBe(3);
});
test('places', () => {
  const places = [{ name: 'المكتب', lat: 30.0913, lng: 31.3226 }, { name: 'محكمة', lat: 30.1, lng: 31.4, r: 500 }];
  expect(knownPlace(places, { lat: 30.0915, lng: 31.3228 }).name).toBe('المكتب');
  expect(knownPlace(places, { lat: 30.2, lng: 31.3 })).toBeNull();
  expect(parseLatLng('https://www.google.com/maps/place/x/@30.0913,31.3226,17z')).toEqual({ lat: 30.0913, lng: 31.3226 });
  expect(parseLatLng('30.0913, 31.3226')).toEqual({ lat: 30.0913, lng: 31.3226 });
  expect(parseLatLng('https://maps.google.com/?q=30.1,31.2')).toEqual({ lat: 30.1, lng: 31.2 });
  expect(parseLatLng('hello')).toBeNull();
});

test('an expense on a day off, a holiday, a leave day or entered late is flagged for review until the owner decides', () => {
  const day = new Date(2026, 10, 20, 10).getTime(); // 20 Nov 2026 (a Friday): when the requests below were sent
  const requests = [
    { h: 'h2', type: 'exp', status: 'approved', d: '2026-11-06', ts: new Date(2026, 10, 6, 9).getTime() },   // Fri, day off, on time
    { h: 'h2', type: 'exp', status: 'approved', d: '2026-11-10', ts: new Date(2026, 10, 10, 9).getTime() },  // Tue, official holiday
    { h: 'h2', type: 'exp', status: 'approved', d: '2026-11-08', ts: new Date(2026, 10, 8, 9).getTime() },   // Sun, on approved leave
    { h: 'h2', type: 'exp', status: 'pending', d: '2026-11-03', ts: day },                                    // Tue, normal day but entered 17 days later
    { h: 'h2', type: 'exp', status: 'approved', d: '2026-11-05', ts: new Date(2026, 10, 6, 8).getTime() },   // Thu, entered next morning: fine
  ];
  const info = expenseInfoOf(requests, 'h2');
  expect(info.find((x) => x.d === '2026-11-03').late).toBe(17);
  expect(info.find((x) => x.d === '2026-11-05').late).toBe(1);
  const base = { ym: '2026-11', today: '2026-12-02', workDays: [0, 2, 4], expenseDays: info, holidays: ['2026-11-10'], leaves: [{ from: '2026-11-08', to: '2026-11-08' }] };
  const a = attendanceMonth(base);
  const f = (d) => a.days.find((x) => x.d === d).flags;
  expect(f('2026-11-06')).toEqual(['off']);
  expect(f('2026-11-10')).toEqual(['hol']);
  expect(f('2026-11-08')).toEqual(['leave']);
  expect(f('2026-11-03')).toEqual(['late']);
  expect(f('2026-11-05')).toEqual([]);
  expect(a.flagged).toBe(4);
  // day off / official holiday / leave: the expense does NOT make it a worked day until the owner approves; a late entry still counts
  expect(f('2026-11-06')).toEqual(['off']); expect(a.days.find((x) => x.d === '2026-11-06').st).toBe('off');
  expect(a.days.find((x) => x.d === '2026-11-10').st).toBe('hol');
  expect(a.days.find((x) => x.d === '2026-11-08').st).toBe('leave');
  expect(a.days.find((x) => x.d === '2026-11-03').st).toBe('exp');
  expect(a.exp).toBe(2); expect(a.held).toBe(3);
  expect(a.holiday).toBe(1); expect(a.leave).toBe(1);
  // the owner decides: «present» approves the held day (a full day, not the half holiday); «absent» keeps it out; either way the mark goes
  const b = attendanceMonth({ ...base, fixes: { '2026-11-06': { st: 'absent' }, '2026-11-10': { st: 'present' } } });
  expect(b.flagged).toBe(2);
  expect(b.days.find((x) => x.d === '2026-11-06').st).toBe('absent');
  expect(b.days.find((x) => x.d === '2026-11-10').st).toBe('present');
  expect(b.holiday).toBe(0); // approved: paid as a full worked day instead of the shared half
  // a real check-in is proof enough: no flags even on a holiday
  expect(attendanceMonth({ ...base, checks: [{ d: '2026-11-10', at: 1, place: 'office' }] }).days.find((x) => x.d === '2026-11-10').flags).toEqual([]);
  // plain string dates still work (no flags from lateness)
  expect(attendanceMonth({ ...base, expenseDays: ['2026-11-03'] }).days.find((x) => x.d === '2026-11-03').flags).toEqual([]);
});

test('a work day nobody in the office recorded anything on is suggested as a possible official holiday', () => {
  const mk = (workDays, extra = {}) => attendanceMonth({ ym: '2026-11', today: '2026-12-02', workDays, ...extra });
  const checks = (days) => days.map((d) => ({ d, at: 1, place: 'office' }));
  const monthly = [6, 0, 1, 2, 3, 4], tue = [2, 3, 4];
  const all = (d, ...x) => x.filter((y) => y !== d);
  // Nov 10 (Tue): neither the monthly lawyer nor the Tue/Wed/Thu lawyer recorded anything; every other work day somebody did
  const days = Array.from({ length: 30 }, (_, i) => `2026-11-${String(i + 1).padStart(2, '0')}`).filter((d) => d !== '2026-11-10');
  const a = mk(monthly, { checks: checks(days) }), b = mk(tue, { checks: checks(days) });
  expect(quietDays([a, b], '2026-12-02')).toEqual(['2026-11-10']);
  expect(quietDays([a, b], '2026-12-02', ['2026-11-10'])).toEqual([]);          // the owner said it was a normal day
  expect(quietDays([a], '2026-12-02')).toEqual([]);                             // one person alone is not "the office"
  const c = mk(tue, { checks: checks(days), leaves: [{ from: '2026-11-10', to: '2026-11-10' }] });
  expect(quietDays([a, c], '2026-12-02')).toEqual([]);                          // someone on leave: not "nobody recorded"
  expect(quietDays([mk(monthly, { checks: checks(days), holidays: ['2026-11-10'] }), mk(tue, { checks: checks(days), holidays: ['2026-11-10'] })], '2026-12-02')).toEqual([]); // already a holiday
  expect(quietDays([a, b], '2026-11-10')).toEqual([]);                          // today and later are not judged yet
});

test('expenses recorded under his name in the ledger count too (months imported from the sheet have no requests)', () => {
  const rows = [
    { id: 'a', h: 'h2', d: '2026-11-02', o: 50 },                    // sheet era: only a ledger row
    { id: 'b', h: 'h2', d: '2026-11-04', o: 80, req: 'r1' },          // came from request r1 below: the request already covers it
    { id: 'c', h: 'h2', d: '2026-11-09', i: 500 },                    // custody handed to him: not an expense
    { id: 'd', h: 'h3', d: '2026-11-10', o: 20 },                     // somebody else
    { id: 'e', h: 'h2', d: '2026-11-11', o: 0 },
  ];
  const requests = [{ id: 'r1', h: 'h2', type: 'exp', status: 'approved', d: '2026-11-04', ts: new Date(2026, 10, 20, 9).getTime() }];
  const info = Object.fromEntries(expenseInfoOf(requests, 'h2', rows).map((x) => [x.d, x.late]));
  expect(Object.keys(info).sort()).toEqual(['2026-11-02', '2026-11-04']);
  expect(info['2026-11-02']).toBe(0); expect(info['2026-11-04']).toBe(16); // the request's lateness is kept, not hidden by its own ledger row
  expect(expenseInfoOf(null, 'h2', null)).toEqual([]);
});

test('first month: paid only from the start date (30-day month basis)', () => {
  // started Mon 23 Nov, Sat–Thu, came 3 days → 4 work days missing after start, 22 calendar days before start
  const a = attendanceMonth({ ym: '2026-11', today: '2026-12-04', start: '2026-11-23', checks: ['2026-11-23', '2026-11-24', '2026-11-25'].map((d) => ({ d, at: 1, place: 'office' })) });
  expect(a).toMatchObject({ present: 3, missing: 4, restLost: 1, preStart: 22, startDay: '2026-11-23' }); // Fri 27: absent Thu 26 and Sat 28
  const p = payLine({ salary: 6000, allowance: 300, absent: a.absent + a.missing + a.restLost, preStart: a.preStart });
  expect(p).toMatchObject({ absentAmt: 1050, preAmt: 4620, net: 630 }); // = the 3 days he came × (200 + 10)
  // a 31-day month started on the 2nd: 30 days left → nothing deducted; no start date → nothing either
  expect(attendanceMonth({ ym: '2026-12', today: '2026-12-01', start: '2026-12-02' }).preStart).toBe(0);
  expect(attendanceMonth({ ym: '2026-11', today: '2026-12-01' }).preStart).toBe(0);
  // started after this month → the whole month is before the start
  expect(attendanceMonth({ ym: '2026-10', today: '2026-12-01', start: '2026-11-23' }).preStart).toBe(30);
  expect(payLine({ salary: 6000, perDay: true, days: 3, preStart: 22 }).preAmt).toBe(0);
});

test('a day off is lost when he was absent the work day before and after it; never below zero', () => {
  const work = [6, 0, 1, 2, 3, 4];
  const none = attendanceMonth({ ym: '2026-11', today: '2026-12-05', workDays: work });
  expect(none).toMatchObject({ missing: 26, restLost: 4 });
  expect(payLine({ salary: 6000, allowance: 500, absent: none.missing + none.restLost }).net).toBe(0);
  // came every Sunday–Thursday but never on Saturdays: Fridays stay paid (he came the day before each one)
  const thu = attendanceMonth({ ym: '2026-11', today: '2026-12-05', workDays: work, checks: ['2026-11-05', '2026-11-12', '2026-11-19', '2026-11-26'].map((d) => ({ d, at: 1 })) });
  expect(thu.restLost).toBe(0);
  // the month still running: a Friday whose next work day hasn't come yet is not lost
  const dec = attendanceMonth({ ym: '2026-12', today: '2026-12-05', workDays: work });
  expect(dec.days.find((x) => x.d === '2026-12-04').lost).toBeFalsy();
});

test('leave past the yearly balance is not paid', () => {
  const work = [6, 0, 1, 2, 3, 4];
  // 21 days a year: 20 used Jan–Oct, 3 taken in November → 2 over
  const leaves = [{ from: '2026-03-01', to: '2026-03-23' }, { from: '2026-11-01', to: '2026-11-03' }];
  const taken = leaveTaken({ year: 2026, leaves: [leaves[0]], workDays: work });
  expect(taken).toBe(20);
  const a = attendanceMonth({ ym: '2026-11', today: '2026-12-05', workDays: work, leaves: [leaves[1]] });
  expect(a.leave).toBe(3);
  expect(leaveOver({ ym: '2026-11', leaveDays: 21, leaves, workDays: work, leaveInMonth: a.leave })).toBe(2);
  expect(leaveOver({ ym: '2026-11', leaveDays: 30, leaves, workDays: work, leaveInMonth: a.leave })).toBe(0);
  expect(leaveOver({ ym: '2026-03', leaveDays: 21, leaves, workDays: work, leaveInMonth: 20 })).toBe(0);
  // a new year starts a new balance
  expect(leaveOver({ ym: '2027-01', leaveDays: 21, leaves, workDays: work, leaveInMonth: 3 })).toBe(0);
});
