import { h } from 'preact';
import { openDeadlines, missingDecisions } from '../../core/cases.js';
import { useClientIssues } from './Clients.jsx';
import { toRecord } from '../../core/legal.js';
import { useMemo } from 'preact/hooks';
import { useAdmin, Top } from './AdminApp.jsx';
import { Money, Icon, Empty } from '../kit.jsx';
import { money, thisMonth, fmtDate, toArDigits, ymLabel, today } from '../format.js';
import { TREASURY } from '../../core/calc.js';
import { HolderName } from './common.jsx';
import { ImportBox } from './Settings.jsx';

export function Dashboard() {
  const A = useAdmin();
  const { calc, rows, lists, idx, requests, loaded, setPage, can, settings } = A;
  const ym = thisMonth();
  const issues = useClientIssues();
  const m = useMemo(() => {
    let spent = 0; const byCc = {};
    for (const r of rows) if (r.d.startsWith(ym) && +r.o) { spent += +r.o; if (r.cc) byCc[r.cc] = (byCc[r.cc] || 0) + +r.o; }
    const top = Object.entries(byCc).sort((a, b) => b[1] - a[1]).slice(0, 5);
    return { spent, top };
  }, [rows, ym]);

  if (!loaded) return <><Top title="الرئيسية" /><div class="page"><Empty>جاري تحميل الحسابات…</Empty></div></>;
  if (!rows.length && A.isOwner) return <><Top title="الرئيسية" /><div class="page"><ImportBox first /></div></>;
  if (!calc) return null;

  const pend = requests.filter((r) => r.status === 'pending');
  const custodyTotal = Object.entries(calc.b.holders).filter(([k]) => k !== TREASURY).reduce((a, [, v]) => a + v, 0);
  const negClients = lists.entities.filter((e) => e.id !== lists.officeCc && (calc.b.ccs[e.id] || 0) < 0);
  const negSum = negClients.reduce((a, e) => a + calc.b.ccs[e.id], 0);
  const lowH = calc.holders.filter((x) => x.low), staleH = calc.holders.filter((x) => x.stale);
  const al = settings.alerts || {};
  const issuesN = issues.urgent;
  const todaySess = (A.sessions || []).filter((x) => x.d === today()).length;

  return (
    <>
      <Top title="الرئيسية"><span class="mute">{ymLabel(ym)}</span></Top>
      <div class="page">
        <div class="hello">
          <div><h2>{new Date().getHours() < 12 ? 'صباح الخير' : 'مساء الخير'} يا {(A.me?.name || 'أستاذ').split(' ')[0]} ☀</h2>
            <p>النهارده {fmtDate(today())}{todaySess ? <> · عندك <b style={{ color: '#e8553f' }}>{toArDigits(todaySess)} جلسة</b></> : ''}{pend.length ? <> · و<b style={{ color: 'var(--p)' }}>{toArDigits(pend.length)} طلب</b> مستنيين موافقتك</> : ''}</p></div>
          <div class="qa">
            {can('cases') && <button class="btn pri" onClick={() => setPage('cases')}><Icon name="scale" />القضايا والجلسات</button>}
            {can('ledger_view') && <button class="btn" onClick={() => setPage('ledger')}><Icon name="list" />الحركات</button>}
            {(can('cases') || can('clients')) && <button class="btn" onClick={() => setPage('poas')}><Icon name="stamp" />التوكيلات</button>}
            {can('cases') && <button class="btn" onClick={() => setPage('archive')}><Icon name="archive" />الحفظ</button>}
          </div>
        </div>
        <div class="figs">
          <div class="fig hero"><span>رصيد الخزنة</span><b class="num">{money(calc.b.treasury)}</b><small>{calc.check.ok ? 'فحص الخزنة: سليم' : 'فحص الخزنة: فيه فرق'}</small></div>
          <div class="fig f2"><span>إجمالي العهد عند المحامين</span><b><Money v={custodyTotal} /></b></div>
          <div class="fig f1" style={{ cursor: 'pointer' }} onClick={() => setPage('req')}><span>طلبات قيد المراجعة</span><b class="num">{toArDigits(pend.length)}</b><small class="mute">بإجمالي {money(pend.reduce((a, r) => a + (+r.amt || 0), 0))}</small></div>
          <div class="fig f4"><span>مصروفات الشهر الحالي</span><b class="exp"><Money v={m.spent} /></b></div>
        </div>

        {pend.length > 0 && <section class="card">
          <h3><Icon name="inbox" />مستني موافقتك <span class="chip" style={{ background: '#ffe6dd', color: '#e8553f' }}>{toArDigits(pend.length)}</span><button class="lnk" style={{ marginInlineStart: 'auto', textDecoration: 'none' }} onClick={() => setPage('req')}>عرض الكل ‹</button></h3>
          {pend.slice(0, 5).map((r) => <div class="ap" key={r.id} onClick={() => setPage('req')}>
            <span class="ico" style={{ background: '#dbeafb', color: '#1B5FA5' }}><Icon name={r.type === 'cust' ? 'hand-coins' : 'wallet'} /></span>
            <div><b>{r.type === 'cust' ? 'طلب عهدة' : r.type === 'settle' ? 'طلب تسوية عهدة' : r.st || 'مصروف'}</b><small>{idx.hol[r.h]?.name || ''} · {fmtDate(r.d)}</small></div>
            <b class="num">{money(r.amt)}</b><span class="ok-dot"><Icon name="chevron-left" /></span>
          </div>)}
        </section>}

        <div class="grid2">
          <section class="card">
            <h3><Icon name="bell" />التنبيهات</h3>
            <div class="list">
              {!calc.check.ok && <div class="alert red"><Icon name="triangle-exclamation-point" />{calc.check.diff ? `فرق في الخزنة: ${money(calc.check.diff)}` : ''}{calc.check.bad.length ? ` ${toArDigits(calc.check.bad.length)} حركة فيها خطأ في صاحب العهدة أو مركز التكلفة` : ''}</div>}
              {lowH.map((x) => <div class="alert amber" key={'l' + x.h}><Icon name="battery-low" /><span>عهدة <b>{idx.hol[x.h]?.name}</b> قربت تخلص: باقي <Money v={x.bal} /></span></div>)}
              {staleH.map((x) => <div class="alert amber" key={'s' + x.h}><Icon name="clock" /><span><b>{idx.hol[x.h]?.name}</b> معاه عهدة <Money v={x.bal} /> ومسوّاش من {toArDigits(x.days)} يوم</span></div>)}
              {calc.feeAlerts.map((f, i) => <div class={'alert ' + (f.overdue ? 'red' : 'amber')} key={'f' + i} style={{ cursor: 'pointer' }} onClick={() => setPage('fees')}><Icon name="hand-coins" /><span>{f.fee.type === 'sub' ? 'اشتراك' : 'قسط أتعاب'} <b>{idx.ent[f.fee.cc]?.name}</b> ({f.fee.case}) {money(f.inst.amt)} — {f.overdue ? `متأخر ${toArDigits(-f.left)} يوم` : f.left === 0 ? 'النهارده' : `بعد ${toArDigits(f.left)} يوم`}</span></div>)}
              {negClients.length > 0 && <div class="alert" style={{ cursor: 'pointer' }} onClick={() => setPage('clients')}><Icon name="users" /><span>{toArDigits(negClients.length)} موكل رصيدهم بالسالب (عليهم للمكتب) بإجمالي <Money v={-negSum} /></span></div>}
              {(() => { const sessions = A.sessions || []; const t = today(); const miss = toRecord(sessions, t).filter((x) => x.d < t).length, dl = openDeadlines(sessions, t).filter((x) => x.left <= 7), tod = sessions.filter((x) => x.d === t).length; return (<>
                {dl.map((x) => <div key={'dl' + x.session.id} class={'alert ' + (x.left <= 3 ? 'red' : 'amber')} style={{ cursor: 'pointer' }} onClick={() => setPage('cases')}><Icon name="gavel" /><span>آخر ميعاد <b>{x.name}</b> في {x.session.title}: {fmtDate(x.due)} ({x.left < 0 ? 'فات' : x.left === 0 ? 'النهارده' : `فاضل ${toArDigits(x.left)} يوم`})</span></div>)}
                {miss > 0 && <div class="alert red" style={{ cursor: 'pointer' }} onClick={() => setPage('cases')}><Icon name="scale" /><span>{toArDigits(miss)} جلسة عدّت ومفيش قرار متسجل — سجّلها من «ما تم بالجلسات»</span></div>}
                {tod > 0 && <div class="alert" style={{ cursor: 'pointer' }} onClick={() => setPage('cases')}><Icon name="scale" /><span>عندكم النهارده {toArDigits(tod)} جلسة</span></div>}
              </>); })()}
              {issuesN > 0 && <div class="alert amber" style={{ cursor: 'pointer' }} onClick={() => { try { sessionStorage.setItem('lf.clientMiss', 'active'); } catch { /* ignore */ } setPage('clients'); }}><Icon name="triangle-alert" /><span>{toArDigits(issuesN)} موكل عندهم قضايا شغالة وبياناتهم ناقصة (تليفون أو توكيل)</span></div>}
              {calc.monthly > 0 && <div class="alert amber" style={{ cursor: 'pointer' }} onClick={() => setPage('monthly')}><Icon name="calendar-check" /><span>كشوف شهر {ymLabel(calc.lastYm)} جاهزة: <b>{toArDigits(calc.monthly)}</b> موكل لسه ماتبعتلهمش</span></div>}
              {(calc.billAlerts || []).map((a) => <div class={'alert ' + (a.overdue ? 'red' : 'amber')} key={'b' + a.bill.id + a.ym} style={{ cursor: 'pointer' }} onClick={() => setPage('bills')}><Icon name="calendar-sync" /><span><b>{a.bill.name}</b> ({toArDigits(a.label)}){a.bill.amt ? <> {money(a.bill.amt)}</> : ''} — {a.overdue ? `متأخر ${toArDigits(-a.left)} يوم` : a.left === 0 ? 'النهارده' : `بعد ${toArDigits(a.left)} يوم`}</span></div>)}
              {calc.check.ok && !lowH.length && !staleH.length && !calc.feeAlerts.length && !(calc.billAlerts || []).length && !calc.monthly && !negClients.length && <div class="alert green"><Icon name="circle-check" />كله تمام، مفيش تنبيهات</div>}
            </div>
          </section>

          <section class="card">
            <h3><Icon name="users" />عهد المحامين</h3>
            <table class="tbl">
              <thead><tr><th>المحامي</th><th class="n">رصيد العهدة</th><th>آخر حركة</th></tr></thead>
              <tbody>
                {calc.holders.map((x) => (
                  <tr key={x.h} class="click" onClick={() => setPage('holders')}>
                    <td><HolderName hol={idx.hol[x.h]} /></td>
                    <td class="n"><Money v={x.bal} sign /></td>
                    <td class="mute">{fmtDate(x.lastO > x.lastI ? x.lastO : x.lastI)} {x.stale ? <span class="tag amber">معلقة</span> : x.low ? <span class="tag amber">قربت تخلص</span> : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ fontSize: 12, marginTop: 8 }} class="mute">التنبيه: لما العهدة تقل عن {money(al.low ?? 500)}، أو تعدّي {toArDigits(al.staleDays ?? 5)} أيام من غير تسوية.</div>
          </section>
        </div>

        <section class="card">
          <h3><Icon name="trending-up" />أكبر ٥ مراكز تكلفة صرفًا هذا الشهر</h3>
          {m.top.length ? m.top.map(([cc, v]) => (
            <div key={cc} style={{ margin: '8px 0' }}>
              <div class="row" style={{ justifyContent: 'space-between' }}><span>{idx.ent[cc]?.name}</span><Money v={v} cls="exp" /></div>
              <div class="bar"><i style={{ width: (v / m.top[0][1]) * 100 + '%' }} /></div>
            </div>
          )) : <Empty>لسه مفيش مصروفات الشهر ده</Empty>}
        </section>
      </div>
    </>
  );
}
