// Partner offices (المكاتب المتعاونة): an office that works with us and answers for some clients ("its clients").
// What its clients cost is counted on the office, by the settlement options the owner ticks. Pure: no UI, no database.
const n = (v) => +v || 0;
const r2 = (v) => Math.round(v * 100) / 100;

/** The settlement options, in the order they are shown. kind: 'flag' (a tick) · 'amt' (an amount) · 'pct' (a percent). */
export const PARTNER_OPTS = [
  { k: 'exp', kind: 'flag', label: 'بيتحمل مصاريف موكليه', hint: 'كل مصروف المحامين بيحملوه على موكل تبعه بيتحسب على المكتب' },
  { k: 'fixed', kind: 'amt', label: 'أتعاب ثابتة لكل قضية أو عمل', hint: 'مبلغ بيتضاف على كل قضية أو عمل إداري جديد لموكل تبعه' },
  { k: 'session', kind: 'amt', label: 'أتعاب حضور جلسة', hint: 'مبلغ على كل جلسة أو متابعة اتسجّل فيها قرار لقضايا موكليه' },
  { k: 'ourPct', kind: 'pct', label: 'نسبة لينا من الأتعاب اللي هو بيحصّلها', hint: 'بتتحسب من «أتعاب حصّلها» اللي بتسجّلها في الحركات اليدوية' },
  { k: 'theirPct', kind: 'pct', label: 'نسبة ليه من الأتعاب اللي موكلينه بيدفعوها لينا', hint: 'بتتحسب من دفعات الأتعاب المسجّلة لموكليه في «الأتعاب»، وبتتخصم من اللي عليه' },
];

/** Kinds of the hand-written lines on an office's account. sign: +1 on him, −1 in his favour, 0 a base for a percent. */
export const PARTNER_ENTRY = {
  pay: { label: 'دفعة منه', sign: -1 },
  charge: { label: 'مبلغ عليه', sign: 1 },
  credit: { label: 'مبلغ ليه', sign: -1 },
  collected: { label: 'أتعاب حصّلها من موكل', sign: 0 },
};

export const emptyPartner = () => ({ opts: { exp: { on: true } }, clients: [], entries: [] });
const on = (o, k) => !!o?.[k]?.on;
const val = (o, k) => n(o?.[k]?.v);

/** The office a client belongs to (its entity id), or ''. */
export function partnerOf(partners, cc) {
  for (const [id, p] of Object.entries(partners || {})) if ((p.clients || []).includes(cc)) return id;
  return '';
}

const dayOf = (ts) => (ts ? new Date(+ts).toISOString().slice(0, 10) : '');

/**
 * The office's account for [from, to]:
 *   lines: what makes the balance, each {k, label, amt (+ on him / − in his favour), count?}
 *   byClient: [{cc, exp, cases}] its clients' expenses in the period
 *   prevDue: the balance before the period; due = prevDue + Σ lines (positive = he owes us)
 * Expenses and deposits written in the ledger on the office's own name count too (its own spending, money it paid).
 */
export function partnerSheet({ id, p, rows = [], cases = [], sessions = [], fees = [], from = '0000-01-01', to = '9999-12-31' }) {
  const o = p?.opts || {};
  const members = new Set(p?.clients || []);
  const inP = (d) => d && d >= from && d <= to, before = (d) => d && d < from;
  const acc = (fn) => { const a = { prev: 0, cur: 0 }; fn((d, amt) => { if (before(d)) a.prev += amt; else if (inP(d)) a.cur += amt; }); return a; };
  const byClient = {};
  const exp = acc((add) => {
    if (!on(o, 'exp')) return;
    for (const r of rows) if (members.has(r.cc) && n(r.o)) { add(r.d, n(r.o)); if (inP(r.d)) (byClient[r.cc] ||= { cc: r.cc, exp: 0, cases: 0 }).exp += n(r.o); }
  });
  // what was written on the office itself: its own expenses (on him) and what it paid (in his favour)
  const own = acc((add) => { for (const r of rows) if (r.cc === id) add(r.d, n(r.o) - n(r.i)); });
  const memberCases = cases.filter((c) => members.has(c.cc) && !c.pending);
  for (const c of memberCases) (byClient[c.cc] ||= { cc: c.cc, exp: 0, cases: 0 }).cases++;
  const caseIds = new Set(memberCases.map((c) => c.id));
  const fixed = acc((add) => { if (on(o, 'fixed')) for (const c of memberCases) add(dayOf(c.approvedAt || c.ts), val(o, 'fixed')); });
  const nFixed = on(o, 'fixed') ? memberCases.filter((c) => inP(dayOf(c.approvedAt || c.ts))).length : 0;
  const done = sessions.filter((s) => caseIds.has(s.caseId) && s.status === 'done' && s.decision);
  const sess = acc((add) => { if (on(o, 'session')) for (const s of done) add(s.d, val(o, 'session')); });
  const nSess = on(o, 'session') ? done.filter((s) => inP(s.d)).length : 0;
  // fee payments his clients made to us, his percent is in his favour
  const theirs = acc((add) => { if (on(o, 'theirPct')) for (const f of fees) if (members.has(f.cc)) for (const x of f.pays || []) add(x.d, -n(x.amt) * val(o, 'theirPct') / 100); });
  const entries = p?.entries || [];
  const ours = acc((add) => { if (on(o, 'ourPct')) for (const e of entries) if (e.kind === 'collected') add(e.d, n(e.amt) * val(o, 'ourPct') / 100); });
  const hand = acc((add) => { for (const e of entries) { const s = PARTNER_ENTRY[e.kind]?.sign || 0; if (s) add(e.d, s * n(e.amt)); } });
  const lines = [
    on(o, 'exp') && { k: 'exp', label: 'مصاريف موكليه', amt: exp.cur },
    on(o, 'fixed') && { k: 'fixed', label: 'أتعاب ثابتة للقضايا والأعمال', amt: fixed.cur, count: nFixed },
    on(o, 'session') && { k: 'session', label: 'أتعاب حضور الجلسات والمتابعات', amt: sess.cur, count: nSess },
    on(o, 'ourPct') && { k: 'ourPct', label: `نسبتنا (${val(o, 'ourPct')}٪) من الأتعاب اللي حصّلها`, amt: ours.cur },
    on(o, 'theirPct') && { k: 'theirPct', label: `نسبته (${val(o, 'theirPct')}٪) من أتعاب موكليه`, amt: theirs.cur },
    own.cur && { k: 'own', label: 'حركات على اسم المكتب في الحسابات', amt: own.cur },
    hand.cur && { k: 'hand', label: 'حركات يدوية (دفعات ومبالغ)', amt: hand.cur },
  ].filter(Boolean).map((x) => ({ ...x, amt: r2(x.amt) }));
  const prevDue = r2(exp.prev + own.prev + fixed.prev + sess.prev + theirs.prev + ours.prev + hand.prev);
  const total = r2(lines.reduce((a, x) => a + x.amt, 0));
  return {
    lines, prevDue, total, due: r2(prevDue + total),
    byClient: Object.values(byClient).map((x) => ({ ...x, exp: r2(x.exp) })).sort((a, b) => b.exp - a.exp),
    entries: entries.filter((e) => inP(e.d)).sort((a, b) => (a.d < b.d ? -1 : 1)),
  };
}
