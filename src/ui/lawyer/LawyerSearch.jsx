// The lawyer's search: one bar on top of every screen (Ctrl+K on a computer) that looks in cases and administrative works,
// clients (with their phones), powers of attorney and archive files. A tap opens the case file, or a small card for the rest.
import { h } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useApp, Icon, Modal } from '../kit.jsx';
import { toArDigits, fmtDate } from '../format.js';
import { openExternal } from '../platform.js';
import { searchAll, phoneDigits } from '../../core/search.js';
import { caseTitle, caseStatus, CASE_STATUS } from '../../core/cases.js';
import { poaText, poaTitle } from '../../core/archive.js';
import { inoLabel } from '../../core/works.js';

const ICON = { work: 'landmark', case: 'scale', client: 'user-round', poa: 'stamp', archive: 'archive' };

/** The numbers typed for a client: «0100…» or two numbers separated by «/», a comma… */
export const phonesOf = (s) => String(s || '').split(/[\/،,؛;\n]+/).map((x) => x.trim()).filter((x) => phoneDigits(x).length >= 6);
/** Egyptian numbers go to WhatsApp as 20xxxxxxxxxx. */
export const waLink = (p) => { const d = phoneDigits(p); return `https://wa.me/${d.startsWith('0') ? '2' + d : d}`; };

/** The bar itself: a button that opens the palette. */
export function SearchTrigger({ onOpen, desk }) {
  return desk
    ? <button class="tn-search" aria-label="بحث" onClick={onOpen}><Icon name="search" size={18} /><span>ابحث: قضية، موكل، تليفون، توكيل…</span><kbd>Ctrl K</kbd></button>
    : <button class="msb-in" aria-label="بحث" onClick={onOpen}><Icon name="search" size={18} /><span>ابحث عن قضية أو موكل أو رقم تليفون</span></button>;
}

export function SearchPalette({ data, pages = [], onCase, onClient, onPoa, onFile, go, onClose }) {
  const { lists } = useApp();
  const [q, setQ] = useState(''), [sel, setSel] = useState(0), [more, setMore] = useState({});
  const input = useRef(null);
  useEffect(() => { input.current?.focus(); }, []);
  const groups = useMemo(() => searchAll(q, { entities: lists.entities, cases: data.cases, poas: data.poas, archive: data.archive, phones: data.phones }, 60), [q, lists, data]);
  const flat = useMemo(() => {
    if (!q.trim()) return pages.map(([key, label, icon]) => ({ g: 'اذهب إلى', kind: 'page', id: key, title: label, icon }));
    return groups.flatMap((g) => g.items.slice(0, more[g.g] ? 60 : 6).map((it) => ({ g: g.label, gk: g.g, ...it, icon: ICON[it.kind] })));
  }, [groups, q, pages, more]);
  useEffect(() => setSel(0), [q]);
  const open = (r) => {
    if (!r) return;
    onClose();
    if (r.kind === 'page') go(r.id);
    else if (r.kind === 'case' || r.kind === 'work') onCase(r.id);
    else if (r.kind === 'client') onClient(r.id);
    else if (r.kind === 'poa') onPoa(r.id);
    else if (r.kind === 'archive') onFile(r.id);
  };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(flat.length - 1, s + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
    else if (e.key === 'Enter') open(flat[sel]);
    else if (e.key === 'Escape') onClose();
  };
  let lastG = '';
  return (
    <div class="ov" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="md pal" onKeyDown={onKey} role="dialog" aria-label="بحث">
        <div class="pal-in"><Icon name="search" size={22} /><input ref={input} value={q} onInput={(e) => setQ(e.target.value)} placeholder="قضية، موكل، رقم تليفون، توكيل، ملف حفظ…" inputMode="search" /><button class="lnk" aria-label="قفل" onClick={onClose} style={{ fontSize: 13 }}>إغلاق</button></div>
        <div class="pal-list">
          {q.trim() && flat.length === 0 && <div class="empty">مفيش نتيجة لـ«{q}»</div>}
          {flat.map((r, i) => { const head = r.g !== lastG; lastG = r.g; const g = groups.find((x) => x.g === r.gk); return <div key={r.kind + r.id}>
            {head && <div class="pal-g">{r.g}{g && g.total > g.items.length ? ` (${toArDigits(g.total)})` : ''}</div>}
            <button class={'pal-r' + (i === sel ? ' on' : '')} onMouseEnter={() => setSel(i)} onClick={() => open(r)}>
              <span class="pal-i"><Icon name={r.icon} size={18} /></span>
              <span class="pal-t"><b>{r.title}</b>{r.sub ? <small>{r.sub}</small> : null}</span>
            </button>
            {g && g.total > g.items.length && !more[g.g] && flat[i + 1]?.g !== r.g && <button class="lnk" style={{ margin: '2px 10px 6px', fontSize: 13 }} onClick={() => setMore({ ...more, [g.g]: true })}>اعرض كل النتائج ({toArDigits(g.total)})</button>}
          </div>; })}
        </div>
        <div class="pal-f">{flat.length ? `${toArDigits(flat.length)} نتيجة` : ''}<span class="kbd-hint">{flat.length ? ' · ' : ''}↑↓ تنقّل · Enter فتح · Esc قفل</span></div>
      </div>
    </div>
  );
}

/** A client: his phones (call / WhatsApp) and his cases and works. */
export function ClientCard({ id, data, onCase, onClose, onEdit }) {
  const { idx } = useApp();
  const e = idx.ent[id];
  const nums = phonesOf(data.phones[id]);
  const list = data.cases.filter((c) => c.cc === id && (!c.pending || c.by));
  const bySess = useMemo(() => { const m = {}; for (const s of data.sessions) (m[s.caseId] ||= []).push(s); return m; }, [data.sessions]);
  const files = data.archive.filter((f) => f.cc === id && !f.pending).length;
  const poas = data.poas.filter((p) => (p.ccs || []).includes(id) && !p.pending).length;
  return (
    <Modal title={e?.name || 'موكل'} onClose={onClose} wide>
      <div class="form">
        <section class="card" style={{ display: 'grid', gap: 6 }}>
          <div class="f2" style={{ fontSize: 15 }}>
            <div><span class="mute">الاسم: </span><b>{e?.name}</b></div>
            <div><span class="mute">النوع: </span>{e?.type === 'company' ? 'شركة' : 'شخص'}</div>
            {e?.note && <div><span class="mute">ملاحظات: </span>{e.note}</div>}
          </div>
          {onEdit && <div class="row" style={{ gap: 6, justifyContent: 'flex-start' }}>
            <button class="btn sm pri" onClick={() => onEdit(id)}><Icon name="pencil" size={15} />اقترح تعديل البيانات</button>
            <small class="mute">التعديل بيتبعت للمكتب يعتمده، والمسح من المكتب بس.</small>
          </div>}
        </section>
        {nums.length ? nums.map((n) => <div key={n} class="act" style={{ flexWrap: 'wrap' }}>
          <b class="num" dir="ltr" style={{ fontSize: 18 }}>{n}</b>
          <span class="row" style={{ gap: 6 }}><a class="btn sm pri" href={`tel:${phoneDigits(n)}`}><Icon name="phone" size={16} />اتصل</a><button class="btn sm" onClick={() => openExternal(waLink(n))}><Icon name="message-circle" size={16} />واتساب</button><button class="btn sm" onClick={() => { try { navigator.clipboard.writeText(n); } catch { /* ignore */ } }}>انسخ</button></span>
        </div>) : <div class="mute">{e?.type === 'company' ? 'الشركات مالهاش رقم تليفون في البرنامج.' : 'مفيش رقم تليفون متسجل للموكل ده.'}</div>}
        <div class="tags">{e?.type === 'company' && <span class="tag">شركة</span>}{files > 0 && <span class="tag">{toArDigits(files)} ملف في الحفظ</span>}{poas > 0 && <span class="tag">{toArDigits(poas)} توكيل</span>}</div>
        <section class="card"><h3><Icon name="folder-open" />قضاياه وأعماله ({toArDigits(list.length)})</h3>
          {!list.length && <div class="mute">مفيش قضايا ولا أعمال متسجلة.</div>}
          {list.slice(0, 40).map((c) => <div key={c.id} class="act click" style={{ cursor: 'pointer' }} onClick={() => { onClose(); onCase(c.id); }}>
            <span style={{ minWidth: 0 }}><b>{caseTitle(c)}</b>{c.work && inoLabel(c) ? <small class="mute"> · {toArDigits(inoLabel(c))}</small> : null}<div class="mute" style={{ fontSize: 13 }}>{c.court}{!c.work && c.opponent ? ` · ضد ${c.opponent}` : ''}</div></span>
            <span class="tag fixed">{c.pending ? 'مستنية اعتماد' : CASE_STATUS[caseStatus(c, bySess[c.id] || [])]}</span>
          </div>)}
        </section>
      </div>
    </Modal>
  );
}

export function PoaCard({ p, onClose }) {
  const Line = ({ k, v }) => (v ? <div><span class="mute">{k}: </span>{v}</div> : null);
  return (
    <Modal title={`توكيل ${poaTitle(p)}`} onClose={onClose}>
      <div class="form">
        <Line k="الموكلين" v={(p.names || []).join('، ')} /><Line k="بالصفة عن" v={p.onBehalf} /><Line k="مكتب التوثيق" v={p.office} /><Line k="النوع" v={p.type} />
        <Line k="التاريخ" v={p.date ? fmtDate(p.date) : ''} /><Line k="الحالة" v={p.status} /><Line k="مكان الأصل" v={p.origin} /><Line k="الوكلاء" v={(p.agents || []).join('، ')} /><Line k="ملاحظات" v={p.notes} />
        <div class="card" style={{ background: 'var(--bg)' }}><small class="mute">صيغة التوكيل:</small><div>{poaText(p)}</div></div>
      </div>
      <div class="acts"><button class="btn pri" onClick={() => { try { navigator.clipboard.writeText(poaText(p)); } catch { /* ignore */ } onClose(); }}>انسخ الصيغة</button><button class="btn" onClick={onClose}>قفل</button></div>
    </Modal>
  );
}

export function FileCard({ f, onClose }) {
  const { idx } = useApp();
  const Line = ({ k, v }) => (v ? <div><span class="mute">{k}: </span>{v}</div> : null);
  return (
    <Modal title={`ملف حفظ — ${idx.ent[f.cc]?.name || f.client || ''}`} onClose={onClose}>
      <div class="form">
        <Line k="النوع" v={f.type} /><Line k="الموضوع" v={f.subject} /><Line k="الخصم / الجهة" v={f.opponent} /><Line k="رقم الدعوى" v={f.caseNo ? `${f.caseNo}${f.year ? ' / ' + f.year : ''}` : ''} /><Line k="المحكمة" v={f.court} />
        <Line k="مكان الملف" v={f.box ? `${f.box} — رقم ${toArDigits(f.no || '')}` : ''} /><Line k="الحالة" v={f.status} /><Line k="آخر ما تم" v={f.last} /><Line k="الأصول" v={f.originals ? f.originalsNote || 'فيه أصول' : ''} />
      </div>
      <div class="acts"><button class="btn" onClick={onClose}>قفل</button></div>
    </Modal>
  );
}
