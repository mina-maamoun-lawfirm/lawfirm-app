import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useAdmin, Top } from './AdminApp.jsx';
import { Money, Combo, Icon, Empty, Tile, useLocal } from '../kit.jsx';
import { MONTHS, today, toArDigits, fmtDate } from '../format.js';
import { spendByAna, monthlyMatrix, allBalances } from '../../core/calc.js';
import { sheetFromAoA, saveWorkbook } from './common.jsx';

export function Reports() {
  const [tab, setTab] = useLocal('repTab', 'ana');
  return (
    <>
      <Top title="التقارير">
        <div class="seg">
          <button aria-pressed={tab === 'ana'} onClick={() => setTab('ana')}>المصروفات حسب البند</button>
          <button aria-pressed={tab === 'month'} onClick={() => setTab('month')}>تقرير شهري</button>
          <button aria-pressed={tab === 'bal'} onClick={() => setTab('bal')}>أرصدة في تاريخ</button>
        </div>
      </Top>
      <div class="page">{tab === 'ana' ? <ByAna /> : tab === 'month' ? <Monthly /> : <BalancesAt />}</div>
    </>
  );
}

function Scope({ value, onChange }) {
  const { lists } = useAdmin();
  const opts = [{ id: '', name: 'كل المراكز' }, { id: '@cases', name: 'كل القضايا (أشخاص وشركات)' }, ...lists.entities];
  return <Combo value={value} onChange={onChange} options={opts} placeholder="مركز التكلفة" />;
}
const scopePred = (scope, calc) => (r) => !scope || (scope === '@cases' ? calc.caseDirs.has(r.dir) : r.cc === scope);

function ByAna() {
  const { rows, idx, lists, calc } = useAdmin();
  const [scope, setScope] = useLocal('repScope', lists.officeCc);
  const [from, setFrom] = useState(`${today().slice(0, 4)}-01-01`);
  const [to, setTo] = useState(today());
  const [hol, setHol] = useState('');
  const m = useMemo(() => spendByAna(rows, (r) => scopePred(scope, calc)(r) && r.d >= from && r.d <= to && (!hol || r.h === hol)), [rows, scope, from, to, hol, calc]);
  const items = Object.entries(m).sort((a, b) => b[1] - a[1]);
  const total = items.reduce((a, [, v]) => a + v, 0);
  const title = `كشف حساب لبند المصروفات — ${scope === '' ? 'الكل' : scope === '@cases' ? 'كل القضايا' : idx.ent[scope]?.name}`;
  return (
    <>
      <div class="card row">
        <Scope value={scope} onChange={setScope} />
        <Combo value={hol} onChange={setHol} options={lists.holders.filter((x) => !x.off)} placeholder="صاحب العهدة (الكل)" allowEmpty />
        <label class="f fixed"><span>من</span><input type="date" value={from} onInput={(e) => setFrom(e.target.value)} /></label>
        <label class="f fixed"><span>إلى</span><input type="date" value={to} onInput={(e) => setTo(e.target.value)} /></label>
        <button class="btn fixed" onClick={() => saveWorkbook([['حسب البند', sheetFromAoA([[title], [`من ${from} إلى ${to}`], [], ['م', 'البند', 'المبلغ', 'النسبة'], ...items.map(([a, v], i) => [i + 1, idx.ana[a]?.name, v, Math.round((v / total) * 1000) / 10 + '%']), ['', 'الإجمالي', total]], [5, 30, 14, 10])]], `${title}.xlsx`)}><Icon name="file-spreadsheet" />إكسيل</button>
      </div>
      <section class="card">
        <h3>{title}<span class="mute" style={{ fontWeight: 400, fontSize: 14 }}>— الإجمالي <Money v={total} cls="exp" /></span></h3>
        {!items.length ? <Empty>مفيش مصروفات في الفترة دي</Empty> : items.map(([a, v]) => (
          <div key={a} style={{ margin: '10px 0' }}>
            <div class="row" style={{ justifyContent: 'space-between' }}><span class="cell-main fixed"><Tile icon={idx.ana[a]?.icon} color={idx.ana[a]?.color} />{idx.ana[a]?.name}</span><span class="fixed"><Money v={v} /> <span class="mute">· {toArDigits(Math.round((v / total) * 100))}٪</span></span></div>
            <div class="bar" style={{ marginTop: 4 }}><i style={{ width: (v / items[0][1]) * 100 + '%', background: idx.ana[a]?.color }} /></div>
          </div>
        ))}
      </section>
    </>
  );
}

function Monthly() {
  const { rows, idx, lists, calc } = useAdmin();
  const [year, setYear] = useState(today().slice(0, 4));
  const [scope, setScope] = useLocal('repScope2', '');
  const years = useMemo(() => [...new Set(rows.map((r) => r.d.slice(0, 4)))].sort().reverse(), [rows]);
  const mx = useMemo(() => monthlyMatrix(rows, year, scopePred(scope, calc)), [rows, year, scope, calc]);
  const items = Object.entries(mx).sort((a, b) => b[1][0] - a[1][0]);
  const col = Array(13).fill(0); items.forEach(([, v]) => v.forEach((x, i) => (col[i] += x)));
  const title = `تقرير شهري للمصروفات ${year} — ${scope === '' ? 'الكل' : scope === '@cases' ? 'كل القضايا' : idx.ent[scope]?.name}`;
  return (
    <>
      <div class="card row">
        <select value={year} onChange={(e) => setYear(e.target.value)} class="fixed" style={{ width: 110 }}>{(years.length ? years : [year]).map((y) => <option>{y}</option>)}</select>
        <Scope value={scope} onChange={setScope} />
        <button class="btn fixed" onClick={() => saveWorkbook([['شهري', sheetFromAoA([[title], [], ['البند', ...MONTHS, 'الإجمالي'], ...items.map(([a, v]) => [idx.ana[a]?.name, ...v.slice(1), v[0]]), ['الإجمالي', ...col.slice(1), col[0]]], [26, ...Array(13).fill(11)])]], `${title}.xlsx`)}><Icon name="file-spreadsheet" />إكسيل</button>
      </div>
      {!items.length ? <Empty>مفيش مصروفات في السنة دي</Empty> : (
        <div class="tbl-wrap"><table class="tbl">
          <thead><tr><th>البند</th>{MONTHS.map((m) => <th class="n" key={m}>{m}</th>)}<th class="n">الإجمالي</th></tr></thead>
          <tbody>{items.map(([a, v]) => <tr key={a}><td><span class="cell-main"><Tile icon={idx.ana[a]?.icon} color={idx.ana[a]?.color} size={24} />{idx.ana[a]?.name}</span></td>{v.slice(1).map((x, i) => <td class="n" key={i}>{x ? <Money v={x} /> : <span class="mute">—</span>}</td>)}<td class="n"><b><Money v={v[0]} /></b></td></tr>)}</tbody>
          <tfoot><tr><td>الإجمالي</td>{col.slice(1).map((x, i) => <td class="n" key={i}><Money v={x} /></td>)}<td class="n"><Money v={col[0]} /></td></tr></tfoot>
        </table></div>
      )}
    </>
  );
}

function BalancesAt() {
  const { rows, idx, lists } = useAdmin();
  const [at, setAt] = useState(today());
  const b = useMemo(() => allBalances(rows.filter((r) => r.d <= at), lists.officeCc), [rows, at, lists.officeCc]);
  const ents = lists.entities.filter((e) => e.id !== lists.officeCc && b.ccs[e.id]);
  const hols = lists.holders.filter((x) => !x.treasury && !x.off && b.holders[x.id]);
  return (
    <>
      <div class="card row">
        <label class="f fixed"><span>الأرصدة حتى تاريخ</span><input type="date" value={at} onInput={(e) => setAt(e.target.value)} /></label>
        <button class="btn fixed" onClick={() => saveWorkbook([['الأرصدة', sheetFromAoA([[`الأرصدة حتى ${at}`], [], ['رصيد الخزنة', b.treasury], [], ['صاحب العهدة', 'الرصيد'], ...hols.map((x) => [x.name, b.holders[x.id]]), [], ['الموكل / الشركة', 'المصروفات', 'السداد', 'الرصيد'], ...ents.map((e) => [e.name, b.ccOut[e.id] || 0, b.ccIn[e.id] || 0, b.ccs[e.id]])], [40, 14, 14, 14])]], `الأرصدة ${at}.xlsx`)}><Icon name="file-spreadsheet" />إكسيل (زي صفحة الترحيل)</button>
      </div>
      <div class="figs"><div class="fig hero"><span>رصيد الخزنة في {fmtDate(at)}</span><b><Money v={b.treasury} /></b></div>{hols.map((x) => <div class="fig" key={x.id}><span>{x.name}</span><b><Money v={b.holders[x.id]} sign /></b></div>)}</div>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>الموكل / الشركة</th><th class="n">المصروفات</th><th class="n">السداد</th><th class="n">الرصيد</th></tr></thead>
        <tbody>{ents.map((e) => <tr key={e.id}><td>{e.name}</td><td class="n"><Money v={b.ccOut[e.id] || 0} /></td><td class="n"><Money v={b.ccIn[e.id] || 0} /></td><td class="n"><Money v={b.ccs[e.id]} sign /></td></tr>)}</tbody></table></div>
    </>
  );
}
