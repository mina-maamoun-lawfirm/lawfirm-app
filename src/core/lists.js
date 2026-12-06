// Shared helpers for the coding lists (التكويد).
export const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
export const loose = (s) => norm(s).replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s/g, '');

export const DIR_KINDS = {
  clientDeposit: 'إيداع موكل (عهدة موكل)',
  lawyerCustody: 'عهدة لمحامي من الخزنة',
  ownerDeposit: 'إيداع من المالك',
  carried: 'رصيد مرحّل',
  cashIn: 'إيداع نقدية بالخزنة',
  cashOut: 'صرف نقدية من الخزنة',
  case: 'مصروف على قضية',
  expense: 'مصروف مكتب',
};
export function guessDirKind(name) {
  const n = loose(name);
  if (n.startsWith(loose('قضايا'))) return 'case';
  if (n === loose('عهد أشخاص') || n === loose('عهد شركات')) return 'clientDeposit';
  if (n === loose('عهد محامين')) return 'lawyerCustody';
  if (n === loose('إيداع من المالك')) return 'ownerDeposit';
  if (n === loose('رصيد مرحّل')) return 'carried';
  if (n.includes(loose('ايداع نقدية'))) return 'cashIn';
  if (n.includes(loose('صرف نقدية'))) return 'cashOut';
  return 'expense';
}
// default amount side per kind: 'o' = تسوية/منصرف, 'i' = عهدة مسلمة/وارد
export const KIND_SIDE = { clientDeposit: 'i', lawyerCustody: 'i', ownerDeposit: 'i', cashIn: 'i', carried: 'i', cashOut: 'i', case: 'o', expense: 'o' };
export const SCOPES = { all: 'الكل', persons: 'الأشخاص', companies: 'الشركات', office: 'المكتب' };
export const ENT_TYPES = { office: 'مكتب', person: 'شخص', company: 'شركة' };

export function makeIndex(lists) {
  const by = (arr) => Object.fromEntries((arr || []).map((x) => [x.id, x]));
  const ent = by(lists.entities);
  // a merged client (mergedInto) reads as the one it was merged into, so old records show the kept name
  for (const e of lists.entities || []) if (e.mergedInto) { let t = ent[e.mergedInto], n = 0; while (t?.mergedInto && n++ < 20) t = ent[t.mergedInto]; if (t) ent[e.id] = t; }
  return { ent, dir: by(lists.dirs), ana: by(lists.anas), hol: by(lists.holders) };
}

/** Cost centres allowed for a direction (التوجيه → مركز التكلفة يفتح). */
/** Clients added by the sheet imports and not reviewed yet (e.review) stay out of expense pickers. keep: an id already chosen. */
export function ccOptions(lists, dir, keep) {
  const s = dir?.scope || 'all';
  return (lists.entities || []).filter((e) => (e.id === keep || (!e.off && !e.review)) && (s === 'all' || (s === 'office' && e.type === 'office') || (s === 'persons' && e.type === 'person') || (s === 'companies' && e.type === 'company')));
}
/** Analytic items allowed for a direction (التوجيه → التحليلى يفتح). */
export function anaOptions(lists, dir) {
  const g = dir?.group;
  return (lists.anas || []).filter((a) => !a.off && (!g || (a.groups || []).includes(g)));
}

/** Simplified routing for lawyers: on account of a client or the office, which item → which direction. */
export function lawyerDirFor(lists, cc, anaId) {
  const ent = (lists.entities || []).find((e) => e.id === cc);
  if (!ent) return null;
  const dirs = (lists.dirs || []).filter((d) => !d.off);
  if (ent.type === 'office') {
    const ana = (lists.anas || []).find((a) => a.id === anaId);
    return dirs.find((d) => d.kind === 'expense' && d.lawyer !== false && ana && (ana.groups || []).includes(d.group))?.id || null;
  }
  const want = ent.type === 'company' ? 'companies' : 'persons';
  return dirs.find((d) => d.kind === 'case' && d.scope === want)?.id || dirs.find((d) => d.kind === 'case')?.id || null;
}
export function lawyerAnaOptions(lists, cc) {
  const ent = (lists.entities || []).find((e) => e.id === cc);
  if (!ent) return [];
  const dirs = (lists.dirs || []).filter((d) => !d.off && (ent.type === 'office' ? d.kind === 'expense' && d.lawyer !== false : d.kind === 'case'));
  const groups = new Set(dirs.map((d) => d.group));
  return (lists.anas || []).filter((a) => !a.off && (a.groups || []).some((g) => groups.has(g)));
}

/**
 * Minimum transport charge (قاعدة الانتقالات): a transport expense on a client below `min` gets a
 * companion row on the same client, borne by `holder`, topping it up to `min`.
 * travel = {min, ana, holder}; returns the companion row (without id) or null.
 */
export function travelTopUp(row, lists, travel) {
  const min = +travel?.min || 0;
  if (!min || !travel.ana || !travel.holder || row.ana !== travel.ana || row.h === travel.holder) return null;
  const amt = +row.o || 0;
  if (!(amt > 0) || amt >= min || +row.i) return null;
  const ent = (lists.entities || []).find((e) => e.id === row.cc);
  const dir = (lists.dirs || []).find((d) => d.id === row.dir);
  if (!ent || ent.type === 'office' || dir?.kind !== 'case') return null;
  return { d: row.d, dir: row.dir, ana: row.ana, cc: row.cc, h: travel.holder, o: Math.round((min - amt) * 100) / 100,
    st: `استكمال انتقال للحد الأدنى ${min}${row.st ? ' — ' + row.st : ''}`, of: row.id };
}
export function defaultTravel(lists) {
  const ana = (lists.anas || []).find((a) => /انتقال/.test(a.name))?.id || '';
  const holder = (lists.holders || []).find((h) => /مينا مأمون/.test(h.name))?.id || '';
  return { min: 0, ana, holder };
}
