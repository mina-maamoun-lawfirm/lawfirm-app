// The office's papers at the bailiffs' offices (each lawyer sees all of them, and changes only the ones he registered). (announcements and warnings he handed over): he registers each one, picks «معلن» / «إجابة»
// when it comes back and ticks «تم الاستلام». A paper lights up when its session is near, or when it has been out too long.
import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useApp, Icon, Empty, run, useLocal } from '../kit.jsx';
import { fmtDate, today, toArDigits } from '../format.js';
import { loose } from '../../core/lists.js';
import { KINDS, STATUSES, paperLevel, sortPapers, paperTag, bailiffOpts } from '../../core/bailiffs.js';
import { PaperForm } from '../PaperForm.jsx';

const TAG = { late: 'red', red: 'red', amber: 'amber' };
const strip = ({ id, ...doc }) => doc;

export function LawyerBailiffs({ papers = {}, err = '', cases = [] }) {
  const { db, me, user, lists, settings, idx } = useApp();
  const [q, setQ] = useState(''), [show, setShow] = useLocal('lbfShow', 'out');
  const [open, setOpen] = useState(null); // {id} to edit, {kind} for a new one
  const t = today();
  const [lim, setLim] = useState(60);
  const bfo = useMemo(() => bailiffOpts(settings), [settings]);
  const all = useMemo(() => Object.entries(papers).map(([id, p]) => ({ ...p, id })), [papers]);
  const out = all.filter((p) => !p.got).length;
  const rows = useMemo(() => {
    const k = loose(q);
    return sortPapers(all.filter((p) => (show === 'all' || (show === 'out' ? !p.got : !!p.got)) && (!k || loose([idx.ent[p.cc]?.name, p.opp, p.court, p.office, p.no, p.note, idx.hol[p.h]?.name].join(' ')).includes(k))));
  }, [all, q, show, idx]);
  const patch = (p, v) => run(() => db.saveBailiff(p.id, { ...strip(p), ...v, h: me.h }));
  const mine = { h: me.h, by: user.uid };
  return (<>
    {err && <div class="alert red"><Icon name="shield-alert" /><span>مش قادر أقرا ورق المحضرين. غالبًا المكتب لازم ينشر قواعد Firebase الجديدة (ملف firestore.rules).</span></div>}
    <div class="card row" style={{ gap: 8 }}>
      <button class="btn pri fixed" onClick={() => setOpen({ kind: 'case' })}><Icon name="plus" />ورقة جديدة</button>
      <input placeholder="دوّر بالموكل أو الخصم أو المحكمة أو رقم الإعلان" value={q} onInput={(e) => setQ(e.target.value)} style={{ flex: '2 1 200px' }} />
      <div class="seg fixed">
        <button aria-pressed={show === 'out'} onClick={() => setShow('out')}>لسه ما رجعتش{out ? ` (${toArDigits(out)})` : ''}</button>
        <button aria-pressed={show === 'back'} onClick={() => setShow('back')}>رجعت</button>
        <button aria-pressed={show === 'all'} onClick={() => setShow('all')}>الكل</button>
      </div>
    </div>
    {rows.length > 0 && <div class="card">{rows.slice(0, lim).map((p) => { const lv = paperLevel(p, t, bfo); return (
      <div key={p.id} class={'act bfc' + (lv.level ? ' hl-' + lv.level : '')} onClick={() => p.h === me.h && setOpen({ id: p.id })} style={{ cursor: p.h === me.h ? 'pointer' : 'default', alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <span style={{ minWidth: 0, flex: '1 1 220px' }}>
          <span class={'tag ' + (p.kind === 'warn' ? 'amber' : '')}>{KINDS[p.kind]}</span>{' '}<span class="tag">{p.h === me.h ? 'إنت' : idx.hol[p.h]?.name?.split(' ')[0] || '—'}</span>{' '}<b>{idx.ent[p.cc]?.name || '—'}</b>{p.opp ? (p.kind === 'warn' ? ` إنذار إلى ${p.opp}` : ` ضد ${p.opp}`) : ''}<br />
          <small class="mute">{p.court}{p.office ? ` · ${p.office}` : ''}{p.no ? ` · إعلان رقم ${toArDigits(p.no)}` : ''}{` · سلّمته ${fmtDate(p.handed)}`}</small>
          {(p.kind === 'case' && p.session || lv.level) && <small style={{ display: 'block' }}>{p.kind === 'case' && p.session ? `الجلسة ${fmtDate(p.session)}` : ''}{lv.level && <> <span class={'tag ' + TAG[lv.level]}>{paperTag(lv, toArDigits)}</span></>}</small>}
        </span>
        {p.h !== me.h ? <span class="fixed" style={{ display: 'grid', gap: 4, justifyItems: 'end' }}><span class={'tag ' + (p.got ? 'green' : '')}>{p.got ? 'تم الاستلام' : STATUSES[p.status] || 'لسه'}</span></span> :
        <span class="fixed" onClick={(e) => e.stopPropagation()} style={{ display: 'grid', gap: 8, justifyItems: 'end' }}>
          <select value={p.status || ''} onChange={(e) => patch(p, { status: e.target.value })} style={{ width: 'auto', minHeight: 36 }}>
            <option value="">لسه</option>{Object.entries(STATUSES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <label class="row" style={{ gap: 6, flexWrap: 'nowrap', fontSize: 13, whiteSpace: 'nowrap' }}><span>تم الاستلام</span><input type="checkbox" checked={!!p.got} onChange={(e) => patch(p, { got: e.target.checked, gotAt: e.target.checked ? t : '' })} style={{ width: 24, height: 24, minHeight: 0, flex: 'none' }} /></label>
        </span>}
      </div>); })}
      {rows.length > lim && <button class="btn" style={{ marginTop: 8 }} onClick={() => setLim(lim + 80)}>اعرض أكتر ({toArDigits(rows.length - lim)} لسه)</button>}</div>}
    {!rows.length && <Empty>{all.length ? (show === 'out' ? 'مفيش ورق عند المحضرين دلوقتي' : 'مفيش حاجة بالشكل ده') : 'لسه مفيش ورق متسجّل في المكتب. دوس «ورقة جديدة» لما تسلّم إعلان أو إنذار لقلم المحضرين.'}</Empty>}
    {open && <PaperForm {...open} onClose={() => setOpen(null)} bailiffs={papers} lists={lists} settings={settings} cases={cases} db={db} extra={mine} />}
  </>);
}
