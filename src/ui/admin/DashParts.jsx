// Pieces of the home screen shared by the desktop dashboard and the phone home:
// today's money, the last 7 days, the latest entries, quick actions, and the 30-day liquidity card.
import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useAdmin } from './AdminApp.jsx';
import { EntryModal } from './Ledger.jsx';
import { Icon, Tile, Money } from '../kit.jsx';
import { money, fmtDate, toArDigits, today } from '../format.js';
import { flowDays, recentRows, liquidity } from '../../core/dash.js';
import { feeAlerts } from '../../core/calc.js';
import { billAlerts } from '../../core/recurring.js';

export function TodayStrip({ onOpen }) {
  const { rows, calc } = useAdmin();
  const t = today();
  const f = useMemo(() => flowDays(rows, calc.kinds, t, 1)[0], [rows, calc.kinds, t]);
  return (
    <div class="tday" onClick={onOpen} style={onOpen ? { cursor: 'pointer' } : undefined}>
      <div class="tin"><i><Icon name="arrow-down-to-line" size={18} /></i><span>مقبوضات النهارده</span><b class="num">{money(f.in)}</b></div>
      <div class="tout"><i><Icon name="arrow-up-from-line" size={18} /></i><span>مصروفات النهارده</span><b class="num">{money(f.out)}</b></div>
      <div class={'tnet' + (f.net < 0 ? ' neg' : '')}><i><Icon name="scale" size={18} /></i><span>صافي النهارده</span><b class="num">{money(f.net)}</b></div>
    </div>
  );
}

const wd = (d) => new Date(d + 'T00:00:00').toLocaleDateString('ar-EG', { weekday: 'short' });

/** Received against spent for the last 7 days: plain SVG bars, no chart library. The oldest day is on the right, like the page. */
export function FlowChart() {
  const { rows, calc } = useAdmin();
  const t = today();
  const days = useMemo(() => flowDays(rows, calc.kinds, t, 7), [rows, calc.kinds, t]);
  const tot = days.reduce((a, x) => [a[0] + x.in, a[1] + x.out], [0, 0]);
  const max = Math.max(1, ...days.flatMap((x) => [x.in, x.out]));
  const W = 560, H = 160, top = 8, base = 152, bw = 17, cw = W / days.length;
  const y = (v) => base - (v / max) * (base - top);
  if (!tot[0] && !tot[1]) return <div class="empty">مفيش حركة في آخر ٧ أيام</div>;
  return (<>
    <svg class="fchart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="القبض والمصروف في آخر ٧ أيام" preserveAspectRatio="none">
      <line class="fc-grid" x1="0" x2={W} y1={y(max)} y2={y(max)} /><line class="fc-grid" x1="0" x2={W} y1={y(max / 2)} y2={y(max / 2)} /><line class="fc-base" x1="0" x2={W} y1={base} y2={base} />
      {days.map((x, i) => { const cx = W - cw * (i + 0.5); return (
        <g key={x.d}>
          <title>{`${fmtDate(x.d)}: مقبوض ${money(x.in)} / مصروف ${money(x.out)}`}</title>
          <rect class="fc-in" x={cx - bw - 1.5} width={bw} y={y(x.in)} height={Math.max(x.in ? 2 : 0, base - y(x.in))} rx="3" />
          <rect class="fc-out" x={cx + 1.5} width={bw} y={y(x.out)} height={Math.max(x.out ? 2 : 0, base - y(x.out))} rx="3" />
        </g>); })}
    </svg>
    <div class="fdays">{days.map((x) => <span key={x.d} class={x.d === t ? 'now' : ''}>{wd(x.d)}<small class="num">{toArDigits(+x.d.slice(8))}</small></span>)}</div>
    <div class="fleg"><span><i class="d-in" />مقبوض <b class="num">{money(tot[0])}</b></span><span><i class="d-out" />مصروف <b class="num">{money(tot[1])}</b></span><span class="mute">آخر ٧ أيام</span></div>
  </>);
}

/** The latest entries; a row opens the ledger when onOpen is given. */
export function RecentOps({ n = 8, onOpen }) {
  const { rows, idx } = useAdmin();
  const list = useMemo(() => recentRows(rows, n), [rows, n]);
  if (!list.length) return <div class="empty">لسه مفيش حركات</div>;
  return (<div class="rops">{list.map((r) => { const a = idx.ana[r.ana]; const inc = +r.i > 0 && !(+r.o > 0);
    return (<div key={r.id} class="rop" onClick={onOpen} style={onOpen ? { cursor: 'pointer' } : undefined}>
      <Tile icon={a?.icon || 'circle'} color={a?.color || '#64748b'} size={34} />
      <span class="rt"><b>{r.st || a?.name || 'حركة'}</b><small>{idx.ent[r.cc]?.name || '—'} · {fmtDate(r.d)}{idx.hol[r.h]?.name ? ` · ${idx.hol[r.h].name}` : ''}</small></span>
      <b class="fixed num">{inc ? <Money v={r.i} cls="inc" /> : <Money v={r.o} cls="exp" />}</b>
    </div>); })}</div>);
}

const ENTRY = [
  ['قبض من موكل', 'arrow-down-to-line', ['clientDeposit'], 'قبض من موكل', false],
  ['مصروف قضية', 'gavel', ['case'], 'مصروف على قضية', false],
  ['مصروف مكتب', 'building', ['expense'], 'مصروف مكتب', false],
  ['صرف عهدة', 'hand-coins', ['lawyerCustody'], 'صرف عهدة لمحامي', false],
  ['مصروف من عهدة', 'wallet', ['case', 'expense'], 'مصروف من عهدة محامي', true],
];

/** Entry tiles open the entry form on the right directions; page tiles open the page. pages: [[key, label, icon]] already filtered by permission. */
export function QuickActions({ pages = [], setPage }) {
  const { can } = useAdmin();
  const [e, setE] = useState(null);
  return (<>
    <div class="qgrid">
      {can('ledger_edit') && ENTRY.map(([label, icon, kinds, title, noT]) => <button key={label} class="qt" onClick={() => setE({ kinds, title, noT })}><i><Icon name={icon} size={20} /></i>{label}</button>)}
      {pages.map(([k, label, icon]) => <button key={k} class="qt pg" onClick={() => setPage(k)}><i><Icon name={icon} size={20} /></i>{label}</button>)}
    </div>
    {e && <EntryModal kinds={e.kinds} title={e.title} noTreasury={e.noT} onClose={() => setE(null)} />}
  </>);
}

/** Next 30 days in one place: treasury now, instalments due, fixed bills due. Custody and client balances are shown beside it. */
export function Liquidity({ custody, owed }) {
  const A = useAdmin();
  const { calc, rows, fees = [], bills = [], settings } = A;
  const t = today();
  const L = useMemo(() => liquidity({ treasury: calc.b.treasury, fees: feeAlerts(fees, rows, (d) => calc.caseDirs.has(d), { today: t, days: 30 }), bills: billAlerts(bills, t, 30) }), [calc, rows, fees, bills, t]);
  const safe = +settings.alerts?.safe || 0;
  return (
    <section class="card liq">
      <h3><Icon name="droplets" />مركز السيولة <small class="mute">الـ٣٠ يوم الجايين</small></h3>
      <div class="lrow"><span>الخزنة دلوقتي</span><Money v={calc.b.treasury} /></div>
      <div class="lrow"><span>أقساط أتعاب مستحقة ({toArDigits(L.feeN)})</span><b class="num inc">+ {money(L.feeIn)}</b></div>
      <div class="lrow"><span>مستحقات ثابتة ({toArDigits(L.billN)}){L.billUnknown ? <small class="mute"> منها {toArDigits(L.billUnknown)} من غير مبلغ</small> : ''}</span><b class="num exp">− {money(L.billOut)}</b></div>
      <div class={'lrow lsum' + (L.after < 0 || (safe && L.after < safe) ? ' low' : '')}><span>المتوقع بعد ٣٠ يوم</span><b class="num">{money(L.after)}</b></div>
      <div class="mute" style={{ fontSize: 12.5 }}>جنبهم: عهد عند المحامين <b class="num">{money(custody)}</b> · على الموكلين <b class="num">{money(owed)}</b>. مش محسوبين فوق لأنهم مش فلوس في درج المكتب. الأقساط المتأخرة محسوبة.</div>
    </section>
  );
}
