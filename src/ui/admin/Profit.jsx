import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useAdmin, Top } from './AdminApp.jsx';
import { Money, Icon, Empty, useLocal, MoreBtn } from '../kit.jsx';
import { toArDigits } from '../format.js';
import { profitability } from '../../core/recurring.js';
import { sheetFromAoA, saveWorkbook } from './common.jsx';

const pct = (x) => toArDigits((Math.round(x * 1000) / 10).toString()) + '٪';

export function Profit() {
  const [lim, setLim] = useState(150);
  const { rows, fees, lists } = useAdmin();
  const years = useMemo(() => [...new Set(rows.map((r) => r.d.slice(0, 4)))].sort().reverse(), [rows]);
  const [yr, setYr] = useLocal('profitYear', years[0] || 'all');
  const [kind, setKind] = useLocal('profitKind', 'all');
  const [withOh, setWithOh] = useLocal('profitOh', true);
  const range = yr === 'all' ? {} : { from: `${yr}-01-01`, to: `${yr}-12-31` };
  const p = useMemo(() => profitability({ rows, fees, lists, ...range }), [rows, fees, lists, yr]);
  const list = p.list.filter((x) => kind === 'all' || x.type === kind).sort((a, b) => (withOh ? b.net - a.net : b.direct - a.direct));
  const val = (x) => (withOh ? x.net : x.direct);
  const tone = (x) => (val(x) < 0 ? 'red' : x.fees > 0 && val(x) < x.fees * 0.2 ? 'amber' : 'green');
  const tot = list.reduce((a, x) => ({ fees: a.fees + x.fees, exp: a.exp + x.exp, dep: a.dep + x.dep, unc: a.unc + x.uncovered, dir: a.dir + x.direct, oh: a.oh + x.overhead, net: a.net + x.net }), { fees: 0, exp: 0, dep: 0, unc: 0, dir: 0, oh: 0, net: 0 });
  const exportX = () => saveWorkbook([['ربحية الموكلين', sheetFromAoA([
    ['الموكل', 'النوع', 'الأتعاب المحصلة', 'المصروفات عليه', 'دفعه للمصاريف', 'مصاريف مش مغطاة', 'الربح المباشر', 'نسبته من الأتعاب', 'نصيبه من مصاريف المكتب', 'الصافي'],
    ...list.map((x) => [x.name, x.type === 'company' ? 'شركة' : 'شخص', x.fees, x.exp, x.dep, x.uncovered, x.direct, Math.round(x.share * 1000) / 10, x.overhead, x.net])], [30, 8, 14, 14, 14, 14, 14, 10, 16, 14])]], `ربحية الموكلين ${yr === 'all' ? 'كل السنين' : yr}.xlsx`);
  return (
    <>
      <Top title="ربحية الموكلين">
        <select value={yr} onChange={(e) => setYr(e.target.value)} style={{ width: "auto", flex: "none" }}>{years.map((y) => <option value={y}>سنة {toArDigits(y)}</option>)}<option value="all">من الأول</option></select>
        <div class="seg"><button aria-pressed={kind === 'all'} onClick={() => setKind('all')}>الكل</button><button aria-pressed={kind === 'company'} onClick={() => setKind('company')}>الشركات</button><button aria-pressed={kind === 'person'} onClick={() => setKind('person')}>الأشخاص</button></div>
        <button class="btn" onClick={exportX}><Icon name="file-spreadsheet" />إكسيل</button>
      </Top>
      <div class="page">
        <div class="figs">
          <div class="fig"><span>الأتعاب المحصلة</span><b class="inc"><Money v={tot.fees} /></b></div>
          <div class="fig"><span>مصاريف مش مغطاة من الموكلين</span><b><Money v={tot.unc} cls="exp" /></b></div>
          <div class="fig"><span>مصاريف تشغيل المكتب</span><b><Money v={p.overhead} cls="exp" /></b></div>
          <div class="fig hero"><span>{withOh ? 'الصافي بعد مصاريف المكتب' : 'الربح المباشر'}</span><b><Money v={withOh ? tot.net : tot.dir} sign /></b></div>
        </div>
        <label class="row" style={{ gap: 8 }}><input type="checkbox" checked={withOh} onChange={(e) => setWithOh(e.target.checked)} style={{ width: 20, minHeight: 20, flex: 'none' }} /><span>وزّع مصاريف تشغيل المكتب (إيجار، مرتبات، كهربا…) على الموكلين بنسبة الأتعاب المحصلة من كل واحد</span></label>
        {!list.length ? <Empty>مفيش حركات أو أتعاب في الفترة دي</Empty> : (
          <div class="tbl-wrap"><table class="tbl">
            <thead><tr><th>الموكل</th><th class="n">الأتعاب المحصلة</th><th class="n">المصروفات عليه</th><th class="n">دفعه للمصاريف</th><th class="n">مش مغطاة</th><th class="n">الربح المباشر</th>{withOh && <><th class="n">نصيبه من مصاريف المكتب</th><th class="n">الصافي</th></>}</tr></thead>
            <tbody>{list.slice(0, lim).map((x) => (
              <tr key={x.cc}>
                <td><span class={'dot'} style={{ background: `var(--${tone(x)}, ${tone(x) === 'red' ? '#dc2626' : tone(x) === 'amber' ? '#d97706' : '#059669'})`, marginInlineEnd: 6 }} />{x.name} <small class="mute">{x.type === 'company' ? 'شركة' : 'شخص'}</small></td>
                <td class="n"><Money v={x.fees} cls="inc" /></td><td class="n"><Money v={x.exp} /></td><td class="n"><Money v={x.dep} /></td>
                <td class="n"><Money v={x.uncovered} cls={x.uncovered ? 'exp' : ''} /></td>
                <td class="n"><b><Money v={x.direct} sign /></b></td>
                {withOh && <><td class="n"><Money v={x.overhead} /> <small class="mute">({pct(x.share)})</small></td><td class="n"><b><Money v={x.net} sign /></b></td></>}
              </tr>))}
            </tbody>
          </table><MoreBtn total={list.length} shown={lim} onMore={() => setLim(lim + 200)} /></div>
        )}
        <div class="mute" style={{ fontSize: 13, lineHeight: 1.8 }}>
          <b>الحساب:</b> الربح المباشر = الأتعاب اللي اتحصلت فعلًا من الموكل − المصاريف اللي اتصرفت عليه ومادفعهاش (اللي فاضل منه بعد ما نخصم اللي دفعه للمصاريف). لو الموكل دافع للمصاريف أكتر من اللي اتصرف، الزيادة فلوسه هو ومش بتتحسب ربح.
          الأرصدة المرحّلة من سنين قبل كده مش داخلة، فالحساب بيبص على الحركات اللي في الفترة بس.
        </div>
      </div>
    </>
  );
}
