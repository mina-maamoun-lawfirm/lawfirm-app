// Lawyer: search the office archive, see files out with him, and look up / add powers of attorney.
import { h } from 'preact';
import { useState } from 'preact/hooks';
import { useApp, Icon } from '../kit.jsx';
import { toArDigits, today, fmtDate } from '../format.js';
import { overdueOut } from '../../core/archive.js';
import { ArchiveTable, PoaTable, PoaModal, archSettings, entName } from '../ArchiveParts.jsx';

export function LawyerArchive({ archive }) {
  const { idx, me, settings } = useApp();
  const [q, setQ] = useState('');
  const A = archSettings(settings);
  const mine = archive.filter((f) => f.status === 'خرج مؤقتا' && f.toH === me.h);
  const late = overdueOut(mine, A.outDays, today());
  const req = archive.filter((f) => f.pending && f.reqH === me.h);
  return (<>
    {mine.length > 0 && <div class={'card'} style={{ border: late.length ? '2px solid #e24b4a' : '1px solid var(--line)' }}>
      <b><Icon name="folder-output" /> ملفات معاك من الحفظ ({toArDigits(mine.length)})</b>
      {late.length > 0 && <div class="bad" style={{ fontSize: 13 }}>رجّع الملفات اللي عدّى عليها أكتر من {toArDigits(A.outDays)} يوم</div>}
      {mine.map((f) => <div key={f.id} class="act"><span>{entName(idx, f)} · {f.caseNo}{f.year ? ' / ' + f.year : ''} · {f.box} رقم {toArDigits(f.no)}</span><small class={late.includes(f) ? 'bad' : 'mute'}>من {fmtDate(f.moveDate)}</small></div>)}
    </div>}
    {req.length > 0 && <div class="card"><b><Icon name="inbox" /> طلبات حفظ بعتها ({toArDigits(req.length)})</b>{req.map((f) => <div key={f.id} class="act"><span>{entName(idx, f)} · {f.caseNo}{f.year ? ' / ' + f.year : ''} · {f.box}</span><span class="tag amber">مستني اعتماد</span></div>)}</div>}
    <input value={q} onInput={(e) => setQ(e.target.value)} placeholder="دوّر في الحفظ بالموكل أو الخصم أو رقم الدعوى أو الموضوع" />
    <ArchiveTable files={archive.filter((f) => !f.pending)} idx={idx} q={q} limit={q ? 200 : 30} />
  </>);
}

export function LawyerPoas({ poas, cases }) {
  const { idx, me, db, user, lists, settings } = useApp();
  const [q, setQ] = useState(''), [all, setAll] = useState(false), [open, setOpen] = useState(false);
  const myCc = new Set(cases.map((c) => c.cc));
  const list = poas.filter((p) => (all ? true : (p.ccs || []).some((c) => myCc.has(c))) && (!p.pending || p.reqH === me.h));
  return (<>
    <div class="row" style={{ gap: 8 }}>
      <input value={q} onInput={(e) => setQ(e.target.value)} placeholder="دوّر بالموكل أو رقم التوكيل أو الرقم الداخلي" style={{ flex: 1, minWidth: 220 }} />
      <div class="seg fixed"><button aria-pressed={!all} onClick={() => setAll(false)}>موكلين قضاياي</button><button aria-pressed={all} onClick={() => setAll(true)}>الكل</button></div>
      <button class="btn pri fixed" onClick={() => setOpen(true)}><Icon name="plus" />توكيل جديد</button>
    </div>
    <div class="mute" style={{ fontSize: 13 }}>دوس على زرار النسخ علشان تاخد صيغة التوكيل جاهزة للصحيفة.</div>
    <PoaTable poas={list} idx={idx} q={q} />
    {open && <PoaModal p0={null} poas={poas} entities={lists.entities.filter((e) => !e.off)} cases={cases} settings={settings} db={db} by={user.uid} reqH={me.h} mode="request" onClose={() => setOpen(false)} />}
  </>);
}
