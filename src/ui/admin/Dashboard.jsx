import { h } from 'preact';
import { openDeadlines, missingDecisions, caseTitle } from '../../core/cases.js';
import { overdueOut } from '../../core/archive.js';
import { archSettings } from '../ArchiveParts.jsx';
import { approveReq } from './Requests.jsx';
import { useClientIssues } from './Clients.jsx';
import { toRecord } from '../../core/legal.js';
import { useMemo } from 'preact/hooks';
import { useAdmin, Top } from './AdminApp.jsx';
import { Money, Icon, Empty } from '../kit.jsx';
import { money, thisMonth, fmtDate, toArDigits, ymLabel, today } from '../format.js';
import { TREASURY } from '../../core/calc.js';
import { HolderName } from './common.jsx';
import { ImportBox } from './Settings.jsx';
import { TodayStrip, FlowChart, RecentOps, QuickActions, Liquidity } from './DashParts.jsx';
import { needsLink } from '../../core/dash.js';
import { casesWithoutNext } from '../../core/agenda.js';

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

  const unlinked = useMemo(() => { if (!calc) return 0; const ctx = { kinds: calc.kinds, ent: idx.ent, officeCc: lists.officeCc }; let c = 0; for (const r of rows) if (needsLink(r, ctx)) c++; return c; }, [rows, calc, idx, lists.officeCc]);

  const noNext = useMemo(() => casesWithoutNext(A.cases || [], A.sessions || [], today()).length, [A.cases, A.sessions]);
  const pendEdits = (A.edits || []).filter((e) => e.status === 'pending').length;
  const overNames = (calc?.over || []).slice(0, 3).map((x) => x.name).join('، ') + ((calc?.over || []).length > 3 ? '…' : '');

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
  const safe = +al.safe || 0, belowSafe = safe > 0 && calc.b.treasury < safe;
  const seeMoney = can('ledger_view');
  const navTiles = [
    ['stmts', 'كشف حساب موكل', 'file-text', can('ledger_view') || can('reports')],
    ['holders', 'تقرير العهد', 'users', can('ledger_view') || can('custody')],
    ['profit', 'ربحية الموكلين', 'trending-up', A.isOwner || (can('profit') && can('ledger_view') && can('fees'))],
    ['reports', 'التقارير', 'chart-column', can('ledger_view')],
  ].filter((x) => x[3]).map((x) => x.slice(0, 3));
  const openUnlinked = () => { try { sessionStorage.setItem('lf.ledgerOnly', 'link'); } catch { /* ignore */ } setPage('ledger'); };
  const todaySess = (A.sessions || []).filter((x) => x.d === today()).sort((a, b) => (a.court || '').localeCompare(b.court || '') || String(a.circuit || '').localeCompare(String(b.circuit || '')));
  const overOut = overdueOut(A.archive || [], archSettings(settings).outDays, today()).length;

  return (
    <>
      <div class="page" style={{ paddingTop: 22 }}>
        <div class="hero">
          <svg class="hero-mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1" aria-hidden="true"><path d="M12 3v18M5 7h14M7 7l-3 7a3 3 0 0 0 6 0zM17 7l-3 7a3 3 0 0 0 6 0z" /></svg>
          <div class="hero-t">
            <div class="k">{new Date().toLocaleDateString('ar-EG', { weekday: 'long' })} · {fmtDate(today())}</div>
            <h2>يومك يا {(A.me?.name || '').trim() ? 'أستاذ ' + A.me.name.trim().split(/\s+/)[0] : 'أستاذ'}</h2>
            <div class="hchips">
              {todaySess.length > 0 && <span class="hc c1"><Icon name="scale" size={17} /><b>{toArDigits(todaySess.length)}</b> جلسة النهارده</span>}
              {pend.length > 0 && <span class="hc c2"><Icon name="inbox" size={17} /><b>{toArDigits(pend.length)}</b> طلب مستنيين قرارك</span>}
              {calc.feeAlerts.length > 0 && <span class="hc c3"><Icon name="hand-coins" size={17} /><b>{toArDigits(calc.feeAlerts.length)}</b> قسط أتعاب قرّب</span>}
              {!todaySess.length && !pend.length && !calc.feeAlerts.length && <span class="hc c3"><Icon name="circle-check" size={17} />يوم هادي، كله تمام</span>}
            </div>
          </div>
          <div class="qa">
            {can('cases') && <button class="btn gold" onClick={() => setPage('cases')}><Icon name="scale" />القضايا والجلسات</button>}
            {can('ledger_view') && <button class="btn glass" onClick={() => setPage('ledger')}><Icon name="plus" />مصروف</button>}
            {(can('cases') || can('clients')) && <button class="btn glass" onClick={() => setPage('poas')}><Icon name="stamp" />التوكيلات</button>}
            {can('cases') && <button class="btn glass" onClick={() => setPage('archive')}><Icon name="archive" />الحفظ</button>}
          </div>
        </div>

        <div class="band">
          <div class="m1" onClick={() => setPage('ledger')}><i><Icon name="vault" size={20} /></i><span>الخزنة</span><b class="num">{money(calc.b.treasury)}</b><small>{calc.check.ok ? 'فحص الخزنة: سليم ✓' : 'فحص الخزنة: فيه فرق'}</small></div>
          <div class="m2" onClick={() => setPage('holders')}><i><Icon name="hand-coins" size={20} /></i><span>العهد عند المحامين</span><b class="num">{money(custodyTotal)}</b><small>{toArDigits(calc.holders.length)} محامي</small></div>
          <div class="m3" onClick={() => setPage('clients')}><i><Icon name="users" size={20} /></i><span>مستحق على الموكلين</span><b class="num">{money(-negSum)}</b><small>{toArDigits(negClients.length)} موكل</small></div>
          <div class="m4" onClick={() => setPage('ledger')}><i><Icon name="trending-up" size={20} /></i><span>مصروفات {ymLabel(ym)}</span><b class="num">{money(m.spent)}</b><small>الشهر الحالي</small></div>
        </div>

        {seeMoney && <TodayStrip onOpen={() => setPage('ledger')} />}
        {(can('ledger_edit') || navTiles.length > 0) && <QuickActions pages={navTiles} setPage={setPage} />}

        <div class="dgrid">
          <section>
            <div class="sec-h"><h3>جدول النهارده</h3><button class="lnk" onClick={() => setPage('cases')}>كل الجلسات ‹</button></div>
            {todaySess.length === 0 ? <div class="card empty">مفيش جلسات النهارده. استمتع بيومك.</div> : <div class="tl">
              {todaySess.map((x, i) => { const c = (A.cases || []).find((y) => y.id === x.caseId); const done = x.status === 'done'; const now = !done && todaySess.findIndex((y) => y.status !== 'done') === i;
                return <div key={x.id} class={'tl-r' + (done ? ' done' : now ? ' now' : '')}>
                  <div class="tl-t num">{toArDigits(i + 1)}</div><div class="tl-d"><i /><u /></div>
                  <div class="tl-c" onClick={() => setPage('cases')}><div><b>{caseTitle(c) || x.title}</b><small>{idx.ent[c?.cc || x.cc]?.name}{x.court ? ` · ${x.court}` : ''}{x.circuit ? ` · دائرة ${x.circuit}` : ''}</small></div>
                    <span class="lav" style={{ background: idx.hol[x.h]?.color || 'var(--p)' }} title={idx.hol[x.h]?.name}>{(idx.hol[x.h]?.name || '؟').trim()[0]}</span>
                    <span class={'tag ' + (done ? 'green' : now ? 'amber' : 'red')}>{done ? 'اتسجل' : now ? 'سجّل القرار' : 'مستني القرار'}</span></div>
                </div>; })}
            </div>}
          </section>
          <section class="dec">
            <div class="sec-h"><h3>قرارات تنتظرك</h3>{pend.length > 0 && <span class="tag red">{toArDigits(pend.length)}</span>}<button class="lnk" onClick={() => setPage('req')}>الكل ‹</button></div>
            {pend.length === 0 && <div class="empty">مفيش حاجة مستنياك</div>}
            {pend.slice(0, 5).map((r) => { const can1 = r.type === 'exp' && can('approve') && idx.ent[r.cc]; return <div class="ap" key={r.id}>
              <span class={'ico t-' + (r.type === 'cust' ? 'gold' : r.type === 'settle' ? 'lilac' : 'teal')}><Icon name={r.type === 'cust' ? 'hand-coins' : r.type === 'settle' ? 'rotate-ccw-clock' : 'wallet'} /></span>
              <div><b>{r.type === 'cust' ? 'طلب عهدة' : r.type === 'settle' ? 'طلب تسوية عهدة' : r.st || 'مصروف'}</b><small>{idx.hol[r.h]?.name || ''} · {fmtDate(r.d)}</small></div>
              <b class="num">{money(r.amt)}</b>
              <button class="ok-sq" aria-label={can1 ? 'اعتماد' : 'افتح الطلب'} title={can1 ? 'اعتماد' : 'افتح الطلب'} onClick={() => (can1 ? approveReq(A, r) : setPage('req'))}><Icon name={can1 ? 'check' : 'chevron-left'} /></button>
            </div>; })}
          </section>
        </div>

        {(issuesN > 0 || calc.monthly > 0 || (calc.billAlerts || []).length > 0 || overOut > 0) && <div class="attn">
          {issuesN > 0 && <div class="a-gold" onClick={() => { try { sessionStorage.setItem('lf.clientMiss', 'active'); } catch { /* ignore */ } setPage('clients'); }}><i><Icon name="triangle-alert" size={21} /></i><span><b>{toArDigits(issuesN)} موكلين بياناتهم ناقصة</b><small>عندهم قضايا شغالة بدون تليفون أو توكيل</small></span></div>}
          {overOut > 0 && <div class="a-pink" onClick={() => setPage('archive')}><i><Icon name="archive" size={21} /></i><span><b>{toArDigits(overOut)} ملف خارج من الحفظ زيادة</b><small>اتأخروا عن المدة المحددة</small></span></div>}
          {calc.monthly > 0 && <div class="a-teal" onClick={() => setPage('monthly')}><i><Icon name="calendar-check" size={21} /></i><span><b>{toArDigits(calc.monthly)} موكل مصاريفهم عدّت الحد</b><small>{overNames} · <button class="lnk" onClick={(e) => { e.stopPropagation(); A.snoozeMonthly(); }}>مش دلوقتي</button></small></span></div>}
          {(calc.billAlerts || []).length > 0 && <div class="a-coral" onClick={() => setPage('bills')}><i><Icon name="calendar-sync" size={21} /></i><span><b>{toArDigits(calc.billAlerts.length)} مستحق ثابت قرّب</b><small>إيجار وفواتير</small></span></div>}
        </div>}

        {seeMoney && <div class="grid2">
          <section class="card fcard"><h3><Icon name="chart-column" />حركة آخر ٧ أيام</h3><FlowChart /></section>
          <section class="card"><h3><Icon name="history" />آخر العمليات</h3><RecentOps n={8} onOpen={() => setPage('ledger')} /><div><button class="lnk" onClick={() => setPage('ledger')}>كل الحركات ‹</button></div></section>
        </div>}

        <div class="grid2">
          <section class="card">
            <h3><Icon name="bell" />التنبيهات</h3>
            <div class="list">
              {!calc.check.ok && <div class="alert red"><Icon name="triangle-exclamation-point" />{calc.check.diff ? `فرق في الخزنة: ${money(calc.check.diff)}` : ''}{calc.check.bad.length ? ` ${toArDigits(calc.check.bad.length)} حركة فيها خطأ في صاحب العهدة أو مركز التكلفة` : ''}</div>}
              {belowSafe && <div class="alert red" style={{ cursor: 'pointer' }} onClick={() => setPage('ledger')}><Icon name="vault" /><span>الخزنة <b><Money v={calc.b.treasury} /></b> أقل من حد الأمان (<Money v={safe} />)</span></div>}
              {unlinked > 0 && <div class="alert amber" style={{ cursor: 'pointer' }} onClick={openUnlinked}><Icon name="link" /><span><b>{toArDigits(unlinked)}</b> مصروف محتاج ربط بموكل أو قضية — دوس عشان تشوفهم</span></div>}
              {lowH.map((x) => <div class="alert amber" key={'l' + x.h}><Icon name="battery-low" /><span>عهدة <b>{idx.hol[x.h]?.name}</b> قربت تخلص: باقي <Money v={x.bal} /></span></div>)}
              {staleH.map((x) => <div class="alert amber" key={'s' + x.h}><Icon name="clock" /><span><b>{idx.hol[x.h]?.name}</b> معاه عهدة <Money v={x.bal} /> ومسوّاش من {toArDigits(x.days)} يوم</span></div>)}
              {calc.feeAlerts.map((f, i) => <div class={'alert ' + (f.overdue ? 'red' : 'amber')} key={'f' + i} style={{ cursor: 'pointer' }} onClick={() => setPage('fees')}><Icon name="hand-coins" /><span>{f.fee.type === 'sub' ? 'اشتراك' : 'قسط أتعاب'} <b>{idx.ent[f.fee.cc]?.name}</b> ({f.fee.case}) {money(f.inst.amt)} — {f.overdue ? `متأخر ${toArDigits(-f.left)} يوم` : f.left === 0 ? 'النهارده' : `بعد ${toArDigits(f.left)} يوم`}</span></div>)}
              {negClients.length > 0 && <div class="alert" style={{ cursor: 'pointer' }} onClick={() => setPage('clients')}><Icon name="users" /><span>{toArDigits(negClients.length)} موكل رصيدهم بالسالب (عليهم للمكتب) بإجمالي <Money v={-negSum} /></span></div>}
              {(() => { const sessions = A.sessions || []; const t = today(); const miss = toRecord(sessions, t).filter((x) => x.d < t).length, dl = openDeadlines(sessions, t).filter((x) => x.left <= 7); return (<>
                {dl.map((x) => <div key={'dl' + x.session.id} class={'alert ' + (x.left <= 3 ? 'red' : 'amber')} style={{ cursor: 'pointer' }} onClick={() => setPage('cases')}><Icon name="gavel" /><span>آخر ميعاد <b>{x.name}</b> في {x.session.title}: {fmtDate(x.due)} ({x.left < 0 ? 'فات' : x.left === 0 ? 'النهارده' : `فاضل ${toArDigits(x.left)} يوم`})</span></div>)}
                {miss > 0 && <div class="alert red" style={{ cursor: 'pointer' }} onClick={() => setPage('cases')}><Icon name="scale" /><span>{toArDigits(miss)} جلسة عدّت ومفيش قرار متسجل — سجّلها من «ما تم بالجلسات»</span></div>}
              </>); })()}
              {pendEdits > 0 && can('cases') && <div class="alert amber" style={{ cursor: 'pointer' }} onClick={() => setPage('cases')}><Icon name="inbox" /><span><b>{toArDigits(pendEdits)}</b> اقتراح من المحامين مستني اعتمادك (تعديل قضية / جلسة / قرار)</span></div>}
              {noNext > 0 && can('cases') && <div class="alert amber" style={{ cursor: 'pointer' }} onClick={() => { try { sessionStorage.setItem('lf.noNext', '1'); } catch { /* ignore */ } setPage('cases'); }}><Icon name="calendar-x" /><span><b>{toArDigits(noNext)}</b> قضية شغالة من غير جلسة جاية — حدد ميعادها أو اقفلها</span></div>}
              {issuesN > 0 && <div class="alert amber" style={{ cursor: 'pointer' }} onClick={() => { try { sessionStorage.setItem('lf.clientMiss', 'active'); } catch { /* ignore */ } setPage('clients'); }}><Icon name="triangle-alert" /><span>{toArDigits(issuesN)} موكل عندهم قضايا شغالة وبياناتهم ناقصة (تليفون أو توكيل)</span></div>}
              {calc.monthly > 0 && <div class="alert amber" style={{ cursor: 'pointer' }} onClick={() => setPage('monthly')}><Icon name="calendar-check" /><span><b>{toArDigits(calc.monthly)}</b> موكل مصاريفهم عدّت الحد: {overNames} · <button class="lnk" onClick={(e) => { e.stopPropagation(); A.snoozeMonthly(); }}>مش دلوقتي</button></span></div>}
              {(calc.billAlerts || []).map((a) => <div class={'alert ' + (a.overdue ? 'red' : 'amber')} key={'b' + a.bill.id + a.ym} style={{ cursor: 'pointer' }} onClick={() => setPage('bills')}><Icon name="calendar-sync" /><span><b>{a.bill.name}</b> ({toArDigits(a.label)}){a.bill.amt ? <> {money(a.bill.amt)}</> : ''} — {a.overdue ? `متأخر ${toArDigits(-a.left)} يوم` : a.left === 0 ? 'النهارده' : `بعد ${toArDigits(a.left)} يوم`}</span></div>)}
              {calc.check.ok && !belowSafe && !unlinked && !(noNext > 0 && can('cases')) && !(pendEdits > 0 && can('cases')) && !lowH.length && !staleH.length && !calc.feeAlerts.length && !(calc.billAlerts || []).length && !calc.monthly && !negClients.length && <div class="alert green"><Icon name="circle-check" />كله تمام، مفيش تنبيهات</div>}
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

        <div class="grid2">
        {seeMoney && <Liquidity custody={custodyTotal} owed={-negSum} />}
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
      </div>
    </>
  );
}
