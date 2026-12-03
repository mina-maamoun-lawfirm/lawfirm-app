// Text size, chosen per device by each person (lawyer, office, client). Kept in localStorage «lf.zoom» and applied to the whole page.
import { h } from 'preact';
import { useState } from 'preact/hooks';

export const FONT_SIZES = [[0.9, 'أصغر'], [1, 'عادي'], [1.12, 'كبير'], [1.25, 'أكبر'], [1.4, 'كبير جدًا']];
export const getFont = () => { try { return +localStorage.getItem('lf.zoom') || 1; } catch { return 1; } };
export function applyFont(z = getFont()) { const r = document.documentElement; r.style.zoom = z === 1 ? '' : String(z); }
export function setFont(z) { try { localStorage.setItem('lf.zoom', String(z)); } catch { /* ignore */ } applyFont(z); }

/** The size buttons, with a line of sample text so the effect is seen before leaving the page. */
export function FontSizePick({ segClass = 'seg' }) {
  const [z, setZ] = useState(getFont());
  return <div style={{ display: 'grid', gap: 6 }}>
    <div class={segClass} role="group" aria-label="حجم الخط">{FONT_SIZES.map(([k, l]) => <button key={k} type="button" aria-pressed={z === k} onClick={() => { setFont(k); setZ(k); }} style={{ fontSize: `${Math.round(14 * k)}px` }}>{l}</button>)}</div>
    <small class="mute">الحجم ده على الجهاز ده بس، وكل واحد يختار اللي يريّحه.</small>
  </div>;
}

/** A small «أ» button for headers and sign-in screens: opens the sizes right there, for anyone, whatever their permissions. */
export function FontQuick({ cls = 'tn-link' }) {
  const [open, setOpen] = useState(false), [z, setZ] = useState(getFont());
  return <span class="fq">
    <button type="button" class={cls} aria-expanded={open} aria-label="حجم الخط" title="حجم الخط" onClick={() => setOpen(!open)}><span style={{ fontSize: 17, fontWeight: 700, lineHeight: 1 }}>أ</span><span style={{ fontSize: 13 }}>&nbsp;الخط</span></button>
    {open && <span class="fq-pop" role="group" aria-label="حجم الخط" onMouseLeave={() => setOpen(false)}>
      {FONT_SIZES.map(([k, l]) => <button key={k} type="button" aria-pressed={z === k} onClick={() => { setFont(k); setZ(k); setOpen(false); }} style={{ fontSize: `${Math.round(14 * k)}px` }}>{l}</button>)}
    </span>}
  </span>;
}
