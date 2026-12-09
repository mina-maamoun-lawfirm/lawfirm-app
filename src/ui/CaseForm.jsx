// The case form shared by the office and the lawyers: the essentials up front, the rest folded away.
import { h } from 'preact';
import { useState } from 'preact/hooks';
import { Field, Combo, DateInput } from './kit.jsx';
import { findCourt, findCircuit, canonCourt, oppositeRole } from '../core/legal.js';
import { poaTitle } from '../core/archive.js';
import { digitsOnly } from '../core/works.js';

export function CaseForm({ f, setF, L, clients, lawyers, isNew, canAddCircuit, clientHint, poas = [] }) {
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const court = findCourt(L.courts, f.court);
  const circuits = court?.circuits || [];
  const legacy = f.circuit && !findCircuit(court, f.circuit);
  const [newCir, setNewCir] = useState(false);
  const [more, setMore] = useState(!!(f.subject || f.poa || f.box || f.notes));
  const clientPoas = poas.filter((p) => !p.pending && (p.ccs || []).includes(f.cc)).sort((a, b) => (+b.seq || 0) - (+a.seq || 0));
  const selPoa = clientPoas.find((p) => p.id === f.poaId);
  const pickRole = (r) => setF((x) => ({ ...x, clientRole: r, oppRole: oppositeRole(L.roles, r) || x.oppRole }));
  return (
    <div class="form">
      <div class="f2">
        <Field label="الموكل" hint={clientHint}><Combo value={f.cc} onChange={set('cc')} options={clients} /></Field>
        <Field label="صفته"><select value={f.clientRole} onChange={(e) => pickRole(e.target.value)}>{L.roles.map((r) => <option>{r.name}</option>)}{!L.roles.some((r) => r.name === f.clientRole) && f.clientRole && <option>{f.clientRole}</option>}</select></Field>
      </div>
      <div class="f2">
        <Field label="الخصم"><input value={f.opponent} onInput={(e) => set('opponent')(e.target.value)} /></Field>
        <Field label="صفة الخصم"><input value={f.oppRole || ''} onInput={(e) => set('oppRole')(e.target.value)} list="opproles" /><datalist id="opproles">{[...new Set(L.roles.map((r) => r.opp).filter(Boolean))].map((x) => <option value={x} />)}</datalist></Field>
      </div>
      <div class="f2">
        <Field label="المحكمة" hint={court || !f.court ? '' : 'محكمة جديدة مش في القايمة — هتتراجع من المكتب'}>
          <input value={f.court} list="courts-list" onInput={(e) => set('court')(e.target.value)} onBlur={(e) => { const c = canonCourt(L.courts, e.target.value); if (c !== f.court) set('court')(c); }} placeholder="اختار من القايمة" />
          <datalist id="courts-list">{L.courts.map((c) => <option value={c.name} />)}</datalist>
        </Field>
        <Field label="الدائرة" hint={!court && !f.court ? 'اختار المحكمة الأول' : !court ? '' : circuits.length || canAddCircuit ? '' : 'لو الدايرة مش في القايمة سيبها فاضية، والمكتب هيكمّلها'}>
          {newCir || (!court && f.court && canAddCircuit) ? <input value={f.circuit} onInput={(e) => set('circuit')(e.target.value)} placeholder="رقم الدايرة" />
            : <select value={f.circuit || ''} disabled={!court && !legacy} onChange={(e) => { if (e.target.value === '__new') { setNewCir(true); set('circuit')(''); } else set('circuit')(e.target.value); }}>
              <option value="">—</option>
              {circuits.map((d) => <option value={d.name}>{d.name}{d.desc ? ` (${d.desc})` : ''}</option>)}
              {legacy && <option value={f.circuit}>{f.circuit}</option>}
              {canAddCircuit && court && <option value="__new">+ دايرة جديدة</option>}
            </select>}
        </Field>
      </div>
      <div class="f2">
        <Field label="رقم الدعوى"><input value={f.no} onInput={(e) => set('no')(e.target.value)} inputmode="numeric" /></Field>
        <Field label="لسنة"><input value={f.year} onInput={(e) => set('year')(e.target.value)} inputmode="numeric" /></Field>
        <Field label="النوع"><select value={f.kind} onChange={(e) => set('kind')(e.target.value)}>{L.kinds.map((x) => <option>{x}</option>)}{f.kind && !L.kinds.includes(f.kind) && <option>{f.kind}</option>}</select></Field>
        <Field label="الدرجة"><select value={f.degree} onChange={(e) => set('degree')(e.target.value)}>{L.degrees.map((x) => <option>{x}</option>)}{f.degree && !L.degrees.includes(f.degree) && <option>{f.degree}</option>}</select></Field>
      </div>
      {lawyers && <Field label="المحامين المسؤولين" hint="أول واحد بتروحله الجلسات تلقائي"><div class="row" style={{ gap: 6 }}>{lawyers.map((x) => <button type="button" key={x.id} class={'btn sm fixed' + (f.lawyers.includes(x.id) ? ' pri' : '')} onClick={() => set('lawyers')(f.lawyers.includes(x.id) ? f.lawyers.filter((y) => y !== x.id) : [...f.lawyers, x.id])}>{x.name}</button>)}</div></Field>}
      {isNew && <Field label="ميعاد أول جلسة"><DateInput value={f.first} onInput={(e) => set('first')(e.target.value)} style={{ maxWidth: 220 }} /></Field>}
      <button type="button" class="lnk" style={{ justifySelf: 'start' }} onClick={() => setMore(!more)}>{more ? '− اخفي التفاصيل الإضافية' : '+ تفاصيل إضافية (الموضوع، التوكيل، مكان الملف، ملاحظات)'}</button>
      {more && <>
        <Field label="موضوع الدعوى"><input value={f.subject} onInput={(e) => set('subject')(e.target.value)} placeholder="مثلًا: إنهاء خدمة تعسفي، صحة توقيع، طرد للغصب" /></Field>
        <div class="f2">
          <Field label="التوكيل" hint={selPoa && selPoa.status !== 'ساري' ? `⚠ التوكيل ده ${selPoa.status}` : clientPoas.length ? '' : 'مفيش توكيلات متسجلة للموكل ده — تقدر تكتب الرقم'}>
            {clientPoas.length ? <select value={f.poaId || ''} onChange={(e) => { const p = clientPoas.find((x) => x.id === e.target.value); setF((x) => ({ ...x, poaId: p?.id || '', poa: p ? String(p.seq) : '' })); }}>
              <option value="">—</option>{clientPoas.map((p) => <option value={p.id}>{p.seq} — {poaTitle(p)}{p.status !== 'ساري' ? ` (${p.status})` : ''}</option>)}
            </select> : <input value={f.poa || ''} onInput={(e) => set('poa')(e.target.value)} />}
          </Field>
          <Field label="مكان الملف"><input value={f.box || ''} onInput={(e) => set('box')(e.target.value)} placeholder="مثلًا: صندوق ١٢" /></Field>
        </div>
        <Field label="ملاحظات"><textarea value={f.notes || ''} onInput={(e) => set('notes')(e.target.value)} /></Field>
      </>}
    </div>
  );
}

export const emptyCase = (L, year) => ({ no: '', year, kind: L.kinds[0] || '', degree: L.degrees[0] || '', court: '', circuit: '', cc: '', clientRole: L.roles[0]?.name || '', oppRole: L.roles[0]?.opp || '', opponent: '', subject: '', lawyers: [], poa: '', box: '', notes: '', first: '' });

/** An administrative work (عمل إداري): client, body, type with its steps, subject, lawyer and first follow-up. */
export function WorkForm({ f, setF, L, clients, lawyers, isNew, clientHint, poas = [], numbering }) {
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const known = !f.court || L.bodies.some((b) => b.replace(/\s+/g, '') === f.court.replace(/\s+/g, ''));
  const type = L.workTypes.find((t) => t.name === f.workType);
  const [more, setMore] = useState(!!(f.poa || f.box || f.notes));
  // most works have no number at the body: the number fields show only when it has one
  const [hasNo, setHasNo] = useState(() => !!String(f.no || '').trim());
  const clientPoas = poas.filter((p) => !p.pending && (p.ccs || []).includes(f.cc));
  return (
    <div class="form">
      <div class="f2">
        <Field label="الموكل" hint={clientHint}><Combo value={f.cc} onChange={set('cc')} options={clients} /></Field>
        <Field label="الجهة" hint={known ? '' : 'جهة جديدة مش في القايمة — هتتراجع من المكتب'}><input value={f.court} list="bodies-list" onInput={(e) => set('court')(e.target.value)} placeholder="مثلًا: الشهر العقاري" /><datalist id="bodies-list">{L.bodies.map((b) => <option value={b} />)}</datalist></Field>
      </div>
      <div class="f2">
        <Field label="نوع العمل" hint={f.workType && !type ? 'نوع جديد مش في القايمة — هيتسجل زي ما كتبته' : ''}><input value={f.workType || ''} list="work-types-list" onInput={(e) => set('workType')(e.target.value)} placeholder="اختار من القايمة أو اكتب النوع" style={{ maxWidth: 320 }} /><datalist id="work-types-list">{L.workTypes.filter((t) => t.name !== 'أخرى').map((t) => <option value={t.name} />)}</datalist></Field>
        <Field label="الموضوع"><input value={f.subject} onInput={(e) => set('subject')(e.target.value)} placeholder="مثلًا: شقة 302 — 29 شارع بغداد" /></Field>
      </div>
      {numbering && <Field label="رقم الملف الداخلي في المكتب" hint={numbering.hint}><div class="row" style={{ gap: 6, flexWrap: 'nowrap', justifyContent: 'flex-start' }}>
        <input value={f.ino || ''} onInput={(e) => set('ino')(digitsOnly(e.target.value))} inputmode="numeric" placeholder={numbering.auto ? String(numbering.auto) : '—'} style={{ width: 120, flex: 'none' }} />
        <span class="mute" style={{ flex: 'none' }}>/</span>
        <input value={f.iyr || ''} onInput={(e) => set('iyr')(digitsOnly(e.target.value).slice(0, 4))} inputmode="numeric" placeholder={numbering.year} style={{ width: 110, flex: 'none' }} />
      </div></Field>}
      <label class="row" style={{ gap: 8, cursor: 'pointer', justifyContent: 'flex-start', flexWrap: 'nowrap' }}><input type="checkbox" checked={hasNo} style={{ width: 20, minHeight: 20, flex: 'none' }} onChange={(e) => { const on = e.target.checked; setHasNo(on); if (!on) setF((x) => ({ ...x, no: '', year: '' })); else if (!f.year) set('year')(String(new Date().getFullYear())); }} /><span>ليه رقم عند الجهة (طلب / ملف / محضر)</span></label>
      {hasNo && <div class="f2">
        <Field label="رقم الطلب / الملف عند الجهة"><input value={f.no} onInput={(e) => set('no')(e.target.value)} autofocus={!f.no} /></Field>
        <Field label="السنة"><input value={f.year} onInput={(e) => set('year')(e.target.value)} inputmode="numeric" /></Field>
      </div>}
      {lawyers && <Field label="المحامين المسؤولين" hint="أول واحد بتروحله المتابعات تلقائي"><div class="row" style={{ gap: 6 }}>{lawyers.map((x) => <button type="button" key={x.id} class={'btn sm fixed' + (f.lawyers.includes(x.id) ? ' pri' : '')} onClick={() => set('lawyers')(f.lawyers.includes(x.id) ? f.lawyers.filter((y) => y !== x.id) : [...f.lawyers, x.id])}>{x.name}</button>)}</div></Field>}
      {isNew && <Field label="ميعاد أول متابعة"><DateInput value={f.first} onInput={(e) => set('first')(e.target.value)} style={{ maxWidth: 220 }} /></Field>}
      <button type="button" class="lnk" style={{ justifySelf: 'start' }} onClick={() => setMore(!more)}>{more ? '− اخفي التفاصيل الإضافية' : '+ تفاصيل إضافية (التوكيل، مكان الملف، ملاحظات)'}</button>
      {more && <>
        <div class="f2">
          <Field label="التوكيل">{clientPoas.length ? <select value={f.poaId || ''} onChange={(e) => { const p = clientPoas.find((x) => x.id === e.target.value); setF((x) => ({ ...x, poaId: p?.id || '', poa: p ? String(p.seq) : '' })); }}><option value="">—</option>{clientPoas.map((p) => <option value={p.id}>{p.seq} — {poaTitle(p)}{p.status !== 'ساري' ? ` (${p.status})` : ''}</option>)}</select> : <input value={f.poa || ''} onInput={(e) => set('poa')(e.target.value)} />}</Field>
          <Field label="مكان الملف"><input value={f.box || ''} onInput={(e) => set('box')(e.target.value)} /></Field>
        </div>
        <Field label="ملاحظات"><textarea value={f.notes || ''} onInput={(e) => set('notes')(e.target.value)} /></Field>
      </>}
    </div>
  );
}
export const emptyWork = (L, year) => ({ work: true, no: '', year: '', ino: '', iyr: '', workType: '', court: '', cc: '', subject: '', lawyers: [], poa: '', box: '', notes: '', first: '', stepsDone: [] });
