import { h } from 'preact';
import { useMemo } from 'preact/hooks';
import { useApp, Icon, Tile, Money } from '../kit.jsx';
import { today, toArDigits, money, timeAgo, thisMonth } from '../format.js';
import { frequentCombos } from '../../core/habits.js';
import { leaveTaken, DEFAULT_WORKDAYS } from '../../core/payroll.js';
import { usePins } from '../Shortcuts.jsx';

export const STATUS = { pending: ['مستني', 'hourglass', '#854f0b', '#faeeda'], approved: ['تم اعتماده', 'check', '#0f6e56', '#e1f5ee'], paid: ['تم صرفها', 'check', '#0f6e56', '#e1f5ee'], rejected: ['تم رفضه', 'x', '#a32d2d', '#fcebeb'] };

export function useLawyerStats({ rows, reqs, leaves }) {
  const { me, settings } = useApp();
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
    const taken = leaveTaken({ year: today().slice(0, 4), leaves: leaves.filter((l) => l.status === 'approved'), workDays: me.workDays || DEFAULT_WORKDAYS, holidays: (settings?.holidays || []).map((x) => x.d) });
    return { bal, got, spent, pend, pendOut: pend.filter((r) => r.type === 'exp').reduce((a, r) => a + (+r.amt || 0), 0), appr, rej, leaveLeft: allow ? Math.max(0, allow - taken) : null };
  }, [rows, reqs, leaves, me, settings?.holidays]);
}

export function StatPills({ s, go }) {
  return (
    <div class="pills">
      <button class="pill am" onClick={() => go('reqs', 'pending')}>{toArDigits(s.pend.length)} مستني</button>
      <button class="pill gr" onClick={() => go('reqs', 'approved')}>{toArDigits(s.appr)} تم اعتمادهم الشهر ده</button>
      {s.rej > 0 && <button class="pill rd" onClick={() => go('reqs', 'rejected')}>{toArDigits(s.rej)} مرفوض</button>}
      {s.leaveLeft != null && <button class="pill" style={{ background: 'var(--card)', border: '1px solid var(--line)' }} onClick={() => go('att')}>إجازاتك {toArDigits(s.leaveLeft)} يوم</button>}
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
