import { fmtDate } from './format.js';
import { FIELD_LABEL } from '../core/edits.js';

/** One proposal in words: what changes, with names instead of ids. */
export function editLines(e, { idx, sessions = [] }) {
  const show = (k, v) => (k === 'cc' ? idx.ent[v]?.name || '—' : k === 'lawyers' ? (v || []).map((x) => idx.hol[x]?.name).filter(Boolean).join('، ') || '—' : k === 'closed' ? (v ? 'مقفولة (انتهت)' : 'شغالة') : k === 'stepsDone' ? (v || []).join('، ') || '—' : Array.isArray(v) ? v.join('، ') : String(v || '').trim() || '—');
  if (e.kind === 'case') return Object.entries(e.changes || {}).filter(([k]) => k !== 'poaId').map(([k, v]) => ({ k, label: FIELD_LABEL[k] || k, to: show(k, v) }));
  if (e.kind === 'session') return [{ k: 'd', label: 'جلسة جديدة', to: `${fmtDate(e.session?.d)}${e.session?.note ? ' — ' + e.session.note : ''}` }];
  const s = sessions.find((x) => x.id === e.sessionId);
  if (e.kind === 'note') return [{ k: 'note', label: 'ملاحظة', to: e.text || '—' }];
  if (e.kind === 'step') return [{ k: 'step', label: e.doc ? `ورقة «${e.step}»` : 'خطوة', to: e.doc ? `${e.doc} — ${e.on ? 'اتسلّمت' : 'اتشالت من المسلّم'}` : `${e.step} — ${e.on ? `خلصت${e.d ? ' يوم ' + fmtDate(e.d) : ''}` : 'رجعت لسه'}` }];
  if (e.kind === 'resched') return [{ k: 'resched', label: 'ميعاد المتابعة', to: `${s ? fmtDate(s.d) + ' ← ' : ''}${fmtDate(e.to)}${e.note ? ' — ' + e.note : ''}` }];
  const d = e.decision || {};
  return [{ k: 'decision', label: `قرار جلسة ${s ? fmtDate(s.d) : ''}`, to: `${d.decision || ''}${d.judgment ? ` (${d.judgment.outcome})` : ''}${d.note ? ' — ' + d.note : ''}${d.next ? ` ← ${fmtDate(d.next)}` : ''}${d.summary ? ` | ملخص: ${d.summary}` : ''}${d.need ? ` | المطلوب: ${d.need}` : ''}` }];
}
