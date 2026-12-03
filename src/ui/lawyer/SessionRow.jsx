// One session as a row: where, which case, what's required for it, and the buttons that fit its moment.
import { h } from 'preact';
import { CaseLink } from '../caseLink.jsx';
import { useApp } from '../kit.jsx';
import { fmtDate, today } from '../format.js';
import { caseTitle } from '../../core/cases.js';
import { SessionInfo } from '../SessionInfo.jsx';

export const DAYS = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
export const dayName = (d) => DAYS[new Date(d + 'T12:00:00Z').getUTCDay()];

export function SessionRow({ s, cIdx, onDec, onExp, onOpen, showDate }) {
  const { idx, me } = useApp();
  const own = s.h === me?.h;
  const c = cIdx[s.caseId];
  const t = today();
  return (
    <div class="act" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
      <div style={{ minWidth: 0, flex: '1 1 220px' }}>
        <b>{s.court}{s.circuit ? ` — دائرة ${s.circuit}` : ''}</b> <span class="tag" style={own ? { background: 'var(--p)', color: 'var(--p-ink)' } : { background: (idx.hol[s.h]?.color || '#64748b') + '22', color: idx.hol[s.h]?.color }}>{own ? 'إنت' : idx.hol[s.h]?.name?.split(' ')[0] || 'من غير محامي'}</span>
        <div><CaseLink id={c?.id} strong={false}>{caseTitle(c) || s.title}</CaseLink> · {idx.ent[c?.cc || s.cc]?.name}{c?.opponent ? <span class="mute"> ضد {c.opponent}</span> : ''}</div>
        {showDate && <small class="mute">{dayName(s.d)} {fmtDate(s.d)}</small>}
        {s.moved?.from && s.status !== 'done' && <small class="mute" style={{ display: 'block' }}>اتأجّلت من {fmtDate(s.moved.from)}{s.moved.why ? ` — ${s.moved.why}` : ''}</small>}
        {s.status === 'done' && <small class="mute" style={{ display: 'block' }}>القرار: {s.decision}{s.note ? ` — ${s.note}` : ''}{s.next ? ` · الجاية ${fmtDate(s.next)}` : ''}</small>}
        <SessionInfo s={s} />
      </div>
      <span class="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
        {s.pd && <span class="tag amber">القرار مستني اعتماد المكتب</span>}
        {onDec && s.d <= t && !s.pd && <button class={'btn sm' + (s.status === 'done' ? '' : ' pri')} onClick={() => onDec(s)}>{s.status === 'done' ? 'تعديل القرار' : 'سجّل القرار'}</button>}
        {onExp && own && s.d === t && <button class="btn sm" onClick={() => onExp(s)}>مصروف للجلسة</button>}
        {onOpen && c && <button class="btn sm" onClick={() => onOpen(c.id)}>الملف</button>}
      </span>
    </div>
  );
}
