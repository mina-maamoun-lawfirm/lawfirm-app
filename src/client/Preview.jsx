// The office app: what a client sees, drawn in a phone frame from a fresh copy (read-only).
import { h } from 'preact';
import { useMemo } from 'preact/hooks';
import { ClientView } from './ClientView.jsx';
import { buildCases, buildFees } from '../core/portal.js';
import { today } from '../ui/format.js';

export function ClientPreview({ A, ent, u, onClose }) {
  const data = useMemo(() => {
    const t = today();
    const caseDirs = new Set(A.lists.dirs.filter((d) => d.kind === 'case').map((d) => d.id));
    const part = buildCases({ ent, cases: A.cases, sessions: A.sessions, company: A.companies?.[ent.id], settings: A.settings, today: t });
    const fees = u.fin === false || !A.loaded || !(A.can('fees') && A.can('ledger_view')) ? [] : buildFees({ ent, fees: A.fees, rows: A.rows, dirIsCase: (d) => caseDirs.has(d), today: t });
    return { ...part, fees, at: Date.now() };
  }, [A.cases, A.sessions, A.fees, A.rows]);
  return (
    <div class="cl-frame-ov" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div class="cl-frame-col"><button class="cl-x" onClick={onClose}>إغلاق المعاينة ✕</button>
      <div class="cl-frame"><ClientView data={data} name={ent.name} logo={A.settings?.office?.logo} preview version="" /></div></div>
    </div>
  );
}
