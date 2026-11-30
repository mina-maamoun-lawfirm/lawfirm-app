import { h } from 'preact';
import { useMemo } from 'preact/hooks';
import { useApp, Icon, Tile, Money } from '../kit.jsx';
import { today, toArDigits, money, timeAgo, thisMonth } from '../format.js';
import { frequentCombos } from '../../core/habits.js';
import { leaveTaken, DEFAULT_WORKDAYS } from '../../core/payroll.js';
import { usePins } from '../Shortcuts.jsx';
import { CheckInCard } from './Attendance.jsx';

const DAYS = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
export function greeting() { const hr = new Date().getHours(); return hr < 12 ? 'صباح الخير' : hr < 18 ? 'مساء النور' : 'مساء الخير'; }
export function dateLine() { const d = new Date(); return `${DAYS[d.getDay()]} ${d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' })}`; }
export const STATUS = { pending: ['مستني', 'hourglass', '#854f0b', '#faeeda'], approved: ['تم اعتماده', 'check', '#0f6e56', '#e1f5ee'], paid: ['تم صرفها', 'check', '#0f6e56', '#e1f5ee'], rejected: ['تم رفضه', 'x', '#a32d2d', '#fcebeb'] };

export function useLawyerStats({ rows, reqs, leaves }) {
  const { me } = useApp();
  return useMemo(() => {
    const bal = rows ? rows.reduce((a, r) => a + (+r.i || 0) - (+r.o || 0), 0) : 0;
    const m = thisMonth();
    const got = rows ? rows.filter((r) => r.d.startsWith(m)).reduce((a, r) => a + (+r.i || 0), 0) : 0;
    const spent = rows ? rows.filter((r) => r.d.startsWith(m)).reduce((a, r) => a + (+r.o || 0), 0) : 0;
    const mine = reqs.filter((r) => (r.d || '').startsWith(m) || r.status === 'pending');
    const pend = reqs.filter((r) => r.status === 'pending');
    const appr = mine.filter((r) => r.status === 'approved' || r.status === 'paid').length;
    const rej = reqs.filter((r) => r.status === 'rejected').length;
    const allow = +me.leaveDays || 0;
    const taken = leaveTaken({ year: today().slice(0, 4), leaves: leaves.filter((l) => l.status === 'approved'), workDays: me.workDays || DEFAULT_WORKDAYS });
    return { bal, got, spent, pend, pendOut: pend.filter((r) => r.type === 'exp').reduce((a, r) => a + (+r.amt || 0), 0), appr, rej, leaveLeft: allow ? Math.max(0, allow - taken) : null };
  }, [rows, reqs, leaves, me]);
}

export function BalanceRing({ s, loading }) {
  const base = Math.max(s.got, s.bal + s.spent, 1);
  const pct = loading ? 0 : s.bal < 0 ? 1 : Math.max(0, Math.min(1, s.bal / base));
  const color = s.bal < 0 ? '#e24b4a' : pct < .2 ? '#ef9f27' : '#1d9e75';
  return (
    <div class="ring" style={{ '--deg': `${Math.round(pct * 360)}deg`, '--ring': color }}>
      <div><small>رصيد عهدتك</small><b class="num" style={{ color: s.bal < 0 ? '#c0392b' : undefined }}>{loading ? '…' : money(s.bal)}</b><small>صرفت الشهر ده {money(s.spent)}</small></div>
    </div>
  );
}

export function StatPills({ s, go }) {
  return (
    <div class="pills">
      <button class="pill am" onClick={() => go('reqs', 'pending')}>{toArDigits(s.pend.length)} مستني</button>
      <button class="pill gr" onClick={() => go('reqs', 'approved')}>{toArDigits(s.appr)} تم اعتمادهم الشهر ده</button>
      {s.rej > 0 && <button class="pill rd" onClick={() => go('reqs', 'rejected')}>{toArDigits(s.rej)} مرفوض</button>}
      {s.leaveLeft != null && <button class="pill" style={{ background: 'var(--card)', border: '1px solid var(--line)' }} onClick={() => go('me')}>إجازاتك {toArDigits(s.leaveLeft)} يوم</button>}
    </div>
  );
}

export function QuickAdd({ reqs, onPick }) {
  const { user, idx } = useApp();
  const [pins] = usePins('lf.pins.' + user.uid);
  const combos = useMemo(() => frequentCombos(reqs.filter((r) => r.type === 'exp' && r.status !== 'rejected'), { pins, today: today(), limit: 6 }), [reqs, pins]);
  if (!combos.length) return null;
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <b>سجّل بسرعة</b>
      <div class="qk">{combos.map((c) => { const a = idx.ana[c.ana]; return <button key={c.key} onClick={() => onPick(c)}><Tile icon={a?.icon} color={a?.color} size={24} /><span>{a?.name}{c.amt ? <> <b>{money(c.amt)}</b></> : ''}</span></button>; })}</div>
    </div>
  );
}

export function Recent({ reqs, go, n = 5 }) {
  const { idx } = useApp();
  const list = [...reqs].sort((a, b) => (b.upd || b.ts || 0) - (a.upd || a.ts || 0)).slice(0, n);
  if (!list.length) return <div class="mute" style={{ textAlign: 'center', padding: 12 }}>لسه ماسجلتش حاجة. أول مصروف هيظهر هنا.</div>;
  return (
    <div>
      {list.map((r) => { const [l, ic, c, bg] = STATUS[r.status] || STATUS.pending; const a = idx.ana[r.ana]; const who = r.type === 'cust' ? 'طلب عهدة' : `${a?.name || ''} · ${idx.ent[r.cc]?.type === 'office' ? 'المكتب' : idx.ent[r.cc]?.name || ''}`; return (
        <div class="act" key={r.id} onClick={() => go('reqs')} style={{ cursor: 'pointer' }}>
          <span class="row" style={{ gap: 10, flexWrap: 'nowrap', minWidth: 0 }}>{r.type === 'cust' ? <Tile icon="wallet" color="#534ab7" size={30} /> : <Tile icon={a?.icon} color={a?.color} size={30} />}
            <span style={{ minWidth: 0 }}><span style={{ display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{who}</span><small class="mute">{timeAgo(r.upd || r.ts)}</small></span></span>
          <span class="row fixed" style={{ gap: 6 }}><b class="num">{money(r.amt)}</b><span class="st-ic" style={{ background: bg, color: c }} title={l}><Icon name={ic} /></span></span>
        </div>); })}
    </div>
  );
}

/** Phone home (design C). */
export function LawyerHome({ rows, reqs, checks, leaves, outs, go, onQuick, extras, todayCourts }) {
  const { me } = useApp();
  const s = useLawyerStats({ rows, reqs, leaves });
  return (<>
    <div class="lh-top">
      <div><small class="lh-k">{greeting()} · {dateLine()}</small><div class="lh-name">{me.name}</div></div>
      <button class="lh-av" style={{ cursor: 'pointer' }} onClick={() => go('me')}>{(me.name || '؟').trim()[0]}</button>
    </div>
    <div class="body page-in">
      <CheckInCard checks={checks} leaves={leaves} outs={outs} todayCourts={todayCourts} />
      {extras}
      <div class="card ring-card">
        <BalanceRing s={s} loading={!rows} />
        {s.pendOut > 0 && <div class="mute" style={{ textAlign: 'center', fontSize: 13, marginTop: 6 }}>بعد اعتماد اللي مستني ({money(s.pendOut)}) هيبقى {money(s.bal - s.pendOut)}</div>}
        <StatPills s={s} go={go} />
      </div>
      <QuickAdd reqs={reqs} onPick={onQuick} />
      <div class="card"><div class="row" style={{ justifyContent: 'space-between' }}><b>آخر الطلبات</b><button class="lnk" onClick={() => go('reqs')}>الكل</button></div><Recent reqs={reqs} go={go} /></div>
    </div>
  </>);
}
