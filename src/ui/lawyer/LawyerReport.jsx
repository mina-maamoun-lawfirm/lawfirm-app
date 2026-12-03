// A lawyer's work report for a month: sessions and their decisions, administrative works, money, attendance.
// The lawyer sees his own; the office opens any lawyer's from «توزيع القضايا». Both draw the same view.
import { h } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { useApp, Icon, Money, Modal } from '../kit.jsx';
import { today, toArDigits, ymLabel, thisMonth } from '../format.js';
import { DEFAULT_WORKDAYS } from '../../core/payroll.js';
import { lawyerReport, prevMonth } from '../../core/lawyerWork.js';

const Stat = ({ n, label, tone, children }) => <div class={'stat' + (tone && n ? ' ' + tone : '') + (n ? '' : ' zero')}><b class="num">{children ?? toArDigits(n)}</b><small>{label}</small></div>;

export function ReportView({ h: who, data, person }) {
  const { settings } = useApp();
  const t = today();
  const [ym, setYm] = useState(thisMonth());
  const r = useMemo(() => lawyerReport({ h: who, ym, today: t, cases: data.cases, sessions: data.sessions, reqs: data.reqs, rows: data.rows || [], checks: data.checks, fixes: data.fixes, leaves: data.leaves,
    workDays: person?.workDays || DEFAULT_WORKDAYS, holidays: (settings?.holidays || []).map((x) => x.d) }), [who, ym, t, data, person, settings?.holidays]);
  const months = [thisMonth(), prevMonth(thisMonth())];
  return (<>
    <div class="seg" style={{ alignSelf: 'start' }}>{months.map((m, i) => <button key={m} aria-pressed={ym === m} onClick={() => setYm(m)}>{i === 0 ? 'الشهر ده' : 'الشهر اللي فات'} · {ymLabel(m)}</button>)}</div>
    <section class="card"><h3><Icon name="scale" />الجلسات</h3>
      <div class="stats"><Stat n={r.sessions.total} label="جلسات في الشهر" /><Stat n={r.sessions.done} label="اتسجّل قرارها" /><Stat n={r.sessions.missing} label="من غير قرار" tone="red" /><Stat n={r.sessions.upcoming} label="لسه جاية" /></div>
      {r.sessions.decisions.length > 0 && <div class="tags" style={{ marginTop: 8 }}>{r.sessions.decisions.map((d) => <span key={d.name} class="tag">{d.name} · {toArDigits(d.n)}</span>)}</div>}
    </section>
    <section class="card"><h3><Icon name="landmark" />الأعمال الإدارية</h3>
      <div class="stats"><Stat n={r.works.opened} label="اتفتحت في الشهر" /><Stat n={r.works.finished} label="خلصت في الشهر" /><Stat n={r.works.follows} label="متابعات عملها" /><Stat n={r.works.open} label="مفتوحة دلوقتي" /><Stat n={r.works.late} label="متأخرة دلوقتي" tone="red" /><Stat n={r.works.waiting} label="مستنية اعتماد المكتب" /></div>
    </section>
    <section class="card"><h3><Icon name="wallet" />المصاريف والعهدة</h3>
      <div class="stats"><Stat n={r.money.got} label="عهدة استلمها"><Money v={r.money.got} /></Stat><Stat n={r.money.spent} label="صرف"><Money v={r.money.spent} /></Stat><Stat n={r.money.ok} label="مصروفات اتعتمدت" /><Stat n={r.money.rej} label="اترفضت" tone="red" /><Stat n={r.money.wait} label="مستنية" />{r.money.rate != null && <Stat n={r.money.rate} label="نسبة الاعتماد">{toArDigits(r.money.rate)}٪</Stat>}</div>
    </section>
    <section class="card"><h3><Icon name="calendar-days" />الحضور والإجازات</h3>
      <div class="stats"><Stat n={r.attendance.present} label="أيام حضور" /><Stat n={r.attendance.leave} label="إجازات" /><Stat n={r.attendance.holiday} label="إجازات رسمية" /><Stat n={r.attendance.absent + r.attendance.missing} label="غياب أو من غير تسجيل" tone="red" /></div>
    </section>
  </>);
}

/** The lawyer's own report: his data is already loaded by his app. */
export function MyReport({ data }) {
  const { me } = useApp();
  return <ReportView h={me.h} data={data} person={me} />;
}

/** The office opens one lawyer's report: his attendance, ledger and requests are read for him. */
export function LawyerReportModal({ lawyer, cases, sessions, onClose }) {
  const { db, idx } = useApp();
  const [d, setD] = useState({ rows: null, reqs: [], checks: [], fixes: [], leaves: [] });
  useEffect(() => {
    const set = (k) => (v) => setD((x) => ({ ...x, [k]: v }));
    const offs = [db.watchStatement(lawyer, set('rows'), () => set('rows')([])), db.watchRequests(set('reqs'), () => {}, { h: lawyer }), db.watchChecks(set('checks'), () => {}, { h: lawyer }),
      db.watchFixes(set('fixes'), () => {}, { h: lawyer }), db.watchLeaves(set('leaves'), () => {}, { h: lawyer })];
    return () => offs.forEach((f) => f());
  }, [lawyer]);
  const data = useMemo(() => ({ ...d, rows: d.rows || [], cases, sessions }), [d, cases, sessions]);
  return (
    <Modal title={`تقرير ${idx.hol[lawyer]?.name || ''}`} onClose={onClose} wide>
      <div class="form">{d.rows ? <ReportView h={lawyer} data={data} person={idx.hol[lawyer]} /> : <div class="mute">بيجمّع البيانات…</div>}</div>
    </Modal>
  );
}
