import { h } from 'preact';
import { useState } from 'preact/hooks';
import { Icon, Tile } from './kit.jsx';
import { money, fmtDate } from './format.js';

export function usePins(key) {
  const read = () => { try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch { return []; } };
  const [pins, setPins] = useState(read);
  const toggle = (k) => { const n = pins.includes(k) ? pins.filter((x) => x !== k) : [...pins, k]; setPins(n); try { localStorage.setItem(key, JSON.stringify(n)); } catch { /* ignore */ } };
  return [pins, toggle];
}

/** "Most used" chips + "same as last time". Picking fills the item, statement and last amount. */
export function Shortcuts({ combos, idx, allowed = () => true, onPick, onPin, last }) {
  if (!combos.length && !last) return null;
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div class="row" style={{ justifyContent: 'space-between' }}>
        <b style={{ fontSize: 14 }}>الأكتر استخدامًا</b>
        {last && <button type="button" class="lnk" onClick={last.go} title={last.label}><Icon name="rotate-ccw" size={16} /> زي آخر مرة</button>}
      </div>
      {last && <small class="mute" style={{ marginTop: -6 }}>آخر مرة: {last.label}</small>}
      <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4 }}>
        {combos.map((c) => { const a = idx.ana[c.ana]; const ok = allowed(c.ana); const dn = c.dir && idx.dir?.[c.dir]; const st = c.st && c.st !== a?.name ? c.st : ''; return (
          <div key={c.key} role="button" tabIndex={0} onClick={() => onPick(c)} onKeyDown={(e) => e.key === 'Enter' && onPick(c)}
            style={{ flex: 'none', minWidth: 120, maxWidth: 170, border: `1px solid ${c.pinned ? (a?.color || 'var(--line)') : 'var(--line)'}`, borderRadius: 12, padding: '8px 10px', cursor: 'pointer', opacity: ok ? 1 : .45, background: 'var(--card)', display: 'grid', gap: 2, position: 'relative' }}>
            <span class="row" style={{ gap: 6, flexWrap: 'nowrap', paddingInlineEnd: 18 }}><Tile icon={a?.icon} color={a?.color} size={22} /><b style={{ fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a?.name || '—'}</b></span>
            {dn && <small style={{ color: dn.color, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{dn.name}</small>}
            {st && <small class="mute" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{st}</small>}
            <small><b>{money(c.amt)}</b></small>
            <button type="button" aria-label={c.pinned ? 'شيل التثبيت' : 'ثبّت'} onClick={(e) => { e.stopPropagation(); onPin(c.key); }}
              style={{ position: 'absolute', top: 4, insetInlineEnd: 4, border: 0, background: 'none', cursor: 'pointer', color: c.pinned ? '#d97706' : 'var(--mute)', padding: 2 }}><Icon name="star" size={16} fill={c.pinned ? 'currentColor' : 'none'} /></button>
          </div>); })}
      </div>
    </div>
  );
}

const hhmm = (ts) => (ts ? new Date(ts).toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' }) : '');

/** Warning shown instead of the submit button when the same expense already exists that day. */
export function DupBox({ dup, who = 'إنت', onYes, onNo, by }) {
  return (
    <div class="alert red" style={{ display: 'grid', gap: 8 }}>
      <span><Icon name="copy" /> {who === 'إنت' ? 'إنت سجلت' : `${by || 'اتسجل'} سجّل`} نفس المصروف ده لنفس الموكل يوم {fmtDate(dup.d)}{dup.ts ? ` الساعة ${hhmm(dup.ts)}` : ''} ({money(+(dup.amt ?? dup.o))}{dup.kind === 'req' ? '، لسه قيد المراجعة' : ''}). متأكد إنه مصروف تاني؟</span>
      <div class="row" style={{ justifyContent: 'flex-start' }}>
        <button type="button" class="btn pri fixed" onClick={onYes}>أيوه، مصروف تاني</button>
        <button type="button" class="btn fixed" onClick={onNo}>لأ، ألغي</button>
      </div>
    </div>
  );
}
