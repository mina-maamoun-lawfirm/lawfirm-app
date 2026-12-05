// Attendance, leave, advances and payroll (pure).
const r2 = (v) => Math.round(v * 100) / 100;
const pad = (x) => String(x).padStart(2, '0');
export const DEFAULT_WORKDAYS = [6, 0, 1, 2, 3, 4]; // Saturday … Thursday (JS getDay)
export const DAY_NAMES = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
export const DAY_SHORT = ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'];

export function datesOf(ym) {
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: last }, (_, i) => `${ym}-${pad(i + 1)}`);
}
export const weekday = (d) => new Date(d + 'T12:00:00Z').getUTCDay();
/** Local calendar date (YYYY-MM-DD) of a millisecond timestamp. */
export const localDate = (ms) => { const t = new Date(ms); return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`; };

/** Great-circle distance in metres. */
export function distance(a, b) {
  const R = 6371e3, rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
/** Closest known place within its radius (default 300 m), or null. */
export function knownPlace(places, pos) {
  if (!pos || !Number.isFinite(+pos.lat) || !Number.isFinite(+pos.lng)) return null;
  let best = null;
  for (const p of places || []) {
    if (!Number.isFinite(+p.lat) || !Number.isFinite(+p.lng)) continue;
    const dd = distance({ lat: +p.lat, lng: +p.lng }, { lat: +pos.lat, lng: +pos.lng });
    if (dd <= (+p.r || 300) && (!best || dd < best.dist)) best = { ...p, dist: Math.round(dd) };
  }
  return best;
}
/** Parses "30.08, 31.33", or a Google Maps link containing @lat,lng / q=lat,lng / !3dlat!4dlng. */
export function parseLatLng(s) {
  const t = String(s || '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
  const m = t.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/) || t.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/) || t.match(/[?&](?:q|query|ll)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/) || t.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,،\s]\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (!m) return null;
  const lat = +m[1], lng = +m[2];
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

/**
 * Day-by-day attendance of one person for a month.
 * checks: [{d, at, place, where, lat, lng}] ; fixes: {date: {st, note}} ; leaves: approved [{from, to}]
 * expenseDays: dates on which he recorded an expense (proof he worked, even without a check-in): 'YYYY-MM-DD' or {d, late}
 * holidays: official holiday dates (only matter on his work days)
 * Every day also carries `flags` for the owner to review (only when the expense is the day's only proof, i.e. no check-in):
 *   'off' / 'hol' / 'leave' – an expense recorded on a day off, an official holiday or an approved leave. Such a day is NOT
 *                             counted as worked (`held: true`) until the owner approves it by fixing the day (present);
 *   'late'                  – entered more than LATE_DAYS after its date: still counted, but marked for a second look.
 * A day the owner already fixed by hand counts as reviewed and carries no flags.
 * status: present | court | mission | exp (worked, shown by an expense) | hol (official holiday) | leave | absent | off
 *         | missing (work day with nothing recorded) | future
 */
export function attendanceMonth({ ym, checks = [], fixes = {}, leaves = [], workDays = DEFAULT_WORKDAYS, today, start, expenseDays = [], holidays = [] }) {
  const byDay = {};
  for (const c of checks) if (!byDay[c.d] || c.at < byDay[c.d].at) byDay[c.d] = c;
  const expInfo = new Map(expenseDays.map((e) => (typeof e === 'string' ? { d: e, late: 0 } : e)).map((e) => [e.d, e]));
  const exp = new Set(expInfo.keys()), hol = new Set(holidays);
  const flagsOf = {}, held = {};
  const days = datesOf(ym).map((d) => {
    const fx = fixes[d], ck = byDay[d], work = workDays.includes(weekday(d));
    const onLeave = leaves.some((l) => l.from <= d && d <= (l.to || l.from));
    const flags = [];
    if (exp.has(d) && !ck && !fx?.st) {
      if (!work || (start && d < start)) flags.push('off');
      if (hol.has(d)) flags.push('hol');
      if (work && onLeave) flags.push('leave');
      if (expInfo.get(d).late > LATE_DAYS) flags.push('late');
    }
    flagsOf[d] = flags; held[d] = flags.some((f) => f !== 'late');
    let st;
    if (fx?.st) st = fx.st;
    else if (ck) st = ck.place === 'court' ? 'court' : ck.place === 'mission' ? 'mission' : 'present';
    else if (exp.has(d) && !held[d]) st = 'exp'; // an expense on a day off / holiday / leave waits for the owner's OK
    else if (hol.has(d) && work && !(start && d < start)) st = 'hol'; // an official holiday is not a leave day and not an absence
    else if (onLeave) st = work ? 'leave' : 'off';
    else if (start && d < start) st = 'off';
    else if (!work) st = 'off';
    else if (d >= today) st = d === today ? 'missing' : 'future';
    else st = 'missing';
    return { d, st, check: ck || null, fix: fx || null, work, flags: flagsOf[d], held: held[d], lateBy: expInfo.get(d)?.late || 0 };
  });
  // a day off (Friday…) is paid only if he wasn't absent on both sides of it: the work day before it and the work day after
  // it (inside the month) both absences → that day off is lost too (otherwise someone who never came still got the Fridays)
  const isAbs = (x) => x && (x.st === 'missing' || x.st === 'absent') && !(x.st === 'missing' && x.d >= today);
  days.forEach((x, i) => {
    if (x.st !== 'off' || x.work || (start && x.d < start)) return;
    let b = i - 1; while (b >= 0 && !days[b].work) b--;
    let a = i + 1; while (a < days.length && !days[a].work) a++;
    const before = b >= 0 ? days[b] : null, after = a < days.length ? days[a] : null;
    if (!before && !after) return;
    if ((before ? isAbs(before) : true) && (after ? isAbs(after) : true) && !(after && after.d >= today)) x.lost = true;
  });
  const count = (s) => days.filter((x) => x.st === s).length;
  // first month: he is paid only from his start date (calendar days on a 30-day month), so the days before it are deducted
  const before = start ? days.filter((x) => x.d < start).length : 0;
  const preStart = before ? 30 - Math.min(days.length - before, 30) : 0;
  return { days, preStart, startDay: before && before < days.length ? start : '', present: count('present') + count('court') + count('mission') + count('exp'), exp: count('exp'), holiday: count('hol'), leave: count('leave'), absent: count('absent'), missing: days.filter((x) => x.st === 'missing' && x.d < today).length, restLost: days.filter((x) => x.lost).length, flagged: days.filter((x) => x.flags.length).length, held: days.filter((x) => x.held).length };
}

/** Days a day-rate employee is paid for: days worked + leave days + his share of the official holidays that fell on his work days. */
export const paidDays = (a, share = 1) => r2((+a.present || 0) + (+a.leave || 0) + (+a.holiday || 0) * (+share));
/** Dates (YYYY-MM-DD) of expense requests that still count (not rejected) for one person. */
export function expenseDaysOf(requests = [], h) {
  return [...new Set(requests.filter((r) => r.h === h && r.type === 'exp' && r.status !== 'rejected' && r.d).map((r) => r.d))];
}
/** An expense entered more than this many days after the date he gave it is flagged for the owner. */
export const LATE_DAYS = 2;
const ymdOf = (ts) => { const x = new Date(ts); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const gap = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
/**
 * Same idea as expenseDaysOf, with how late each was entered: [{d, late}], from two sources:
 *  - the lawyer's expense requests (not rejected): `late` = days between the date he gave and the day the request was sent
 *    (the earliest request of that date decides, so one on-time entry is enough);
 *  - expenses recorded under his name in the ledger (`h` = his custody, `o` > 0), which is all there is for months that were
 *    imported from the old sheet. A ledger row that came from one of the requests above is skipped (the request already covers it).
 */
export function expenseInfoOf(requests = [], h, rows = []) {
  const by = new Map(), mine = new Set();
  const put = (d, late) => by.set(d, Math.min(by.has(d) ? by.get(d) : late, late));
  for (const r of requests || []) {
    if (r.h !== h || r.type !== 'exp' || r.status === 'rejected' || !r.d) continue;
    if (r.id) mine.add(r.id);
    put(r.d, r.ts ? Math.max(0, gap(r.d, ymdOf(r.ts))) : 0);
  }
  for (const r of rows || []) if (r.h === h && +r.o > 0 && r.d && !(r.req && mine.has(r.req))) put(r.d, 0);
  return [...by].map(([d, late]) => ({ d, late }));
}

/** Leave days taken in a year (approved leave on work days + days fixed as leave). */
export function leaveTaken({ year, leaves = [], fixes = {}, workDays = DEFAULT_WORKDAYS, holidays = [] }) {
  const set = new Set(), hol = new Set(holidays);
  for (const l of leaves) {
    let d = l.from; const to = l.to || l.from;
    for (let i = 0; i < 400 && d <= to; i++) {
      if (d.startsWith(String(year)) && workDays.includes(weekday(d)) && !hol.has(d)) set.add(d);
      const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + 1); d = t.toISOString().slice(0, 10);
    }
  }
  for (const d in fixes) if (d.startsWith(String(year)) && fixes[d]?.st === 'leave') set.add(d);
  for (const d in fixes) if (fixes[d]?.st && fixes[d].st !== 'leave') set.delete(d);
  return set.size;
}
export function workDaysBetween(from, to, workDays = DEFAULT_WORKDAYS, holidays = []) {
  let n = 0, d = from; const hol = new Set(holidays);
  for (let i = 0; i < 400 && d <= to; i++) { if (workDays.includes(weekday(d)) && !hol.has(d)) n++; const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + 1); d = t.toISOString().slice(0, 10); }
  return n;
}

/** Instalment of an advance for month ym, given what earlier paid payrolls already deducted. */
export function advanceDue(adv, ym, deductedBefore = 0) {
  const left = r2((+adv.amt || 0) - deductedBefore);
  if (left <= 0 || !adv.start || ym < adv.start) return 0;
  const each = r2((+adv.amt || 0) / Math.max(1, +adv.months || 1));
  return r2(Math.min(left, each));
}

/**
 * One payroll line. Monthly pay: absent days cost salary/30 each.
 * Day-rate pay (perDay): `salary` is the rate of one day and he is paid for `days` days, nothing is deducted for absence.
 * `salary` in the result is what the base pay came to.
 */
export function payLine({ salary = 0, allowance = 0, absent = 0, bonus = [], deduct = [], advance = 0, perDay = false, days = 0, preStart = 0 }) {
  const b = r2(bonus.reduce((a, x) => a + (+x.amt || 0), 0)), dd = r2(deduct.reduce((a, x) => a + (+x.amt || 0), 0));
  const rate = perDay ? r2(+salary || 0) : r2((+salary || 0) / 30);
  const base = perDay ? r2(rate * (+days || 0)) : (+salary || 0);
  // an absence costs salary ÷ 30 and allowance ÷ 30; never more than the month itself
  const absentAmt = perDay ? 0 : r2(Math.min((+salary || 0) + (+allowance || 0), (rate + (+allowance || 0) / 30) * (+absent || 0)));
  const gross = r2(base + (+allowance || 0) + b);
  // days of the month before he started (monthly pay only): salary and allowance both, at ÷ 30 a day
  const pre = perDay ? 0 : Math.min(30, Math.max(0, +preStart || 0));
  const preAmt = pre ? r2(rate * pre + (+allowance || 0) / 30 * pre) : 0;
  const cut = Math.min(r2(absentAmt + preAmt), r2((+salary || 0) + (+allowance || 0))); // absence + before-start can't pass the month
  const net = r2(gross - cut - dd - (+advance || 0));
  return { preStart: pre, preAmt, salary: base, allowance: +allowance || 0, bonusTotal: b, deductTotal: dd, dayRate: rate, absent: perDay ? 0 : (+absent || 0), absentAmt, advance: +advance || 0, gross, net, perDay: !!perDay, days: perDay ? (+days || 0) : 0 };
}

/**
 * Past work days on which nobody in the office recorded anything (no check-in, expense, leave, fix or holiday): probably an
 * official holiday nobody added yet. results: attendanceMonth() of every active member of the same month; skip: dates the owner
 * already said are normal days. Needs at least two people expected to work that day, so one forgetful person is never "the office".
 */
export function quietDays(results = [], today, skip = []) {
  if (results.length < 2) return [];
  const no = new Set(skip), out = [];
  results[0].days.forEach((x, i) => {
    if (x.d >= today || no.has(x.d)) return;
    const mine = results.map((r) => r.days[i]).filter((y) => y.work);
    if (mine.length >= 2 && mine.every((y) => y.st === 'missing')) out.push(x.d);
  });
  return out;
}

/**
 * Leave days of month ym that go past his yearly balance (they are not paid: an absence on a monthly salary, an unpaid day
 * when paid by the day). Earlier months of the same year use up the balance first.
 * leaves: his approved leaves; fixesByMonth: {ym: {date: {st}}} of the same year; leaveInMonth: leave days in ym (attendanceMonth().leave).
 */
export function leaveOver({ ym, leaveDays = 21, leaves = [], fixesByMonth = {}, workDays = DEFAULT_WORKDAYS, holidays = [], leaveInMonth = 0 }) {
  if (!leaveInMonth) return 0;
  const year = ym.slice(0, 4), first = `${ym}-01`;
  const prev = new Date(first + 'T12:00:00Z'); prev.setUTCDate(0); const prevEnd = prev.toISOString().slice(0, 10);
  const before = leaves.filter((l) => l.from < first).map((l) => ({ ...l, to: (l.to || l.from) > prevEnd ? prevEnd : (l.to || l.from) }));
  const fx = {}; for (const m in fixesByMonth) if (m.startsWith(year) && m < ym) Object.assign(fx, fixesByMonth[m]);
  const taken = year === prevEnd.slice(0, 4) ? leaveTaken({ year, leaves: before, fixes: fx, workDays, holidays }) : 0;
  const left = Math.max(0, (+leaveDays || 0) - taken);
  return Math.max(0, leaveInMonth - left);
}
