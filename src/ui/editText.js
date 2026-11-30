import { fmtDate } from './format.js';
import { FIELD_LABEL } from '../core/edits.js';

/** One proposal in words: what changes, with names instead of ids. */
export function editLines(e, { idx, sessions = [] }) {
  const show = (k, v) => (k === 'cc' ? idx.ent[v]?.name || '—' : k === 'lawyers' ? (v || []).map((x) => idx.hol[x]?.name).filter(Boolean).join('، ') || '—' : k === 'closed' ? (v ? 'مقفولة (انتهت)' : 'شغالة') : k === 'stepsDone' ? (v || []).join('، ') || '—' : Array.isArray(v) ? v.join('، ') : String(v || '').trim() || '—');
  if (e.kind === 'case') return Object.entries(e.changes || {}).filter(([k]) => k !== 'poaId').map(([k, v]) => ({ k, label: FIELD_LABEL[k] || k, to: show(k, v) }));
  if (e.kind === 'session') return [{ k: 'd', label: 'جلسة جديدة', to: `${fmtDate(e.session?.d)}${e.session?.note ? ' — ' + e.session.note : ''}` }];
  const s = sessions.find((x) => x.id === e.sessionId); const d = e.decision || {};
  return [{ k: 'decision', label: `قرار جلسة ${s ? fmtDate(s.d) : ''}`, to: `${d.decision || ''}${d.judgment ? ` (${d.judgment.outcome})` : ''}${d.note ? ' — ' + d.note : ''}${d.next ? ` ← ${fmtDate(d.next)}` : ''}` }];
}
