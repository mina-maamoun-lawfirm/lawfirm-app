// A shared family expense book (مصاريف ماما): expenses each tagged with who paid; one item (the pension) is money that
// came in and is taken off; the net is split between the payers by their shares, and the transfers that settle it.
// Pure: no UI, no database.
const r2 = (v) => Math.round((+v || 0) * 100) / 100;

export const MAMA_DEFAULTS = {
  payers: [{ name: 'عادل مأمون', share: 1 / 3 }, { name: 'نادر مأمون', share: 1 / 3 }, { name: 'مينا مأمون', share: 1 / 3 }],
  cats: ['إقامة في الدار', 'مستشفى', 'أدويه', 'علاج طبيعي', 'حفاضات', 'اشاعات وتحاليل'],
  pension: 'معاش ماما',
};

/**
 * The book's figures:
 *   exp (all expenses), pension (taken off), net = exp − pension
 *   people: [{name, share, paid (expenses − pension he received), due (his share of the net paid), diff (+ owed to him / − he owes)}]
 *   transfers: [{from, to, amt}] — each one who owes pays those owed, in proportion
 *   months: [{ym, byCat:{cat:amt}, exp, pension, net}] oldest first
 *   missing: rows without a payer (not in the settlement until completed) and their net
 */
export function mamaSummary(rows = [], cfg = MAMA_DEFAULTS) {
  const pen = cfg.pension || MAMA_DEFAULTS.pension;
  const isPen = (r) => r.c === pen;
  const amt = (r) => +r.a || 0;
  const exp = r2(rows.filter((r) => !isPen(r)).reduce((a, r) => a + amt(r), 0));
  const pension = r2(rows.filter(isPen).reduce((a, r) => a + amt(r), 0));
  const withPayer = rows.filter((r) => r.p);
  const base = r2(withPayer.reduce((a, r) => a + (isPen(r) ? -amt(r) : amt(r)), 0));
  const payers = cfg.payers || [];
  const people = payers.map((x) => {
    const paid = r2(withPayer.filter((r) => r.p === x.name).reduce((a, r) => a + (isPen(r) ? -amt(r) : amt(r)), 0));
    const due = r2(base * (+x.share || 0));
    return { name: x.name, share: +x.share || 0, paid, due, diff: r2(paid - due) };
  });
  const pos = people.filter((x) => x.diff > 0.5), neg = people.filter((x) => x.diff < -0.5);
  const sumPos = pos.reduce((a, x) => a + x.diff, 0);
  const transfers = [];
  for (const d of neg) for (const c of pos) { const v = r2((-d.diff * c.diff) / sumPos); if (v > 0.5) transfers.push({ from: d.name, to: c.name, amt: v }); }
  const byM = {};
  for (const r of rows) {
    if (!r.d) continue;
    const ym = r.d.slice(0, 7);
    const m = (byM[ym] ||= { ym, byCat: {}, exp: 0, pension: 0 });
    if (isPen(r)) m.pension += amt(r); else { m.exp += amt(r); m.byCat[r.c] = (m.byCat[r.c] || 0) + amt(r); }
  }
  const months = Object.values(byM).map((m) => ({ ...m, exp: r2(m.exp), pension: r2(m.pension), net: r2(m.exp - m.pension) })).sort((a, b) => (a.ym < b.ym ? -1 : 1));
  const miss = rows.filter((r) => !r.p && amt(r));
  const net = r2(exp - pension);
  return { exp, pension, net, base, people, transfers, months, avg: months.filter((m) => m.net > 0).length ? r2(net / months.filter((m) => m.net > 0).length) : 0,
    missing: { n: miss.length, net: r2(miss.reduce((a, r) => a + (isPen(r) ? -amt(r) : amt(r)), 0)) }, shareSum: r2(payers.reduce((a, x) => a + (+x.share || 0), 0) * 10000) / 10000 };
}
