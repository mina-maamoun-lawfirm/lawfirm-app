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
 * status: present | court | mission | leave | absent | off | missing (work day with nothing recorded) | future
 */
export function attendanceMonth({ ym, checks = [], fixes = {}, leaves = [], workDays = DEFAULT_WORKDAYS, today, start }) {
  const byDay = {};
  for (const c of checks) if (!byDay[c.d] || c.at < byDay[c.d].at) byDay[c.d] = c;
  const days = datesOf(ym).map((d) => {
    const fx = fixes[d], ck = byDay[d], work = workDays.includes(weekday(d));
    const onLeave = leaves.some((l) => l.from <= d && d <= (l.to || l.from));
    let st;
    if (fx?.st) st = fx.st;
    else if (ck) st = ck.place === 'court' ? 'court' : ck.place === 'mission' ? 'mission' : 'present';
    else if (onLeave) st = work ? 'leave' : 'off';
    else if (start && d < start) st = 'off';
    else if (!work) st = 'off';
    else if (d >= today) st = d === today ? 'missing' : 'future';
    else st = 'missing';
    return { d, st, check: ck || null, fix: fx || null, work };
  });
  const count = (s) => days.filter((x) => x.st === s).length;
  return { days, present: count('present') + count('court') + count('mission'), leave: count('leave'), absent: count('absent'), missing: days.filter((x) => x.st === 'missing' && x.d < today).length };
}

/** Leave days taken in a year (approved leave on work days + days fixed as leave). */
export function leaveTaken({ year, leaves = [], fixes = {}, workDays = DEFAULT_WORKDAYS }) {
  const set = new Set();
  for (const l of leaves) {
    let d = l.from; const to = l.to || l.from;
    for (let i = 0; i < 400 && d <= to; i++) {
      if (d.startsWith(String(year)) && workDays.includes(weekday(d))) set.add(d);
      const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + 1); d = t.toISOString().slice(0, 10);
    }
  }
  for (const d in fixes) if (d.startsWith(String(year)) && fixes[d]?.st === 'leave') set.add(d);
  for (const d in fixes) if (fixes[d]?.st && fixes[d].st !== 'leave') set.delete(d);
  return set.size;
}
export function workDaysBetween(from, to, workDays = DEFAULT_WORKDAYS) {
  let n = 0, d = from;
  for (let i = 0; i < 400 && d <= to; i++) { if (workDays.includes(weekday(d))) n++; const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + 1); d = t.toISOString().slice(0, 10); }
  return n;
}

/** Instalment of an advance for month ym, given what earlier paid payrolls already deducted. */
export function advanceDue(adv, ym, deductedBefore = 0) {
  const left = r2((+adv.amt || 0) - deductedBefore);
  if (left <= 0 || !adv.start || ym < adv.start) return 0;
  const each = r2((+adv.amt || 0) / Math.max(1, +adv.months || 1));
  return r2(Math.min(left, each));
}

/** One payroll line. absent days cost salary/30 each. */
export function payLine({ salary = 0, allowance = 0, absent = 0, bonus = [], deduct = [], advance = 0 }) {
  const b = r2(bonus.reduce((a, x) => a + (+x.amt || 0), 0)), dd = r2(deduct.reduce((a, x) => a + (+x.amt || 0), 0));
  const dayRate = r2((+salary || 0) / 30);
  const absentAmt = r2(dayRate * (+absent || 0));
  const gross = r2((+salary || 0) + (+allowance || 0) + b);
  const net = r2(gross - absentAmt - dd - (+advance || 0));
  return { salary: +salary || 0, allowance: +allowance || 0, bonusTotal: b, deductTotal: dd, dayRate, absent: +absent || 0, absentAmt, advance: +advance || 0, gross, net };
}
