// Client statements triggered by spending: who is due one (spending since the last statement reached the limit),
// and a one-by-one flow to send them. Sending marks the client, so his count starts again from zero.
import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useAdmin, Top } from './AdminApp.jsx';
import { Money, Icon, Empty, SureButton, run, toast } from '../kit.jsx';
import { fmtDate, today, toArDigits, ymLabel } from '../format.js';
import { dayOf } from '../../core/monthly.js';
import { printClientStatement } from './common.jsx';
import { sendClientSheet } from './Statements.jsx';
import { clientSheet, carriedDirs } from '../../core/clientStmt.js';
import { isElectron, reveal } from '../platform.js';

/** Statements sent in the last 30 days. */
const hist30 = (marks) => { const from = Date.now() - 30 * 864e5; return Object.values(marks).reduce((n, m) => n + Object.values(m || {}).filter((y) => y?.at >= from).length, 0); };

export function Monthly() {
  const { rows, lists, settings, idx, phones, db, user, can, setPage, calc, stMarks = {} } = useAdmin();
  const [skip, setSkip] = useState([]);
  const [busy, setBusy] = useState(false);
  const [showHist, setShowHist] = useState(false);
  const cfg = settings.monthly || {};
  const list = calc?.over || [];
  const t = today(), ym = t.slice(0, 7);
  const office = { ...settings.office, color: settings.theme?.primary };
  const sub = `كشوف ${ymLabel(ym)}`; // output folder name only
  const canMark = can('reports') || can('ledger_edit');
  const mark = (cc, on, m = ym) => canMark && run(() => db.markSent(m, cc, on, user.uid));
  const periodOf = (x) => `عن الفترة من ${fmtDate(x.from)} إلى ${fmtDate(t)}`;
  const sheetOf = (x) => clientSheet(rows, x.cc, { from: x.from, to: t, carried: carriedDirs(lists) });
  const pdf = (x) => printClientStatement({ office, client: x.name, period: periodOf(x), sheet: sheetOf(x), idx }, `كشف حساب ${x.name} ${t}.pdf`, { sub });
  // sending marks him as sent, so he leaves the list and the next one is up
  const wa = async (x) => { await sendClientSheet({ ent: idx.ent[x.cc], phone: phones[x.cc] || '', sheet: sheetOf(x), period: periodOf(x), settings, idx, sub }); mark(x.cc, true); };
  const saveAll = async () => {
    setBusy(true); let last = null;
    try { for (const x of list) last = await printClientStatement({ office, client: x.name, period: periodOf(x), sheet: sheetOf(x), idx }, `كشف حساب ${x.name} ${t}.pdf`, { open: false, sub }); }
    finally { setBusy(false); }
    if (last) { reveal(last); toast(`اتحفظ ${toArDigits(list.length)} كشف في فولدر «${sub}»`); }
  };
  const startOver = () => run(async () => { for (const x of list) await db.markSent(ym, x.cc, true, user.uid); }, 'تمام، العدّ بدأ من النهارده لكل الموكلين');
  const queue = list.filter((x) => !skip.includes(x.cc));
  const cur = queue[0];
  const total = list.reduce((a, x) => a + x.spent, 0);
  const hist = useMemo(() => Object.entries(stMarks).flatMap(([m, v]) => Object.entries(v || {}).map(([cc, y]) => ({ m, cc, at: y.at }))).sort((a, b) => b.at - a.at).slice(0, 15), [stMarks]);
  const sent30 = hist30(stMarks);

  if (!+cfg.company && !+cfg.person) return (<><Top title="مطالبة الموكلين بالمصاريف" /><div class="page"><Empty>لسه ماحددتش حد الشركات والأشخاص. <button class="lnk" onClick={() => setPage('set_office')}>حددهم من إدارة المكتب ← المكتب والشكل ← كشوف الموكلين</button></Empty></div></>);
  return (
    <>
      <Top title="مطالبة الموكلين بالمصاريف">
        {isElectron && list.length > 0 && <button class="btn" disabled={busy} onClick={saveAll}><Icon name="file-down" />{busy ? 'بيحفظ…' : 'احفظ الكل PDF'}</button>}
      </Top>
      <div class="page">
        <div class="figs">
          <div class="fig hero"><span>مصاريفهم عدّت الحد</span><b>{toArDigits(list.length)}</b></div>
          <div class="fig"><span>مصاريف متراكمة عليهم</span><b><Money v={total} /></b></div>
          <div class="fig"><span>اتبعتلهم آخر ٣٠ يوم</span><b class="inc">{toArDigits(sent30)}</b></div>
        </div>
        <div class="mute" style={{ fontSize: 13 }}>الحد: الشركات {+cfg.company ? <Money v={+cfg.company} /> : 'مقفول'} · الأشخاص {+cfg.person ? <Money v={+cfg.person} /> : 'مقفول'} — على اللي اتصرف على الموكل من آخر كشف اتبعتله (أو من أول السنة لو ماتبعتلوش). أول ما تبعتله، العدّ بيبدأ من صفر. والموكل اللي دفع كل اللي اتصرف عليه (رصيده صفر أو لصالحه) مابيظهرش هنا.</div>

        {cur && (
          <section class="card" style={{ borderInlineStart: '4px solid var(--gold)' }}>
            <div class="mute" style={{ fontSize: 13 }}>الكشف الجاي · {toArDigits(queue.length)} فاضلين</div>
            <div style={{ fontSize: 20, fontWeight: 700 }}>{cur.name} <small class="mute" style={{ fontSize: 13 }}>{cur.type === 'company' ? 'شركة' : 'شخص'}</small></div>
            <div>اتصرف عليه <b><Money v={cur.spent} /></b> {cur.last ? <>من بعد كشف <span class="num">{fmtDate(cur.last)}</span></> : <>من أول السنة</>}<span class="mute"> — {cur.closing < 0 ? 'مستحق للمكتب ' : 'لصالحه '}<Money v={Math.abs(cur.closing)} /></span></div>
            {!phones[cur.cc] && <div class="mute" style={{ fontSize: 13 }}>مفيش تليفون متسجل له، هتختار الموكل من واتساب بنفسك.</div>}
            <div class="acts" style={{ flexWrap: 'wrap' }}>
              <button class="btn ok" onClick={() => wa(cur)}><Icon name="message-circle" />ابعتله على واتساب</button>
              <button class="btn" onClick={() => pdf(cur)}><Icon name="file-text" />PDF</button>
              {queue.length > 1 && <button class="btn" onClick={() => setSkip([...skip, cur.cc])}>تخطّى</button>}
            </div>
          </section>
        )}

        {!list.length ? <Empty>مفيش موكل عدّت مصاريفه الحد وعليه فلوس للمكتب. التنبيه هيجيلك أول ما ده يحصل.</Empty> : (
          <div class="tbl-wrap"><table class="tbl">
            <thead><tr><th>الموكل</th><th class="n">اتصرف عليه</th><th>من إمتى</th><th class="n">رصيده</th><th></th></tr></thead>
            <tbody>{list.map((x) => (
              <tr key={x.cc}>
                <td><b>{x.name}</b> <small class="mute">{x.type === 'company' ? 'شركة' : 'شخص'}</small>{!phones[x.cc] && <><br /><small class="mute">مفيش تليفون متسجل</small></>}{skip.includes(x.cc) && <> <span class="tag">اتخطّى</span></>}</td>
                <td class="n"><Money v={x.spent} /></td>
                <td>{x.last ? <>بعد كشف <span class="num">{fmtDate(x.last)}</span></> : 'من أول السنة'}</td>
                <td class="n"><Money v={x.closing} sign /><br /><small class="mute">{x.closing < 0 ? 'مستحق للمكتب' : 'لصالحه'}</small></td>
                <td><span class="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                  <button class="btn sm fixed" onClick={() => pdf(x)}><Icon name="file-text" size={16} />PDF</button>
                  <button class="btn sm ok fixed" onClick={() => wa(x)}><Icon name="message-circle" size={16} />واتساب</button>
                  {canMark && <button class="btn sm fixed" onClick={() => mark(x.cc, true)}>اتبعت</button>}
                </span></td>
              </tr>))}
            </tbody>
          </table></div>
        )}
        {canMark && list.length > 1 && <div class="acts"><SureButton cls="btn" armed="دوس تاني: كلهم هيبدأ عدّهم من النهارده" onClick={startOver}>خلّيهم كلهم يبدأوا من النهارده (من غير إرسال)</SureButton></div>}

        {hist.length > 0 && <section class="card">
          <button class="lnk" onClick={() => setShowHist(!showHist)}>{showHist ? 'اخفي' : 'اعرض'} آخر الكشوف اللي اتبعتت ({toArDigits(hist.length)})</button>
          {showHist && hist.map((x) => <div key={x.m + x.cc} class="act" style={{ fontSize: 14 }}>
            <span><b>{idx.ent[x.cc]?.name || '—'}</b> <span class="mute">— {fmtDate(dayOf(x.at))}</span></span>
            {canMark && <button class="btn sm fixed" onClick={() => mark(x.cc, false, x.m)}>رجّعه لسه</button>}
          </div>)}
        </section>}
        <div class="mute" style={{ fontSize: 13 }}>«واتساب» بيعمل الـPDF ويفتح فولدره ويفتح المحادثة والرسالة جاهزة، وإنت تسحب الملف للشات وتبعت. الموكل بيتعلّم «اتبعت» لوحده ويطلع من القايمة، والجاي يظهر مكانه. لو ماتبعتش رجّعه من «آخر الكشوف».</div>
      </div>
    </>
  );
}
