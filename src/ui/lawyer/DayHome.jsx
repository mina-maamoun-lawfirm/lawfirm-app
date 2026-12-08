// The lawyer's home: «يومي». Same look as the office's home (hero, metric band, attention list),
// but about his work first: today's sessions, the next session, what needs him, then money.
import { h } from 'preact';
import { CaseLink } from '../caseLink.jsx';
import { useMemo, useState } from 'preact/hooks';
import { useApp, Icon } from '../kit.jsx';
import { IconGrid } from '../IconSurface.jsx';
import { fmtDate, today, toArDigits, money } from '../format.js';
import { caseTitle, caseStatus, daysBetween } from '../../core/cases.js';
import { DecisionModal } from '../Decision.jsx';
import { CheckInCard } from './Attendance.jsx';
import { RejectedCard, LowBalanceCard, MonthSummary } from './Extras.jsx';
import { useLawyerStats, QuickAdd, Recent, StatPills } from './LawyerHome.jsx';
import { TodayLate, AttentionStrip } from './HomeToday.jsx';

const DAYS = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
const dayName = (d) => DAYS[new Date(d + 'T12:00:00Z').getUTCDay()];
/** «النهارده» / «بكرة» / «بعد ٣ أيام» */
export const relDay = (d, t = today()) => { const n = daysBetween(t, d); return n <= 0 ? 'النهارده' : n === 1 ? 'بكرة' : n === 2 ? 'بعد بكرة' : `بعد ${toArDigits(n)} أيام`; };

/** The first session still ahead of him (today counts), and the few after it. */
export function upNext(mine, t = today()) {
  const up = mine.filter((s) => s.status !== 'done' && s.d >= t).sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
  return { next: up[0] || null, after: up.slice(1, 5), todayN: mine.filter((s) => s.d === t).length };
}

function NextSession({ s, c, all, onOpen, onExp, onDecide }) {
  const { idx } = useApp();
  const t = today();
  const last = all.filter((x) => x.caseId === s.caseId && x.status === 'done').sort((a, b) => (a.d < b.d ? 1 : -1))[0];
  const client = idx.ent[c?.cc || s.cc]?.name;
  return (
    <div class="card nx">
      <div class="row" style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
        <b><Icon name="scale" /> الجلسة الجاية</b>
        <span class={'tag ' + (s.d === t ? 'amber' : '')}>{relDay(s.d, t)} · {dayName(s.d)} {fmtDate(s.d)}</span>
      </div>
      <div class="nx-court">{s.court}{s.circuit ? ` — دائرة ${s.circuit}` : ''}</div>
      <div><CaseLink id={c?.id} strong={false}>{caseTitle(c) || s.title}</CaseLink>{client ? <> · <b>{client}</b></> : ''}{c?.opponent ? <span class="mute"> ضد {c.opponent}</span> : ''}</div>
      {last && <div class="mute" style={{ fontSize: 13 }}>آخر قرار: {last.decision}{last.note ? ` — ${last.note}` : ''}</div>}
      {s.note && <div class="mute" style={{ fontSize: 13 }}>ملاحظة: {s.note}</div>}
      <div class="acts" style={{ flexWrap: 'wrap' }}>
        {c && <button class="btn pri" onClick={() => onOpen(c.id)}><Icon name="folder-open" />افتح الملف</button>}
        {s.d === t && !s.pd && <button class="btn" onClick={() => onDecide(s)}>سجّل القرار</button>}
        {s.d === t && <button class="btn" onClick={() => onExp(s)}>مصروف للجلسة</button>}
      </div>
    </div>
  );
}

export function DayHome({ doors = [], desk, red, rows, reqs, checks, fixes, leaves, outs, go, onQuick, onEdit, onOpenCase, onExp, mine, allSessions, cases, edits, tasks, missN, archLate, todayCourts, works = [], papers = { rows: [], count: 0 } }) {
  const { me, db, user, settings, can, idx } = useApp();
  const [dec, setDec] = useState(null);
  const t = today();
  const s = useLawyerStats({ rows, reqs, leaves });
  const cIdx = useMemo(() => Object.fromEntries(cases.map((c) => [c.id, c])), [cases]);
  const { next, after, todayN } = useMemo(() => upNext(mine, t), [mine, t]);
  const rejReq = reqs.filter((r) => r.status === 'rejected').length;
  const rejEdits = edits.filter((e) => e.status === 'rejected').length;
  const waitEdits = edits.filter((e) => e.status === 'pending').length;
  const byCase = useMemo(() => { const m = {}; for (const x of allSessions) (m[x.caseId] ||= []).push(x); return m; }, [allSessions]);
  const myOpen = useMemo(() => cases.filter((c) => (c.lawyers || []).includes(me.h) && !c.pending && caseStatus(c, byCase[c.id] || []) !== 'closed').length, [cases, byCase, me.h]);
  const pendCust = reqs.some((r) => r.type === 'cust' && r.status === 'pending');
  const need = [
    missN > 0 && ['coral', 'gavel', `${toArDigits(missN)} جلسة مستنية قرارها`, 'سجّل القرار بسرعة', () => go('sess')],
    rejEdits > 0 && ['gold', 'circle-x', `المكتب رفض ${toArDigits(rejEdits)} اقتراح`, 'افتح القضية وشوف السبب', () => go('sess')],
    archLate > 0 && ['pink', 'archive', `${toArDigits(archLate)} ملف حفظ عدّى ميعاد رجوعه`, 'رجّعه للحفظ', () => go('arch')],
  ].filter(Boolean);
  const name = (me.name || '').trim().split(/\s+/)[0];
  return (<>
    {dec && <DecisionModal s={dec} caseDoc={cIdx[dec.caseId]} db={db} by={user.uid} settings={settings} canCases={can('cases')} onClose={() => setDec(null)} />}
    <div class="hero">
      <svg class="hero-mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1" aria-hidden="true"><path d="M12 3v18M5 7h14M7 7l-3 7a3 3 0 0 0 6 0zM17 7l-3 7a3 3 0 0 0 6 0z" /></svg>
      <div class="hero-t">
        <div class="k">{new Date().toLocaleDateString('ar-EG', { weekday: 'long' })} · {fmtDate(t)}</div>
        <h2>يومك يا أستاذ {name}</h2>
        <div class="hchips">
          {todayN > 0 && <span class="hc c1"><Icon name="scale" size={17} /><b>{toArDigits(todayN)}</b> جلسة النهارده</span>}
          {missN > 0 && <span class="hc c2"><Icon name="gavel" size={17} /><b>{toArDigits(missN)}</b> مستنية قرارها</span>}
          {waitEdits > 0 && <span class="hc c3"><Icon name="hourglass" size={17} /><b>{toArDigits(waitEdits)}</b> عند المكتب للاعتماد</span>}
          {!todayN && !missN && !waitEdits && <span class="hc c3"><Icon name="circle-check" size={17} />يوم هادي، كله تمام</span>}
        </div>
      </div>
      <div class="qa">
        <button class="btn gold" onClick={() => go('sess')}><Icon name="scale" />القضايا والجلسات</button>
        <button class="btn glass" onClick={() => go('new')}><Icon name="plus" />مصروف</button>
        <button class="btn glass" onClick={() => go('poas')}><Icon name="stamp" />التوكيلات</button>
        <button class="btn glass" onClick={() => go('arch')}><Icon name="archive" />الحفظ</button>
      </div>
    </div>

    {!desk && <IconGrid groups={doors} open={go} red={red} at={3} />}

    <TodayLate mine={mine} cIdx={cIdx} onOpen={onOpenCase} onDecide={setDec} onExp={onExp} go={go} />
    <AttentionStrip tasks={tasks} works={works} papers={papers} cIdx={cIdx} go={go} onOpenCase={onOpenCase} />

    <CheckInCard checks={checks} leaves={leaves} outs={outs} compact todayCourts={todayCourts} />

    <div class="band">
      <div class="m1" onClick={() => go('sess')}><i><Icon name="scale" size={20} /></i><span>جلسات النهارده</span><b class="num">{toArDigits(todayN)}</b><small>{next && next.d > t ? `الجاية ${relDay(next.d, t)}` : todayN ? 'بالتوفيق' : 'مفيش جلسات جاية'}</small></div>
      <div class="m2" onClick={() => go('sess')}><i><Icon name="gavel" size={20} /></i><span>مستنية قرارك</span><b class="num">{toArDigits(missN)}</b><small>جلسة عدّت من غير قرار</small></div>
      <div class="m3" onClick={() => go('cust')}><i><Icon name="wallet" size={20} /></i><span>عهدتك</span><b class="num">{rows ? money(s.bal) : '…'}</b><small>صرفت الشهر ده {money(s.spent)}</small></div>
      <div class="m4" onClick={() => go('sess')}><i><Icon name="folder-open" size={20} /></i><span>قضاياك الشغالة</span><b class="num">{toArDigits(myOpen)}</b><small>{`من ${toArDigits(cases.length)} قضية في المكتب`}</small></div>
    </div>

    <div class="dgrid" style={{ marginTop: 4 }}>
      <div style={{ display: 'grid', gap: 14, minWidth: 0 }}>
        {next ? <NextSession s={next} c={cIdx[next.caseId]} all={allSessions} onOpen={onOpenCase} onExp={onExp} onDecide={setDec} />
          : <div class="card"><b><Icon name="scale" /> الجلسة الجاية</b><div class="mute" style={{ padding: '8px 0' }}>مفيش جلسات جاية متسجلة ليك. تقدر تدوّر على أي قضية في المكتب وتقترح لها جلسة.</div><div class="acts"><button class="btn pri" onClick={() => go('sess')}>القضايا والجلسات</button></div></div>}
        {after.length > 0 && <div class="card">
          <b>بعدها</b>
          {after.map((x) => { const c = cIdx[x.caseId]; return (
            <div key={x.id} class="act" style={{ cursor: 'pointer' }} onClick={() => c && onOpenCase(c.id)}>
              <span style={{ minWidth: 0 }}><b>{x.court}{x.circuit ? ` — دائرة ${x.circuit}` : ''}</b><div class="mute" style={{ fontSize: 13 }}>{caseTitle(c) || x.title} · {idx.ent[c?.cc || x.cc]?.name}</div></span>
              <span class="mute fixed" style={{ fontSize: 13, textAlign: 'end' }}>{relDay(x.d, t)}<br />{fmtDate(x.d)}</span>
            </div>); })}
        </div>}
      </div>
      <div style={{ display: 'grid', gap: 14, minWidth: 0, alignContent: 'start' }}>
        <div class="card">
          <b><Icon name="bell" /> محتاج منك</b>
          {need.length ? <div class="attn need">{need.map(([ac, ic, title, sub, fn]) => <div key={title} class={'a-' + ac} onClick={fn}><i><Icon name={ic} size={21} /></i><span><b>{title}</b><small>{sub}</small></span></div>)}</div>
            : <div class="mute" style={{ padding: '8px 0' }}><Icon name="circle-check" /> مفيش حاجة مستنياك دلوقتي.</div>}
        </div>
        <RejectedCard reqs={reqs} onEdit={onEdit} />
        <LowBalanceCard bal={s.bal} loading={!rows} go={go} pendCust={pendCust} />
        <MonthSummary rows={rows} reqs={reqs} checks={checks} fixes={fixes || []} leaves={leaves} />
      </div>
    </div>

    <div class="dgrid">
      {reqs.length > 0 && <div class="card"><QuickAdd reqs={reqs} onPick={onQuick} /><StatPills s={s} go={go} /></div>}
      <div class="card" style={reqs.length ? undefined : { gridColumn: '1 / -1' }}><div class="row" style={{ justifyContent: 'space-between' }}><b>آخر الطلبات</b><button class="lnk" onClick={() => go('reqs')}>الكل</button></div><Recent reqs={reqs} go={go} n={6} /></div>
    </div>
  </>);
}
