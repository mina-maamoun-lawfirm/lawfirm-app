import { test, expect } from 'vitest';
import { attendanceMonth, leaveTaken, advanceDue, payLine, knownPlace, parseLatLng, workDaysBetween } from '../src/core/payroll.js';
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
  expect(payLine({ salary: 9000, allowance: 500, absent: 2, bonus: [{ amt: 1000 }], deduct: [{ amt: 200 }], advance: 750 })).toMatchObject({ dayRate: 300, absentAmt: 600, gross: 10500, net: 8950 });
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
