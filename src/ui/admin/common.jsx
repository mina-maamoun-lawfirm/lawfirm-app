import { feeDetail } from '../../core/clientStmt.js';
import { h } from 'preact';
import * as XLSX from 'xlsx';
import { Tile, Money } from '../kit.jsx';
import { money, money2, fmtDate, fmtDateLong, esc, today } from '../format.js';
import { TREASURY } from '../../core/calc.js';
import { saveFile, htmlToPdf } from '../platform.js';

export const names = (idx) => ({
  dir: (id) => idx.dir[id]?.name || '—',
  ana: (id) => idx.ana[id]?.name || '—',
  cc: (id) => idx.ent[id]?.name || '—',
  hol: (id) => (id === TREASURY ? (idx.hol[TREASURY]?.name || 'خزنة المكتب') : idx.hol[id]?.name || (id ? '—' : '')),
});

export function DirChip({ dir }) {
  if (!dir) return <span class="mute">—</span>;
  return <span class="chip dc" style={{ background: (dir.color || '#64748b') + '1f', '--dc': dir.color || '#64748b' }}><span class="dot" style={{ background: dir.color }} />{dir.name}</span>;
}
export function AnaCell({ ana, sub }) {
  return <span class="cell-main"><Tile icon={ana?.icon} color={ana?.color} size={28} /><span>{ana?.name || '—'}{sub && <small>{sub}</small>}</span></span>;
}
export function HolderName({ hol }) {
  if (!hol) return <span class="mute">—</span>;
  return <span class="cell-main"><span class="dot" style={{ background: hol.color || '#64748b' }} />{hol.name}</span>;
}

/** Statement table with running balance. */
export function StatementTable({ st, idx, showCc = true, showHolder = true, onRow }) {
  return (
    <div class="tbl-wrap" style={{ maxHeight: '60vh' }}>
      <table class="tbl">
        <thead><tr><th>التاريخ</th><th>البند</th>{showCc && <th>مركز التكلفة</th>}<th>البيان</th>{showHolder && <th>صاحب العهدة</th>}<th class="n">منصرف</th><th class="n">وارد</th><th class="n">الرصيد</th></tr></thead>
        <tbody>
          <tr><td colSpan={3 + showCc + showHolder} class="mute">رصيد أول المدة</td><td /><td /><td class="n"><Money v={st.opening} sign /></td></tr>
          {st.rows.map((r) => (
            <tr key={r.id} class={onRow ? 'click' : ''} onClick={() => onRow?.(r)}>
              <td class="num">{fmtDate(r.d)}</td>
              <td><AnaCell ana={idx.ana[r.ana]} sub={idx.dir[r.dir]?.name} /></td>
              {showCc && <td>{idx.ent[r.cc]?.name || '—'}</td>}
              <td>{r.st}</td>
              {showHolder && <td><HolderName hol={idx.hol[r.h]} /></td>}
              <td class="n">{+r.o ? <Money v={r.o} cls="exp" /> : ''}</td>
              <td class="n">{+r.i ? <Money v={r.i} cls="inc" /> : ''}</td>
              <td class="n"><Money v={r.bal} sign /></td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr><td colSpan={2 + showCc + showHolder}>الإجمالي</td><td /><td class="n"><Money v={st.totalOut} /></td><td class="n"><Money v={st.totalIn} /></td><td class="n"><Money v={st.closing} sign /></td></tr></tfoot>
      </table>
    </div>
  );
}

// ---------- Excel helpers
export const xlDates = (aoa) => aoa.map((r) => r.map((v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(v + 'T12:00:00') : v)));
export function sheetFromAoA(aoa, widths) { const ws = XLSX.utils.aoa_to_sheet(xlDates(aoa), { cellDates: true, dateNF: 'dd/mm/yyyy' }); if (widths) ws['!cols'] = widths.map((w) => ({ wch: w })); return ws; }
export async function saveWorkbook(sheets, name) {
  const wb = XLSX.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
  for (const [n, ws] of sheets) XLSX.utils.book_append_sheet(wb, ws, n.slice(0, 31));
  const buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return saveFile(name, buf, { folder: 'تصدير' });
}
export const ledgerAoA = (rows, idx) => {
  const N = names(idx);
  const aoa = [['السنة', 'الشهر', 'اليوم', 'التوجيه', 'التحليلى', 'مركز التكلفة', 'البيان', 'اسم صاحب العهدة', 'تسوية العهدة', 'العهدة المسلمه']];
  for (const r of rows) {
    const h_ = r.h === TREASURY ? (idx.ent[Object.keys(idx.ent).find((k) => idx.ent[k].type === 'office')]?.name || 'الخزنة') : N.hol(r.h);
    aoa.push([+r.d.slice(0, 4), +r.d.slice(5, 7), new Date(r.d + 'T12:00:00'), N.dir(r.dir), N.ana(r.ana), N.cc(r.cc), r.st || '', h_, +r.o || '', +r.i || '']);
  }
  return aoa;
};
export const statementAoA = (st, idx, title) => {
  const N = names(idx);
  const aoa = [[title], [], ['التاريخ', 'التوجيه', 'التحليلى', 'مركز التكلفة', 'البيان', 'صاحب العهدة', 'منصرف', 'وارد', 'الرصيد'], ['', '', '', '', 'رصيد أول المدة', '', '', '', st.opening]];
  for (const r of st.rows) aoa.push([new Date(r.d + 'T12:00:00'), N.dir(r.dir), N.ana(r.ana), N.cc(r.cc), r.st || '', N.hol(r.h), +r.o || '', +r.i || '', r.bal]);
  aoa.push(['', '', '', '', 'الإجمالي', '', st.totalOut, st.totalIn, st.closing]);
  return aoa;
};

// ---------- printable statement (PDF)
export function statementHtml({ office = {}, title, subtitle, period, st, idx, showHolder = false, note }) {
  const N = names(idx);
  const logo = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(office.logo || '') ? `<img src="${office.logo}" style="width:70px;height:70px;object-fit:contain">` : '';
  const color = /^#[0-9a-fA-F]{3,8}$/.test(office.color || '') ? office.color : '#00463c';
  const rows = st.rows.map((r) => `<tr><td>${esc(fmtDate(r.d))}</td><td>${esc(N.ana(r.ana))}</td><td>${esc(r.st || '')}</td>${showHolder ? `<td>${esc(N.hol(r.h))}</td>` : ''}<td class="n">${+r.o ? money2(r.o) : ''}</td><td class="n">${+r.i ? money2(r.i) : ''}</td><td class="n">${money2(r.bal)}</td></tr>`).join('');
  const bal = st.closing;
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
  @page{size:A4;margin:14mm 12mm}
  body{font-family:'IBM Plex Sans Arabic','Segoe UI',Tahoma,sans-serif;color:#111;font-size:12.5px;margin:0}
  .hd{display:flex;align-items:center;gap:14px;border-bottom:3px solid ${color};padding-bottom:10px;margin-bottom:14px}
  .hd h1{font-size:18px;margin:0}.hd div{line-height:1.5}.hd small{color:#555}
  h2{font-size:16px;margin:4px 0 2px}.meta{color:#555;margin-bottom:10px}
  table{width:100%;border-collapse:collapse}th,td{border:1px solid #cfd8d4;padding:5px 7px;text-align:right}
  th{background:#eef3f1}td.n,th.n{text-align:left;direction:ltr;white-space:nowrap}
  tfoot td{font-weight:700;background:#f4f7f6}
  .sum{display:flex;gap:10px;margin:12px 0}.sum div{flex:1;border:1px solid #cfd8d4;border-radius:8px;padding:8px 10px}.sum b{display:block;font-size:16px}
  .foot{margin-top:18px;color:#555;font-size:11px;display:flex;justify-content:space-between}
  </style></head><body>
  <div class="hd">${logo}<div><h1>${esc(office.name || 'مكتب مينا للاستشارات القانونية')}</h1><div>${esc(office.owner || 'الأستاذ مينا مأمون جرجس')} — ${esc(office.title || 'المحامي بالاستئناف العالي ومجلس الدولة')}</div><small>${esc([office.address, office.phone].filter(Boolean).join(' — '))}</small></div></div>
  <h2>${esc(title)}</h2><div class="meta">${esc(subtitle || '')}${period ? ' — ' + esc(period) : ''}</div>
  <div class="sum"><div>رصيد أول المدة<b>${money2(st.opening)}</b></div><div>إجمالي المصروفات<b>${money2(st.totalOut)}</b></div><div>إجمالي المسدد<b>${money2(st.totalIn)}</b></div><div>${bal < 0 ? 'المستحق للمكتب' : 'الرصيد لصالحكم'}<b>${money2(Math.abs(bal))}</b></div></div>
  <table><thead><tr><th>التاريخ</th><th>البند</th><th>البيان</th>${showHolder ? '<th>صاحب العهدة</th>' : ''}<th class="n">مصروفات</th><th class="n">مسدد</th><th class="n">الرصيد</th></tr></thead>
  <tbody><tr><td></td><td></td><td>رصيد أول المدة</td>${showHolder ? '<td></td>' : ''}<td></td><td></td><td class="n">${money2(st.opening)}</td></tr>${rows}</tbody>
  <tfoot><tr><td></td><td></td><td>الإجمالي</td>${showHolder ? '<td></td>' : ''}<td class="n">${money2(st.totalOut)}</td><td class="n">${money2(st.totalIn)}</td><td class="n">${money2(st.closing)}</td></tr></tfoot></table>
  ${note ? `<p>${esc(note)}</p>` : ''}
  <div class="foot"><span>تاريخ الإصدار: ${esc(fmtDateLong(today()))}</span><span>توقيع: ................................</span></div>
  </body></html>`;
}
export const printStatement = (args, fileName, opts) => htmlToPdf(statementHtml(args), fileName, opts);

/** Client statement in the office sheet layout (items table + deposits + due), optional detail page. */
/** The office stamp and signature, loaded once by the office app (never sent to lawyers). */
let SEAL = {};
export const setSeal = (v) => { SEAL = v || {}; };
const IMG_RE = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/;
/** The signature spot of a statement: the stamp and signature images when they're set and switched on, else a line to sign by hand. */
export function signSpot(seal = SEAL) {
  const sign = seal.on && IMG_RE.test(seal.sign || '') ? seal.sign : '', stamp = seal.on && IMG_RE.test(seal.stamp || '') ? seal.stamp : '';
  if (!sign && !stamp) return '<span>توقيع: ................................</span>';
  return `<span style="position:relative;display:inline-block;width:330px;height:115px">${stamp ? `<img src="${stamp}" style="position:absolute;left:0;top:0;height:108px;max-width:140px;object-fit:contain;transform:rotate(-8deg);opacity:.92">` : ''}${sign ? `<img src="${sign}" style="position:absolute;right:0;bottom:6px;height:66px;max-width:215px;object-fit:contain">` : ''}</span>`;
}

export function clientStatementHtml({ office = {}, client, period, sheet, idx, details = false }) {
  const N = names(idx);
  const logo = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(office.logo || '') ? `<img src="${office.logo}" style="width:74px;height:74px;object-fit:contain">` : '';
  const color = /^#[0-9a-fA-F]{3,8}$/.test(office.color || '') ? office.color : '#00463c';
  const s = sheet;
  const due = s.due;
  const items = s.items.map((x, i) => `<tr><td class="c">${i + 1}</td><td>${esc(N.ana(x.ana))}</td><td class="n">${money2(x.amt)}</td></tr>`).join('') || '<tr><td></td><td>لا توجد مصروفات في هذه الفترة</td><td></td></tr>';
  const feeRows = feeDetail(s.detail, N.ana), feeSum = feeRows.reduce((a, r) => a + +r.o, 0);
  const det = feeRows.map((r) => `<tr><td>${esc(fmtDate(r.d))}</td><td>${esc(r.st || '')}</td><td class="n">${money2(r.o)}</td></tr>`).join('');
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>كشف حساب ${esc(client)}</title><style>
  @page{size:A4;margin:16mm 14mm}
  body{font-family:'IBM Plex Sans Arabic','Segoe UI',Tahoma,sans-serif;color:#111;font-size:13.5px;margin:0}
  .hd{text-align:center;border-bottom:3px solid ${color};padding-bottom:10px;margin-bottom:16px}
  .hd h1{font-size:19px;margin:6px 0 2px}.hd div{line-height:1.6}
  h2{font-size:16px;text-align:center;margin:8px 0 2px}.meta{text-align:center;color:#444;margin-bottom:14px}
  table{width:100%;border-collapse:collapse}th,td{border:1px solid #9fb5ad;padding:7px 9px;text-align:right}
  th{background:${color};color:#fff}td.n{text-align:left;direction:ltr;white-space:nowrap;width:26%}td.c{text-align:center;width:8%}
  tr.t td{font-weight:700;background:#eef3f1}tr.due td{font-weight:700;font-size:15px;background:#fff7e0}
  .gap td{border:0;height:6px}
  .foot{margin-top:28px;color:#444;font-size:12px;display:flex;justify-content:space-between}
  .pb{page-break-before:always}
  </style></head><body>
  <div class="hd">${logo}<h1>${esc(office.name || 'مكتب مينا مأمون للاستشارات القانونية')}</h1><div>${esc(office.owner || 'الأستاذ المستشار مينا مأمون')}</div><div>${esc(office.title || 'المحامي بالاستئناف العالي ومجلس الدولة')}</div></div>
  <h2>كشف حساب لبند المصروفات الخاص بـ / ${esc(client)}</h2><div class="meta">${esc(period)}</div>
  <table><thead><tr><th class="c">م</th><th>البيــــــان</th><th class="n">المبلغ</th></tr></thead><tbody>${items}
  <tr class="t"><td></td><td>الإجمالي</td><td class="n">${money2(s.total)}</td></tr>
  <tr class="gap"><td colspan="3"></td></tr>
  ${(s.prevLines || []).map((l) => `<tr><td></td><td>${esc(l.label)} (${l.owed ? 'مستحق للمكتب' : 'لصالحكم'})</td><td class="n">${money2(l.amt)}</td></tr>`).join('')}
  <tr><td></td><td>العهدة المسلّمة</td><td class="n">${money2(s.dep)}</td></tr>
  <tr class="due"><td></td><td>الرصيد المستحق ${due > 0 ? '(مستحق للمكتب)' : due < 0 ? '(لصالحكم)' : ''}</td><td class="n">${money2(Math.abs(due))}</td></tr>
  </tbody></table>
  <div class="foot" style="align-items:flex-end"><span>تاريخ الإصدار: ${esc(fmtDateLong(today()))}</span>${signSpot()}</div>
  ${details && det ? `<div class="pb"></div><h2>تفاصيل بند الرسوم</h2><div class="meta">${esc(period)}</div><table><thead><tr><th>التاريخ</th><th>البيان</th><th class="n">المبلغ</th></tr></thead><tbody>${det}<tr class="t"><td></td><td>إجمالي الرسوم</td><td class="n">${money2(feeSum)}</td></tr></tbody></table>` : ''}
  </body></html>`;
}
export const printClientStatement = (args, fileName, opts) => htmlToPdf(clientStatementHtml(args), fileName, opts);

/** A partner office's statement: what its clients cost by the settlement options, money it paid, the balance; then each client's spending. */
export function partnerStatementHtml({ office = {}, name, period, sheet, clientName }) {
  const logo = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(office.logo || '') ? `<img src="${office.logo}" style="width:74px;height:74px;object-fit:contain">` : '';
  const color = /^#[0-9a-fA-F]{3,8}$/.test(office.color || '') ? office.color : '#00463c';
  const s = sheet, due = s.due;
  const amt = (v) => `${v < 0 ? '(' : ''}${money2(Math.abs(v))}${v < 0 ? ')' : ''}`;
  const lines = s.lines.filter((x) => x.amt).map((x, i) => `<tr><td class="c">${i + 1}</td><td>${esc(x.label)}${x.count ? ` — ${x.count}` : ''}</td><td class="n">${amt(x.amt)}</td></tr>`).join('') || '<tr><td></td><td>لا توجد حركات في هذه الفترة</td><td></td></tr>';
  const cl = s.byClient.filter((x) => x.exp).map((x, i) => `<tr><td class="c">${i + 1}</td><td>${esc(clientName(x.cc))}</td><td class="n">${money2(x.exp)}</td></tr>`).join('');
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>كشف حساب ${esc(name)}</title><style>
  @page{size:A4;margin:16mm 14mm}
  body{font-family:'IBM Plex Sans Arabic','Segoe UI',Tahoma,sans-serif;color:#111;font-size:13.5px;margin:0}
  .hd{text-align:center;border-bottom:3px solid ${color};padding-bottom:10px;margin-bottom:16px}.hd h1{font-size:19px;margin:6px 0 2px}.hd div{line-height:1.6}
  h2{font-size:16px;text-align:center;margin:8px 0 2px}.meta{text-align:center;color:#444;margin-bottom:14px}
  table{width:100%;border-collapse:collapse;margin-bottom:14px}th,td{border:1px solid #9fb5ad;padding:7px 9px;text-align:right}
  th{background:${color};color:#fff}td.n{text-align:left;direction:ltr;white-space:nowrap;width:26%}td.c{text-align:center;width:8%}
  tr.t td{font-weight:700;background:#eef3f1}tr.due td{font-weight:700;font-size:15px;background:#fff7e0}
  .foot{margin-top:28px;color:#444;font-size:12px;display:flex;justify-content:space-between;align-items:flex-end}
  </style></head><body>
  <div class="hd">${logo}<h1>${esc(office.name || 'مكتب مينا مأمون للاستشارات القانونية')}</h1><div>${esc(office.owner || 'الأستاذ المستشار مينا مأمون')}</div><div>${esc(office.title || 'المحامي بالاستئناف العالي ومجلس الدولة')}</div></div>
  <h2>كشف حساب / ${esc(name)}</h2><div class="meta">${esc(period)}</div>
  <table><thead><tr><th class="c">م</th><th>البيــــــان</th><th class="n">المبلغ</th></tr></thead><tbody>
  ${s.prevDue ? `<tr><td></td><td>رصيد سابق (${s.prevDue > 0 ? 'مستحق لنا' : 'لصالحكم'})</td><td class="n">${money2(Math.abs(s.prevDue))}</td></tr>` : ''}
  ${lines}
  <tr class="due"><td></td><td>الرصيد المستحق ${due > 0 ? '(مستحق لنا)' : due < 0 ? '(لصالحكم)' : ''}</td><td class="n">${money2(Math.abs(due))}</td></tr>
  </tbody></table>
  ${cl ? `<h2>مصاريف الموكلين في الفترة</h2><table><thead><tr><th class="c">م</th><th>الموكل</th><th class="n">المصاريف</th></tr></thead><tbody>${cl}</tbody></table>` : ''}
  <div class="foot"><span>تاريخ الإصدار: ${esc(fmtDateLong(today()))}</span>${signSpot()}</div>
  </body></html>`;
}
