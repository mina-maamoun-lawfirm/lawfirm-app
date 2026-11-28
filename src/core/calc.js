import { subPeriods } from './recurring.js';
// Pure accounting logic — mirrors the formulas of new_app_v28.xlsm.
// Row shape: {id, d:'YYYY-MM-DD', dir, ana, cc, st, h, o (تسوية العهدة / منصرف), i (العهدة المسلمة / وارد), by, req, ts}
// dir/ana/cc are ids from lists; h is a holder id, where TREASURY means the office treasury
// (in the sheet: اسم صاحب العهدة = اسم_المكتب).

export const TREASURY = 'treasury';
export const r2 = (v) => Math.round((+v || 0) * 100) / 100;
const n = (v) => +v || 0;

/** Balance of the office treasury (sheet: رصيد الخزينة). */
export function treasuryBalance(rows, officeCc) {
  let b = 0;
  for (const r of rows) {
    if (r.h === TREASURY) b += n(r.i) - n(r.o);
    else if (r.cc === officeCc && r.h) b -= n(r.i); // custody handed from the treasury to a holder
  }
  return r2(b);
}

/** Balance of one custody holder (sheet: رصيد صاحب العهدة). */
export function holderBalance(rows, holder, officeCc) {
  if (holder === TREASURY) return treasuryBalance(rows, officeCc);
  let b = 0;
  for (const r of rows) if (r.h === holder) b += n(r.i) - n(r.o);
  return r2(b);
}

/** Balance of a cost centre (client / company). For the office itself it equals the treasury. */
export function ccBalance(rows, cc, officeCc) {
  if (cc === officeCc) return treasuryBalance(rows, officeCc);
  let b = 0;
  for (const r of rows) if (r.cc === cc) b += n(r.i) - n(r.o);
  return r2(b);
}

/** All balances in one pass. */
export function allBalances(rows, officeCc) {
  const holders = {}, ccs = {}, ccIn = {}, ccOut = {};
  let treasury = 0;
  for (const r of rows) {
    const i = n(r.i), o = n(r.o);
    if (r.h) holders[r.h] = (holders[r.h] || 0) + i - o;
    if (r.h === TREASURY) treasury += i - o;
    else if (r.cc === officeCc && r.h) treasury -= i;
    if (r.cc) { ccs[r.cc] = (ccs[r.cc] || 0) + i - o; ccIn[r.cc] = (ccIn[r.cc] || 0) + i; ccOut[r.cc] = (ccOut[r.cc] || 0) + o; }
  }
  holders[TREASURY] = treasury;
  ccs[officeCc] = treasury;
  for (const k in holders) holders[k] = r2(holders[k]);
  for (const k in ccs) ccs[k] = r2(ccs[k]);
  return { treasury: r2(treasury), holders, ccs, ccIn, ccOut };
}

/**
 * Treasury check (sheet: فحص الخزينة). Recomputes the treasury from the direction kinds and
 * flags rows whose holder / cost centre contradict their direction.
 * dirKind maps dir id -> one of: clientDeposit | lawyerCustody | ownerDeposit | carried | cashIn | cashOut | expense
 */
export function treasuryCheck(rows, officeCc, dirKind) {
  const t = treasuryBalance(rows, officeCc);
  let alt = 0;
  const bad = [];
  for (const r of rows) {
    const k = dirKind[r.dir], i = n(r.i), o = n(r.o);
    if (k === 'clientDeposit' || k === 'ownerDeposit' || k === 'cashIn') alt += i;
    if (k === 'lawyerCustody' || k === 'cashOut') alt -= i;
    if (k === 'carried') { if (r.h === TREASURY) alt += i; else if (r.cc === officeCc && r.h) alt -= i; }
    if (r.h === TREASURY) alt -= o;
    if (k === 'lawyerCustody' && (r.h === TREASURY || r.cc !== officeCc)) bad.push(r);
    else if (k === 'clientDeposit' && r.h !== TREASURY) bad.push(r);
    else if (k === 'ownerDeposit' && (r.h !== TREASURY || r.cc !== officeCc)) bad.push(r);
  }
  const diff = r2(t - alt);
  return { ok: diff === 0 && !bad.length, diff, bad, treasury: t };
}

/** Running statement for a predicate, oldest first, with running balance (sheet: كشف للمحامين / كشف أشخاص). */
export function statement(rows, pred, { from, to, opening = true } = {}) {
  const sorted = [...rows].sort(cmpRow);
  let bal = 0, open = 0;
  const out = [];
  for (const r of sorted) {
    if (!pred(r)) continue;
    const delta = n(r.i) - n(r.o);
    if (from && r.d < from) { open += delta; continue; }
    if (to && r.d > to) continue;
    bal = (out.length ? bal : open) + delta;
    out.push({ ...r, bal: r2(bal) });
  }
  const tin = out.reduce((a, r) => a + n(r.i), 0), tout = out.reduce((a, r) => a + n(r.o), 0);
  return { rows: out, opening: r2(open), totalIn: r2(tin), totalOut: r2(tout), closing: r2(open + tin - tout) };
}
export const cmpRow = (a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : (n(a.ts) - n(b.ts)) || (a.seq || 0) - (b.seq || 0));

/** Spending per analytic item for a cost centre (sheet: تقرير للشركات والاشخاص / كشف مصروفات المكتب). */
export function spendByAna(rows, pred) {
  const m = {};
  for (const r of rows) if (pred(r) && n(r.o)) m[r.ana] = r2((m[r.ana] || 0) + n(r.o));
  return m;
}

/** Monthly matrix ana x month for a year (sheet: تقرير شهرى مصروفات). */
export function monthlyMatrix(rows, year, pred = () => true) {
  const m = {};
  for (const r of rows) {
    if (!r.d.startsWith(year) || !pred(r) || !n(r.o)) continue;
    const mo = +r.d.slice(5, 7);
    (m[r.ana] ||= Array(13).fill(0));
    m[r.ana][mo] = r2(m[r.ana][mo] + n(r.o));
    m[r.ana][0] = r2(m[r.ana][0] + n(r.o));
  }
  return m;
}

/** Custody alerts per holder (sheet: ملخص وتنبيهات rows 21+). */
export function holderAlerts(rows, holders, { low = 500, staleDays = 5, today }) {
  const t = Date.parse(today);
  return holders.map((h) => {
    let bal = 0, lastO = '', lastI = '';
    for (const r of rows) if (r.h === h) {
      bal += n(r.i) - n(r.o);
      if (n(r.o) > 0 && r.d > lastO) lastO = r.d;
      if (n(r.i) > 0 && r.d > lastI) lastI = r.d;
    }
    bal = r2(bal);
    const last = lastO > lastI ? lastO : lastI;
    const days = bal <= 0 || !last ? 0 : Math.round((t - Date.parse(last)) / 864e5);
    return { h, bal, lastO, lastI, days, low: bal > 0 && bal < low, stale: bal >= low && days >= staleDays };
  });
}

/** Fees (sheet: الأتعاب). fee: {cc, type:'net'|'deduct', amt, from, to, pays:[{amt}], inst:[{d,amt}]} */
export function feeStatus(fee, rows, dirIsCase, allFees = [], today = new Date().toISOString().slice(0, 10)) {
  if (fee.type === 'sub') {
    const per = subPeriods(fee, today);
    const due = r2(per.filter((p) => p.d <= today).reduce((a, p) => a + p.amt, 0));
    const paid = r2((fee.pays || []).reduce((a, p) => a + n(p.amt), 0));
    const rem = r2(due - paid);
    let cum = 0;
    const inst = per.map((x) => { cum += x.amt; return { ...x, covered: paid >= cum - 0.004 }; });
    const status = fee.end && fee.end < today.slice(0, 7) && rem <= 0 ? 'انتهى الاشتراك' : rem > 0 ? 'عليه مستحقات' : rem < 0 ? 'مدفوع مقدم' : 'منتظم';
    return { ded: 0, due, paid, rem, status, inst };
  }
  const from = fee.from || '0000-01-01', to = fee.to || '9999-12-31';
  let ded = 0;
  if (fee.type === 'deduct')
    for (const r of rows) if (r.cc === fee.cc && dirIsCase(r.dir) && r.d >= from && r.d <= to) ded += n(r.o);
  ded = r2(ded);
  const due = r2(n(fee.amt) - ded);
  const paid = r2((fee.pays || []).reduce((a, p) => a + n(p.amt), 0));
  const rem = r2(due - paid);
  const overlap = fee.type === 'deduct' && allFees.some((f) => f !== fee && f.id !== fee.id && f.cc === fee.cc && f.type === 'deduct'
    && (f.from || '0000-01-01') <= to && (f.to || '9999-12-31') >= from);
  let status = overlap ? 'تداخل فترات الخصم - راجع' : due < 0 ? 'المصروفات اكبر من الأتعاب' : rem === 0 ? 'مسدد بالكامل' : rem < 0 ? 'زيادة في التحصيل' : paid > 0 ? 'مسدد جزئيًا' : 'متبقي';
  // installments: which are due / overdue given what was paid
  let cum = 0;
  const inst = (fee.inst || []).map((x) => { cum += n(x.amt); return { ...x, covered: paid >= cum - 0.004 }; });
  return { ded, due, paid, rem, status, inst };
}
export function feeAlerts(fees, rows, dirIsCase, { today, days = 3 }) {
  const t = Date.parse(today), out = [];
  for (const f of fees) {
    const s = feeStatus(f, rows, dirIsCase, fees, today);
    for (const x of s.inst) {
      if (x.covered || !x.d) continue;
      const left = Math.round((Date.parse(x.d) - t) / 864e5);
      if (left <= days) out.push({ fee: f, inst: x, left, overdue: left < 0 });
    }
  }
  return out.sort((a, b) => a.left - b.left);
}

/** Year-close rows (sheet: ترحيل). Returns carry-forward rows dated YYYY+1-01-01. */
export function carryForward(rows, year, officeCc, carriedDir, treasuryAna) {
  const upto = rows.filter((r) => r.d <= `${year}-12-31`);
  const b = allBalances(upto, officeCc);
  const d = `${+year + 1}-01-01`, st = `رصيد مرحّل من عام ${year}`;
  const out = [];
  const row = (cc, h, val) => val && out.push({ d, dir: carriedDir, ana: treasuryAna, cc, st, h, ...(val > 0 ? { i: r2(val) } : { o: r2(-val) }) });
  // Holder rows sit on the office cost centre (as in the ترحيل sheet). A positive holder balance
  // carried as i on the office cc also lowers the treasury, so the treasury row is grossed up by it.
  let gross = b.treasury;
  for (const h in b.holders) if (h !== TREASURY && b.holders[h] > 0) gross += b.holders[h];
  row(officeCc, TREASURY, r2(gross));
  for (const h in b.holders) if (h !== TREASURY) row(officeCc, h, b.holders[h]);
  for (const cc in b.ccs) if (cc !== officeCc) row(cc, '', b.ccs[cc]);
  return out;
}
