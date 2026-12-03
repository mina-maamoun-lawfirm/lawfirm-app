// The form of one paper handed to a bailiffs' office (a case's announcement or a warning). Shared by the office and the lawyer:
// the office passes nothing extra; a lawyer passes {h, by} so the paper is his and only he (and the office) can follow it.
import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { Icon, Modal, Field, Combo, DateInput, run, toast, SureButton } from './kit.jsx';
import { today } from './format.js';
import { newId } from '../data/db.js';
import { loose } from '../core/lists.js';
import { legalLists } from '../core/legal.js';
import { KINDS, STATUSES, emptyPaper, officesOf } from '../core/bailiffs.js';

export function PaperForm({ id, kind, onClose, bailiffs = {}, lists, settings, cases = [], db, extra = null }) {
  const L = useMemo(() => legalLists(settings, cases), [settings, cases]);
  const [f, setF] = useState(() => (id ? { ...emptyPaper(bailiffs[id]?.kind, ''), ...JSON.parse(JSON.stringify(bailiffs[id] || {})) } : emptyPaper(kind, today())));
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const clients = useMemo(() => lists.entities.filter((e) => e.type !== 'office' && !e.off).sort((a, b) => a.name.localeCompare(b.name, 'ar')), [lists]);
  const courts = useMemo(() => { const n = L.courts.map((c) => c.name); return f.court && !n.some((x) => loose(x) === loose(f.court)) ? [f.court, ...n] : n; }, [L, f.court]);
  const offices = officesOf(L.courts, f.court);
  const warn = f.kind === 'warn';
  const save = async () => {
    if (!f.court) return toast('اختار المحكمة');
    if (offices.length && !f.office) return toast('اختار قلم المحضرين');
    if (!f.cc) return toast('اختار الموكل');
    if (!f.handed) return toast('اكتب تاريخ التسليم');
    const out = { ...f, no: (f.no || '').trim(), opp: f.opp.trim(), note: (f.note || '').trim(), gotAt: f.got ? f.gotAt || today() : '' };
    if (warn) out.session = '';
    const ok = await run(() => db.saveBailiff(id || newId(), extra ? { ...out, ...extra } : out), 'اتسجّل');
    if (ok) onClose();
  };
  const del = async () => { if (await run(() => db.deleteBailiff(id), 'اتمسح')) onClose(); };
  return (
    <Modal title={id ? 'تعديل' : 'تسجيل جديد'} onClose={onClose}>
      <div class="form">
        <div class="seg" style={{ alignSelf: 'start' }}>
          {Object.entries(KINDS).map(([k, l]) => <button key={k} aria-pressed={f.kind === k} onClick={() => set('kind')(k)}>{l}</button>)}
        </div>
        <div class="f2">
          <Field label="المحكمة">
            <select value={f.court} onChange={(e) => setF((x) => ({ ...x, court: e.target.value, office: officesOf(L.courts, e.target.value).includes(x.office) ? x.office : '' }))}>
              <option value="">اختار…</option>{courts.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="قلم المحضرين" hint={f.court && !offices.length ? 'ضيف أقلام المحضرين للمحكمة دي من الإعدادات ← القوايم القانونية، أو اكتبه هنا.' : ''}>
            {offices.length || !f.court
              ? <select value={f.office} onChange={(e) => set('office')(e.target.value)} disabled={!f.court}>
                <option value="">{f.court ? 'اختار…' : 'اختار المحكمة الأول'}</option>
                {(f.office && !offices.includes(f.office) ? [f.office, ...offices] : offices).map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
              : <input value={f.office} onInput={(e) => set('office')(e.target.value)} />}
          </Field>
        </div>
        <Field label="رقم الإعلان" hint="الرقم اللي قلم المحضرين بيدهولك على الورقة"><input value={f.no || ''} onInput={(e) => set('no')(e.target.value)} /></Field>
        <Field label="الموكل"><Combo value={f.cc} onChange={set('cc')} options={clients} placeholder="دوّر بالاسم…" /></Field>
        <Field label={warn ? 'المنذر إليه' : 'اسم الخصم'}><input value={f.opp} onInput={(e) => set('opp')(e.target.value)} /></Field>
        <div class="f2">
          <Field label="تاريخ التسليم"><DateInput value={f.handed} onInput={(e) => set('handed')(e.target.value)} /></Field>
          {!warn && <Field label="تاريخ الجلسة" hint={f.session ? '' : 'من غيره مفيش تنبيه قبل الجلسة'}><DateInput value={f.session} onInput={(e) => set('session')(e.target.value)} /></Field>}
        </div>
        <div class="f2">
          <Field label="الحالة (لما تستلم)">
            <select value={f.status} onChange={(e) => set('status')(e.target.value)}>
              <option value="">لسه</option>{Object.entries(STATUSES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
          <Field label="تم الاستلام">
            <label class="row" style={{ gap: 8, flexWrap: 'nowrap' }}><input type="checkbox" checked={!!f.got} onChange={(e) => setF((x) => ({ ...x, got: e.target.checked, gotAt: e.target.checked ? x.gotAt || today() : '' }))} style={{ width: 22, height: 22, minHeight: 0 }} />
              <span>{f.got ? 'اتستلمت' : 'لسه عند المحضر'}</span></label>
          </Field>
        </div>
        {f.got && <Field label="تاريخ الاستلام"><DateInput value={f.gotAt} onInput={(e) => set('gotAt')(e.target.value)} /></Field>}
        <Field label="ملحوظة (اختياري)"><input value={f.note || ''} onInput={(e) => set('note')(e.target.value)} /></Field>
      </div>
      <div class="acts">
        <button class="btn pri" onClick={save}>حفظ</button>
        <button class="btn" onClick={onClose}>إلغاء</button>
        {id && <SureButton cls="btn bad" onClick={del}>امسح</SureButton>}
      </div>
    </Modal>
  );
}
