// Import new_app_v28.xlsm (or any later version with the same sheets) into the app's data model.
import { norm, loose, guessDirKind, KIND_SIDE } from './lists.js';
import { TREASURY, r2 } from './calc.js';

const SH = { code: 'التكويد', mov: 'أجمالى الحركات', fees: 'الأتعاب', req: 'طلبات المحامين', sum: 'ملخص وتنبيهات' };
const DEFAULT_COLORS = ['#2563eb', '#7c3aed', '#db2777', '#ea580c', '#0891b2', '#65a30d', '#ca8a04', '#dc2626', '#0d9488', '#4f46e5', '#9333ea', '#c2410c'];
const ANA_ICONS = {
  'سفر واقامة وانتقالات': 'car', 'رسوم': 'landmark', 'تصوير وطباعه': 'printer', 'اكراميات': 'hand-coins', 'دمغات': 'stamp',
  'رسائل بريدية واتصالات': 'mail', 'مصروفات متنوعه': 'shapes', 'مصروفات مرحله': 'rotate-ccw-clock', 'الخزينة العامة': 'vault',
  'اجهزة كمبيوتر ومستلزماته': 'monitor', 'اثاث ومفروشات': 'armchair', 'أجور ومرتبات': 'wallet', 'مكافآت': 'gift',
  'ايجار مقر إدارى': 'building', 'كهرباء ومياه وغاز': 'zap', 'فواتير انترنت': 'wifi', 'مستلزمات مكتبيه': 'paperclip',
  'اشتراكات': 'badge-check', 'صيانه السياره': 'wrench', 'مدفوعات ضريبيه': 'receipt', 'صيانة واصلاحات': 'hammer',
  'فواتير تليفون': 'phone', 'احبار وطباعه': 'droplet', 'بوفية وضيافة ونظافة': 'coffee', 'بنزين': 'fuel', 'مستلزمات كمبيوتر': 'mouse',
};
const KIND_COLORS = { case: '#2563eb', clientDeposit: '#0a7a55', lawyerCustody: '#b45309', ownerDeposit: '#0f766e', carried: '#64748b', cashIn: '#0a7a55', cashOut: '#b45309', expense: '#c2410c' };

const cellv = (ws, ref) => ws?.[ref]?.v;
function colVals(XLSX, ws, col, r1, r2_) {
  const out = [];
  for (let r = r1; r <= r2_; r++) { const v = cellv(ws, col + r); if (v !== undefined && v !== null && norm(v) !== '' && !String(v).startsWith('=')) out.push({ r, v: norm(v) }); }
  return out;
}
const iso = (v) => {
  if (v instanceof Date) { const d = new Date(v.getTime() + 12 * 3600e3); return d.toISOString().slice(0, 10); }
  if (typeof v === 'number') { const d = new Date(Math.round((v - 25569) * 864e5) + 12 * 3600e3); return d.toISOString().slice(0, 10); }
  const s = norm(v); const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[0] : '';
};

/**
 * @returns {{lists, rows, fees, report}} lists = {entities, dirs, anas, holders, officeCc}
 */
export function importWorkbook(XLSX, data) {
  const wb = XLSX.read(data, { type: data instanceof ArrayBuffer ? 'array' : 'buffer', cellDates: true, cellFormula: false });
  const code = wb.Sheets[SH.code], mov = wb.Sheets[SH.mov];
  if (!code || !mov) throw new Error('الملف ده مش شيت الحسابات: مش لاقي صفحة «التكويد» أو «أجمالى الحركات»');
  const report = { warnings: [] };
  const maxR = XLSX.utils.decode_range(code['!ref']).e.r + 1;

  // ---- entities (العقود او الاشخاص + نوع الجهة)
  const entities = [];
  const entBy = new Map();
  const addEnt = (name, type) => {
    const k = loose(name); if (!k) return null;
    if (entBy.has(k)) return entBy.get(k);
    const e = { id: 'e' + (entities.length + 1), name: norm(name), type, phone: '' };
    entities.push(e); entBy.set(k, e.id); return e.id;
  };
  for (const { r, v } of colVals(XLSX, code, 'E', 8, maxR)) {
    const t = norm(cellv(code, 'I' + r));
    addEnt(v, t === 'مكتب' ? 'office' : t === 'شركة' ? 'company' : 'person');
  }
  const office = entities.find((e) => e.type === 'office') || entities[0];
  const officeCc = office.id;

  // ---- analytic groups (التبويب ↔ مركز التكلفة) and items (التحليلى)
  const anas = [], anaBy = new Map();
  const addAna = (name) => {
    const k = loose(name); if (!k) return null;
    if (anaBy.has(k)) return anaBy.get(k);
    const a = { id: 'a' + (anas.length + 1), name: norm(name), groups: [], icon: ANA_ICONS[norm(name)] || 'circle', color: DEFAULT_COLORS[anas.length % DEFAULT_COLORS.length] };
    anas.push(a); anaBy.set(k, a.id); return a.id;
  };
  for (const { v } of colVals(XLSX, code, 'G', 8, maxR)) addAna(v);
  const dirNames = new Set(colVals(XLSX, code, 'F', 8, maxR).map((x) => loose(x.v)));
  for (const { r, v } of colVals(XLSX, code, 'C', 8, maxR)) {
    if (dirNames.has(loose(v))) continue;
    const g = norm(cellv(code, 'D' + r)); if (!g) continue;
    const id = addAna(v); const a = anas.find((x) => x.id === id);
    if (!a.groups.includes(g)) a.groups.push(g);
  }

  // ---- directions (التوجيه → مركز التكلفة يفتح → التحليلى يفتح)
  const scopeMap = { 'الكل': 'all', 'الأشخاص': 'persons', 'الاشخاص': 'persons', 'الشركات': 'companies', 'المكتب': 'office' };
  const dirs = [], dirBy = new Map();
  const addDir = (name, scope = 'all', group = '') => {
    const k = loose(name); if (!k) return null;
    if (dirBy.has(k)) return dirBy.get(k);
    const kind = guessDirKind(name);
    const d = { id: 'd' + (dirs.length + 1), name: norm(name), scope, group, kind, side: KIND_SIDE[kind], color: KIND_COLORS[kind], lawyer: kind === 'case' || (kind === 'expense' && !/اصول/.test(name)) };
    dirs.push(d); dirBy.set(k, d.id); return d.id;
  };
  for (const { r, v } of colVals(XLSX, code, 'F', 8, maxR)) addDir(v, scopeMap[norm(cellv(code, 'L' + r))] || 'all', norm(cellv(code, 'M' + r)));

  // ---- custody holders (اسم صاحب العهدة)
  const holders = [{ id: TREASURY, name: 'خزنة المكتب', treasury: true, color: '#00463c' }], holBy = new Map([[loose(office.name), TREASURY]]);
  const addHol = (name) => {
    const k = loose(name); if (!k) return '';
    if (holBy.has(k)) return holBy.get(k);
    const h = { id: 'h' + holders.length, name: norm(name), color: DEFAULT_COLORS[(holders.length * 3) % DEFAULT_COLORS.length] };
    holders.push(h); holBy.set(k, h.id); return h.id;
  };
  for (const { v } of colVals(XLSX, code, 'H', 8, maxR)) addHol(v);

  // ---- movements
  const mr = XLSX.utils.decode_range(mov['!ref']).e.r + 1;
  const rows = [];
  let seq = 0;
  for (let r = 4; r <= mr; r++) {
    const d = iso(cellv(mov, 'C' + r)), dn = norm(cellv(mov, 'D' + r));
    if (!d && !dn) continue;
    const o = +cellv(mov, 'I' + r) || 0, i = +cellv(mov, 'J' + r) || 0;
    const ccName = norm(cellv(mov, 'F' + r)), hName = norm(cellv(mov, 'H' + r));
    if (!o && !i) { report.warnings.push(`الصف ${r} في «أجمالى الحركات» مفيهوش مبلغ (${dn} — ${ccName}) واتساب`); continue; }
    if (!d) { report.warnings.push(`الصف ${r} مفيهوش تاريخ واتساب`); continue; }
    let cc = entBy.get(loose(ccName));
    if (!cc && ccName) { cc = addEnt(ccName, 'person'); report.warnings.push(`«${ccName}» مكانش في قايمة الموكلين واتضاف كشخص`); }
    let dir = dirBy.get(loose(dn));
    if (!dir) { dir = addDir(dn); report.warnings.push(`التوجيه «${dn}» مكانش في التكويد واتضاف`); }
    const ana = addAna(norm(cellv(mov, 'E' + r)) || 'الخزينة العامة');
    const h = hName ? addHol(hName) : '';
    rows.push({ id: 'm' + String(++seq).padStart(5, '0'), d, dir, ana, cc, st: norm(cellv(mov, 'G' + r)), h, ...(o ? { o: r2(o) } : {}), ...(i ? { i: r2(i) } : {}), seq, ts: seq });
  }

  // ---- fees (الأتعاب) + payments
  const fees = [];
  const fs = wb.Sheets[SH.fees];
  if (fs) {
    const fr = XLSX.utils.decode_range(fs['!ref']).e.r + 1;
    const refMap = new Map();
    for (let r = 6; r <= fr; r++) {
      const client = norm(cellv(fs, 'C' + r)); if (!client) continue;
      let cc = entBy.get(loose(client)); if (!cc) cc = addEnt(client, 'person');
      const f = { id: 'f' + (fees.length + 1), d: iso(cellv(fs, 'B' + r)), cc, case: norm(cellv(fs, 'D' + r)), type: norm(cellv(fs, 'E' + r)).includes('تخصم') ? 'deduct' : 'net', amt: +cellv(fs, 'F' + r) || 0, from: iso(cellv(fs, 'G' + r)), to: iso(cellv(fs, 'H' + r)), pays: [], inst: [] };
      if (f.type === 'deduct' && !f.from && !f.to) { const y = (f.d || new Date().toISOString()).slice(0, 4); f.from = `${y}-01-01`; f.to = `${y}-12-31`; }
      fees.push(f);
      refMap.set(norm(cellv(fs, 'N' + r)), f);
    }
    for (let r = 6; r <= fr; r++) {
      const ref = norm(cellv(fs, 'S' + r)), amt = +cellv(fs, 'U' + r) || 0;
      if (!ref || !amt) continue;
      const f = refMap.get(ref);
      if (!f) { report.warnings.push(`دفعة أتعاب بمرجع مش موجود: ${ref}`); continue; }
      f.pays.push({ id: 'p' + r, d: iso(cellv(fs, 'R' + r)), amt, method: norm(cellv(fs, 'V' + r)), ref: norm(cellv(fs, 'W' + r)), note: norm(cellv(fs, 'X' + r)) });
    }
  }

  // ---- alert thresholds
  const sum = wb.Sheets[SH.sum];
  const alerts = { low: +cellv(sum, 'B10') || 500, staleDays: +cellv(sum, 'B11') || 5, feeDays: 3 };

  report.counts = { rows: rows.length, entities: entities.length, dirs: dirs.length, anas: anas.length, holders: holders.length - 1, fees: fees.length };
  return { lists: { entities, dirs, anas, holders, officeCc }, rows, fees, alerts, report };
}
