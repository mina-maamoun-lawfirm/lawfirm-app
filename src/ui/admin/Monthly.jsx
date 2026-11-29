import { h } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { useAdmin, Top } from './AdminApp.jsx';
import { Money, Icon, Empty, run, toast } from '../kit.jsx';
import { fmtDate, today, toArDigits, ymLabel, timeAgo } from '../format.js';
import { monthlyCandidates, monthBounds, prevMonth } from '../../core/monthly.js';
import { printClientStatement } from './common.jsx';
import { sendClientSheet } from './Statements.jsx';
import { clientSheet, carriedDirs } from '../../core/clientStmt.js';
import { isElectron, reveal } from '../platform.js';

export function Monthly() {
  const { rows, lists, settings, idx, phones, db, user, can, setPage } = useAdmin();
  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => { let ym = prevMonth(today()); for (let k = 0; k < i; k++) ym = prevMonth(ym + '-15'); return ym; }), []);
  const [ym, setYm] = useState(months[0]);
  const [marks, setMarks] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => db.watchStmtMarks(ym, setMarks, () => setMarks({})), [ym]);
  const cfg = settings.monthly || {};
  const list = useMemo(() => monthlyCandidates(rows, lists, ym, cfg), [rows, lists, ym, cfg.company, cfg.person]);
  const { from, to } = monthBounds(ym);
  const period = `عن شهر ${ymLabel(ym)} (من ${fmtDate(from)} إلى ${fmtDate(to)})`;
  const office = { ...settings.office, color: settings.theme?.primary };
  const sub = `كشوف ${ymLabel(ym)}`;
  const canMark = can('reports') || can('ledger_edit');
  const mark = (cc, on) => canMark && run(() => db.markSent(ym, cc, on, user.uid));
  const sheetOf = (x) => clientSheet(rows, x.cc, { from, to, carried: carriedDirs(lists) });
  const pdf = (x) => printClientStatement({ office, client: x.name, period, sheet: sheetOf(x), idx }, `كشف حساب ${x.name} ${ym}.pdf`, { sub });
  const wa = async (x) => { await sendClientSheet({ ent: idx.ent[x.cc], phone: phones[x.cc] || '', sheet: sheetOf(x), period, settings, idx, sub }); if (!marks[x.cc]) mark(x.cc, true); };
  const saveAll = async () => {
    setBusy(true); let last = null;
    try { for (const x of list) last = await printClientStatement({ office, client: x.name, period, sheet: sheetOf(x), idx }, `كشف حساب ${x.name} ${ym}.pdf`, { open: false, sub }); }
    finally { setBusy(false); }
    if (last) { reveal(last); toast(`اتحفظ ${toArDigits(list.length)} كشف في فولدر «${sub}»`); }
  };
  const sent = list.filter((x) => marks[x.cc]).length;
  if (!+cfg.company && !+cfg.person) return (<><Top title="كشوف الشهر" /><div class="page"><Empty>لسه ماحددتش حد الشركات والأشخاص. <button class="lnk" onClick={() => setPage('settings')}>حددهم من الإعدادات ← المكتب والشكل ← الكشوف الشهرية</button></Empty></div></>);
  return (
    <>
      <Top title="كشوف الشهر">
        <select value={ym} onChange={(e) => setYm(e.target.value)} style={{ width: 'auto', flex: 'none' }}>{months.map((m) => <option value={m}>{ymLabel(m)}</option>)}</select>
        {isElectron && list.length > 0 && <button class="btn" disabled={busy} onClick={saveAll}><Icon name="file-down" />{busy ? 'بيحفظ…' : 'احفظ الكل PDF'}</button>}
      </Top>
      <div class="page">
        <div class="figs">
          <div class="fig"><span>موكلين ليهم كشف</span><b>{toArDigits(list.length)}</b></div>
          <div class="fig"><span>اتبعتلهم</span><b class="inc">{toArDigits(sent)}</b></div>
          <div class="fig hero"><span>فاضل</span><b>{toArDigits(list.length - sent)}</b></div>
        </div>
        <div class="mute" style={{ fontSize: 13 }}>الحد: الشركات {+cfg.company ? <Money v={+cfg.company} /> : 'مقفول'} · الأشخاص {+cfg.person ? <Money v={+cfg.person} /> : 'مقفول'} — على مصاريف الشهر أو على المستحق للمكتب آخر الشهر.</div>
        {!list.length ? <Empty>مفيش موكلين عدّوا الحد في {ymLabel(ym)}</Empty> : (
          <div class="tbl-wrap"><table class="tbl">
            <thead><tr><th>الموكل</th><th class="n">مصاريف الشهر</th><th class="n">الرصيد آخر الشهر</th><th>ليه</th><th>الحالة</th><th></th></tr></thead>
            <tbody>{list.map((x) => (
              <tr key={x.cc}>
                <td><b>{x.name}</b> <small class="mute">{x.type === 'company' ? 'شركة' : 'شخص'}</small>{!phones[x.cc] && <><br /><small class="mute">مفيش تليفون متسجل</small></>}</td>
                <td class="n"><Money v={x.spent} /></td>
                <td class="n"><Money v={x.closing} sign /><br /><small class="mute">{x.closing < 0 ? 'مستحق للمكتب' : 'لصالحه'}</small></td>
                <td>{x.why.includes('spent') && <span class="tag amber">صرف كتير الشهر ده</span>} {x.why.includes('owed') && <span class="tag red">عليه مستحقات</span>}</td>
                <td>{marks[x.cc] ? <span class="tag green" title={timeAgo(marks[x.cc].at)}>اتبعت {fmtDate(new Date(marks[x.cc].at).toISOString().slice(0, 10))}</span> : <span class="tag">لسه</span>}</td>
                <td><span class="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                  <button class="btn sm fixed" onClick={() => pdf(x)}><Icon name="file-text" size={16} />PDF</button>
                  <button class="btn sm ok fixed" onClick={() => wa(x)}><Icon name="message-circle" size={16} />واتساب</button>
                  {canMark && (marks[x.cc] ? <button class="btn sm fixed" onClick={() => mark(x.cc, false)}>رجّعها لسه</button> : <button class="btn sm fixed" onClick={() => mark(x.cc, true)}>اتبعت</button>)}
                </span></td>
              </tr>))}
            </tbody>
          </table></div>
        )}
        <div class="mute" style={{ fontSize: 13 }}>«واتساب» بيعمل الـPDF ويفتح فولدره ويفتح المحادثة والرسالة جاهزة، وإنت تسحب الملف للشات وتبعت. الكشف بيتعلّم «اتبعت» لوحده، ولو ماتبعتش رجّعه «لسه».</div>
      </div>
    </>
  );
}
