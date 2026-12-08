// Lawyer: search the office archive, add/edit files (office approves), see files out with him, and look up / add / edit powers of attorney.
import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useApp, Icon, toast } from '../kit.jsx';
import { toArDigits, today, fmtDate } from '../format.js';
import { overdueOut, boxStats } from '../../core/archive.js';
import { ArchiveModal, ArchiveTable, PoaTable, PoaModal, archSettings, entName } from '../ArchiveParts.jsx';

export function LawyerArchive({ archive }) {
  const { idx, me, user, db, lists, settings } = useApp();
  const [q, setQ] = useState(''); const [open, setOpen] = useState(null); const [atype, setAtype] = useState('case');
  const A = archSettings(settings);
  const mine = archive.filter((f) => f.status === 'خرج مؤقتا' && f.toH === me.h);
  const late = overdueOut(mine, A.outDays, today());
  const req = archive.filter((f) => f.pending && f.reqH === me.h && !f.editOf);
  const reqEdits = archive.filter((f) => f.pending && f.reqH === me.h && f.editOf);
  const boxes = useMemo(() => boxStats([...new Set([...archive.map((f) => f.box).filter(Boolean), ...(lists.entities || []).filter((e) => e.arch).map((e) => e.name)])].map((name) => ({ name })), archive), [archive, lists]);
  const ents = (lists.entities || []).filter((e) => !e.off);
  const openFile = (f) => { if (f.pending && f.by !== user.uid) return toast('الملف ده مستني اعتماد المكتب'); setOpen(f); };
  return (<>
    <div class="row" style={{ gap: 8 }}>
      <input value={q} onInput={(e) => setQ(e.target.value)} placeholder={atype === 'work' ? 'دوّر بالموكل أو الجهة أو نوع العمل أو الموضوع' : 'دوّر في الحفظ بالموكل أو الخصم أو رقم الدعوى أو الموضوع'} style={{ flex: 1, minWidth: 220 }} />
      <button class="btn pri fixed" onClick={() => setOpen({})}><Icon name="plus" />ملف حفظ جديد</button>
    </div>
    <div class="seg" style={{ marginBottom: 8 }}>
      <button type="button" aria-pressed={atype === 'case'} onClick={() => setAtype('case')}>حفظ القضايا</button>
      <button type="button" aria-pressed={atype === 'work'} onClick={() => setAtype('work')}>الأعمال الإدارية</button>
    </div>
    {mine.length > 0 && <div class={'card'} style={{ border: late.length ? '2px solid #e24b4a' : '1px solid var(--line)' }}>
      <b><Icon name="folder-output" /> ملفات معاك من الحفظ ({toArDigits(mine.length)})</b>
      {late.length > 0 && <div class="bad" style={{ fontSize: 13 }}>رجّع الملفات اللي عدّى عليها أكتر من {toArDigits(A.outDays)} يوم</div>}
      {mine.map((f) => <div key={f.id} class="act"><span>{entName(idx, f)} · {f.caseNo}{f.year ? ' / ' + f.year : ''} · {f.box} رقم {toArDigits(f.no)}</span><small class={late.includes(f) ? 'bad' : 'mute'}>من {fmtDate(f.moveDate)}</small></div>)}
    </div>}
    {(req.length > 0 || reqEdits.length > 0) && <div class="card"><b><Icon name="inbox" /> مستني اعتماد المكتب ({toArDigits(req.length + reqEdits.length)})</b>{[...req, ...reqEdits].map((f) => <div key={f.id} class="act"><span>{entName(idx, f)} · {f.caseNo}{f.year ? ' / ' + f.year : ''} · {f.box}</span><span class="tag amber">{f.editOf ? 'تعديل' : 'جديد'}</span></div>)}</div>}
    <ArchiveTable files={archive.filter((f) => !f.pending && (atype === 'work' ? f.type === 'عمل إداري' : f.type !== 'عمل إداري'))} idx={idx} q={q} kind={atype} limit={q ? 200 : 30} onOpen={openFile} />
    {open && <ArchiveModal f0={open.id ? open : null} files={archive} boxes={boxes} entities={ents} settings={settings} db={db} by={user.uid} reqH={me.h} idx={idx} mode="request" onClose={() => setOpen(null)} />}
  </>);
}

export function LawyerPoas({ poas, cases }) {
  const { idx, me, db, user, lists, settings } = useApp();
  const [q, setQ] = useState(''), [open, setOpen] = useState(null);
  const list = poas.filter((p) => !p.pending || p.reqH === me.h);
  const openPoa = (p) => { if (p.pending && p.by !== user.uid) return toast('التوكيل ده مستني اعتماد المكتب'); setOpen(p); };
  return (<>
    <div class="row" style={{ gap: 8 }}>
      <input value={q} onInput={(e) => setQ(e.target.value)} placeholder="دوّر بالموكل أو رقم التوكيل أو الرقم الداخلي" style={{ flex: 1, minWidth: 220 }} />
      <button class="btn pri fixed" onClick={() => setOpen({})}><Icon name="plus" />توكيل جديد</button>
    </div>
    <div class="mute" style={{ fontSize: 13 }}>دوس على أي توكيل علشان تعدّله (التعديل بيروح للمكتب للاعتماد)، أو على زرار النسخ علشان تاخد صيغته جاهزة للصحيفة.</div>
    <PoaTable poas={list} idx={idx} q={q} onOpen={openPoa} />
    {open && <PoaModal p0={open.id ? open : null} poas={poas} entities={lists.entities.filter((e) => !e.off)} cases={cases} settings={settings} db={db} by={user.uid} reqH={me.h} mode="request" onClose={() => setOpen(null)} />}
  </>);
}
