// The court roll for a day (tomorrow by default), grouped by court and circuit, with what each session needs.
// Shared as a WhatsApp message or printed, so the lawyer (or a colleague covering) goes to court with it.
import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useApp, Icon, toast } from '../kit.jsx';
import { fmtDate, today, toArDigits, esc } from '../format.js';
import { addDays, caseTitle } from '../../core/cases.js';
import { rollGroups, rollText } from '../../core/lawyerSessions.js';
import { htmlToPdf, openExternal, isAndroid } from '../platform.js';
import { dayName } from './SessionRow.jsx';

export function TomorrowRoll({ mine, all, cIdx, onOpen }) {
  const { idx, settings, me } = useApp();
  const t = today();
  const [off, setOff] = useState(1), [scope, setScope] = useState('mine');
  const d = addDays(t, off);
  const items = useMemo(() => (scope === 'mine' ? mine : all).filter((s) => s.d === d), [mine, all, scope, d]);
  const groups = useMemo(() => rollGroups(items, cIdx, caseTitle), [items, cIdx]);
  const head = `${off === 0 ? 'النهارده — ' : off === 1 ? 'بكرة — ' : ''}${dayName(d)} ${fmtDate(d)}`;
  const line = ({ s, c }) => {
    const client = idx.ent[c?.cc || s.cc]?.name || '';
    const who = scope === 'all' && s.h !== me.h ? ` (${idx.hol[s.h]?.name?.split(' ')[0] || ''})` : '';
    return `${caseTitle(c) || s.title}${client ? ` — ${client}` : ''}${c?.opponent ? ` ضد ${c.opponent}` : ''}${who}${s.need ? `\n   المطلوب: ${s.need}` : ''}`;
  };
  const text = () => rollText(`رول جلسات ${head}${settings.office?.name ? ` — ${settings.office.name}` : ''}`, groups, line);
  const wa = () => {
    const t_ = text(), u = encodeURIComponent(t_);
    if (u.length > 6000) { try { navigator.clipboard.writeText(t_); toast('الرول طويل، اتنسخ: الصقه في واتساب'); } catch { toast('الرول طويل على واتساب'); } return; }
    openExternal(isAndroid ? `https://api.whatsapp.com/send?text=${u}` : `whatsapp://send?text=${u}`);
  };
  const print = () => {
    const html = `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><style>body{font-family:Tahoma,Arial;padding:24px;font-size:13px}h1{font-size:18px;margin:0 0 4px}h2{font-size:15px;margin:16px 0 6px;background:#eee;padding:6px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:5px 7px;text-align:right;vertical-align:top}th{background:#f3f3f3}</style></head><body>
      <h1>${esc(settings.office?.name || '')} — رول جلسات ${esc(head)}</h1>
      ${groups.map((g) => `<h2>${esc(g.court || '—')}${g.circuit ? ` — دائرة ${esc(g.circuit)}` : ''}</h2><table><tr><th>م</th><th>الدعوى</th><th>الموكل</th><th>الخصم</th><th>المحامي</th><th>المطلوب</th><th>القرار</th></tr>${g.items.map(({ s, c }, i) => `<tr><td>${i + 1}</td><td>${esc(caseTitle(c) || s.title)}</td><td>${esc(idx.ent[c?.cc || s.cc]?.name || '')}</td><td>${esc(c?.opponent || '')}</td><td>${esc(idx.hol[s.h]?.name || '')}</td><td>${esc(s.need || '')}</td><td style="width:22%"></td></tr>`).join('')}</table>`).join('')}
    </body></html>`;
    return htmlToPdf(html, `رول جلسات ${d}.pdf`, { sub: 'رول الجلسات' });
  };
  return (
    <div class="card" style={{ display: 'grid', gap: 8 }}>
      <div class="row" style={{ justifyContent: 'space-between', gap: 8 }}>
        <b><Icon name="clipboard-list" /> رول {off === 0 ? 'النهارده' : off === 1 ? 'بكرة' : 'بعد بكرة'} <small class="mute">{dayName(d)} {fmtDate(d)}</small></b>
        <span class="row" style={{ gap: 6 }}>
          <span class="seg">{[[0, 'النهارده'], [1, 'بكرة'], [2, 'بعد بكرة']].map(([n, l]) => <button key={n} aria-pressed={off === n} onClick={() => setOff(n)}>{l}</button>)}</span>
          <span class="seg"><button aria-pressed={scope === 'mine'} onClick={() => setScope('mine')}>جلساتي</button><button aria-pressed={scope === 'all'} onClick={() => setScope('all')}>المكتب</button></span>
        </span>
      </div>
      {!items.length && <div class="mute" style={{ padding: 6 }}>مفيش جلسات {off === 0 ? 'النهارده' : off === 1 ? 'بكرة' : 'بعد بكرة'}.</div>}
      {groups.map((g) => <div key={g.court + g.circuit}>
        <div style={{ background: 'var(--soft)', borderRadius: 8, padding: '4px 10px' }}><b>{g.court || '—'}</b>{g.circuit ? ` — دائرة ${g.circuit}` : ''}</div>
        {g.items.map(({ s, c }, i) => <div key={s.id} class="act" style={{ alignItems: 'flex-start', cursor: c && onOpen ? 'pointer' : undefined }} onClick={() => c && onOpen?.(c.id)}>
          <span style={{ minWidth: 0 }}>
            <b>{toArDigits(i + 1)}) {caseTitle(c) || s.title}</b>
            <div class="mute" style={{ fontSize: 13 }}>{idx.ent[c?.cc || s.cc]?.name}{c?.opponent ? ` ضد ${c.opponent}` : ''}{scope === 'all' && s.h !== me.h ? ` · ${idx.hol[s.h]?.name?.split(' ')[0] || ''}` : ''}</div>
            {s.need ? <span class="tag amber" style={{ whiteSpace: 'normal' }}>المطلوب: {s.need}</span> : <small class="mute">مفيش مطلوب متسجّل</small>}
          </span>
        </div>)}
      </div>)}
      {items.length > 0 && <div class="row" style={{ gap: 6 }}><button class="btn sm" onClick={wa}><Icon name="message-circle" size={16} />ابعته واتساب</button><button class="btn sm" onClick={print}><Icon name="printer" size={16} />اطبع / PDF</button></div>}
    </div>
  );
}
