import * as XLSX from 'xlsx';
import { backupApi } from '../platform.js';
import { makeIndex, ENT_TYPES, DIR_KINDS, SCOPES } from '../../core/lists.js';
import { allBalances } from '../../core/calc.js';
import { ledgerAoA } from './common.jsx';
import { today } from '../format.js';

/** Full workbook: movements in the old sheet's layout + lists + fees + balances. */
export function fullWorkbook({ rows, lists, fees = [], phones = {} }) {
  const idx = makeIndex(lists);
  const wb = XLSX.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
  const add = (name, aoa, w) => { const ws = XLSX.utils.aoa_to_sheet(aoa.map((r) => r.map((v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(v + 'T12:00:00') : v))), { cellDates: true, dateNF: 'dd/mm/yyyy' }); if (w) ws['!cols'] = w.map((x) => ({ wch: x })); XLSX.utils.book_append_sheet(wb, ws, name); };
  const sorted = [...rows].sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : (a.ts || 0) - (b.ts || 0)));
  add('أجمالى الحركات', ledgerAoA(sorted, idx), [6, 5, 11, 18, 20, 30, 40, 28, 12, 12]);
  const b = allBalances(rows, lists.officeCc);
  add('الأرصدة', [['رصيد الخزنة', b.treasury], [], ['صاحب العهدة', 'الرصيد'], ...lists.holders.filter((h) => !h.treasury).map((h) => [h.name, b.holders[h.id] || 0]), [], ['الموكل / الشركة', 'النوع', 'التليفون', 'المصروفات', 'السداد', 'الرصيد'], ...lists.entities.map((e) => [e.name, ENT_TYPES[e.type], phones[e.id] || '', b.ccOut[e.id] || 0, b.ccIn[e.id] || 0, b.ccs[e.id] || 0])], [40, 10, 14, 14, 14, 14]);
  add('التكويد', [['التوجيه', 'نوعه', 'مركز التكلفة يفتح', 'التحليلى يفتح', 'اللون'], ...lists.dirs.map((d) => [d.name, DIR_KINDS[d.kind], SCOPES[d.scope], d.group, d.color]), [], ['البند', 'المجموعات', 'الأيقونة', 'اللون'], ...lists.anas.map((a) => [a.name, (a.groups || []).join('، '), a.icon, a.color]), [], ['الجهة', 'النوع'], ...lists.entities.map((e) => [e.name, ENT_TYPES[e.type]]), [], ['صاحب العهدة', 'اللون'], ...lists.holders.map((h) => [h.name, h.color])], [30, 30, 16, 26, 10]);
  add('الأتعاب', [['تاريخ الاتفاق', 'الموكل', 'القضية', 'النوع', 'المبلغ', 'من', 'حتى', 'الأقساط', 'الدفعات'], ...fees.map((f) => [f.d, idx.ent[f.cc]?.name, f.case, f.type === 'sub' ? `اشتراك ${f.mode === 'post' ? 'مؤخر' : 'مقدم'} كل ${f.every || 1} شهر — ${f.monthly} شهريًا` : f.type === 'deduct' ? 'تخصم منها المصروفات' : 'صافية', f.amt, f.from || '', f.to || '', (f.inst || []).map((x) => `${x.d}: ${x.amt}`).join(' | '), (f.pays || []).map((p) => `${p.d}: ${p.amt} ${p.method || ''}`).join(' | ')])], [11, 30, 26, 18, 12, 11, 11, 40, 40]);
  return XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
}

/** Full JSON backup (everything, personal books too for the owner) — the file "استرجاع" reads. */
export async function fullJson(db, isOwner) {
  const bk = await db.backupAll({ withPersonal: !!isOwner });
  return new TextEncoder().encode(JSON.stringify(bk));
}

export async function runDailyBackup(data, force = false) {
  if (!backupApi) return null;
  const last = await backupApi.lastRun();
  if (!force && last === today()) return null;
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ').replace(':', '-');
  if (data.db) { try { await backupApi.write(`نسخة كاملة ${stamp}.json`, (await fullJson(data.db, data.isOwner)).buffer); } catch (e) { console.warn('json backup', e); } }
  return backupApi.write(`نسخة حسابات المكتب ${today()}.xlsx`, fullWorkbook(data));
}
