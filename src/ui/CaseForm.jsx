// The case form shared by the office and the lawyers: the essentials up front, the rest folded away.
import { h } from 'preact';
import { useState } from 'preact/hooks';
import { Field, Combo } from './kit.jsx';
import { findCourt, findCircuit, canonCourt, oppositeRole } from '../core/legal.js';
import { poaTitle } from '../core/archive.js';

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
        <Field label="الدائرة" hint={!court ? 'اختار المحكمة الأول' : circuits.length || canAddCircuit ? '' : 'لو الدايرة مش في القايمة سيبها فاضية، والمكتب هيكمّلها'}>
          {newCir ? <input value={f.circuit} onInput={(e) => set('circuit')(e.target.value)} placeholder="رقم الدايرة الجديدة" autofocus />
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
      {isNew && <Field label="ميعاد أول جلسة"><input type="date" value={f.first} onInput={(e) => set('first')(e.target.value)} style={{ maxWidth: 220 }} /></Field>}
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
