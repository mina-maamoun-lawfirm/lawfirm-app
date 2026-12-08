import { h, createContext } from 'preact';
import { useContext, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useBack } from './back.js';
import { icons } from 'lucide-preact';
import { loose } from '../core/lists.js';
import { money } from './format.js';

export const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

const pascal = (s) => String(s || 'circle').split('-').map((p) => p[0]?.toUpperCase() + p.slice(1)).join('');
const ALIAS = { history: 'rotate-ccw-clock', 'alert-triangle': 'triangle-exclamation-point', 'triangle-alert': 'triangle-exclamation-point', 'building-2': 'building', 'shield-alert': 'shield-exclamation-point' };
export function Icon({ name, size = 18, ...p }) {
  const C = icons[pascal(ALIAS[name] || name)] || icons.Circle;
  return <C size={size} {...p} />;
}
export const ICON_CHOICES = ['car', 'bus', 'train-front', 'fuel', 'landmark', 'scale', 'gavel', 'printer', 'copy', 'hand-coins', 'stamp', 'mail', 'phone', 'wifi', 'zap',
  'building', 'home', 'armchair', 'monitor', 'mouse', 'laptop', 'wallet', 'banknote', 'coins', 'receipt', 'gift', 'coffee', 'utensils', 'shopping-cart',
  'shopping-bag', 'wrench', 'hammer', 'droplet', 'paperclip', 'file-text', 'folder', 'briefcase', 'badge-check', 'rotate-ccw-clock', 'vault', 'shapes', 'circle', 'heart-pulse',
  'graduation-cap', 'plane', 'shirt', 'baby', 'tv', 'book', 'calendar', 'users', 'user', 'shield', 'key', 'truck', 'package', 'sparkles', 'star', 'flag'];

/** Coloured icon tile for an analytic item / direction. */
export function Tile({ icon, color = '#64748b', size = 30 }) {
  return <span class="ico" style={{ width: size, height: size, background: color + '22', color }}><Icon name={icon} /></span>;
}

export function Money({ v, sign, cls }) {
  const s = +v || 0;
  const c = cls ?? (sign ? (s < 0 ? 'exp' : s > 0 ? 'inc' : '') : '');
  return <span class={'num ' + c}>{money(s)}</span>;
}

export function Modal({ title, onClose, children, wide, icon }) {
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose?.(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);
  useBack(!!onClose, () => onClose?.()); // the phone's back button closes the window
  return (
    <div class="ov" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div class={'md' + (wide ? ' wide' : '')} role="dialog" aria-modal="true">
        <h2>{icon}{title}{onClose && <button type="button" class="md-x" aria-label="قفل" title="قفل" onClick={onClose}><Icon name="x" size={20} /></button>}</h2>
        {children}
      </div>
    </div>
  );
}

let toastTimer;
export function toast(msg) {
  let el = document.getElementById('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.appendChild(el); }
  el.textContent = msg; el.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => (el.hidden = true), 3500);
}
export function errText(e) {
  const c = e?.code || '';
  if (c.includes('permission-denied')) return 'مش مسموح لك بالعملية دي';
  if (c.includes('unavailable') || c.includes('network')) return 'مفيش اتصال بالنت، جرّب تاني';
  if (c.includes('wrong-password') || c.includes('invalid-credential') || c.includes('invalid-login')) return 'الكود أو الباسورد غلط';
  if (c.includes('too-many-requests')) return 'محاولات كتير، استنى شوية وجرّب تاني';
  if (c.includes('email-already-in-use')) return 'الإيميل ده مستخدم قبل كده';
  if (c.includes('weak-password')) return 'الباسورد لازم يكون 6 حروف أو أرقام على الأقل';
  return e?.message || 'حصلت مشكلة، جرّب تاني';
}
export async function run(fn, okMsg) {
  try { const r = await fn(); if (okMsg) toast(okMsg); return r ?? true; } catch (e) { console.error(e); if (e?.code === 'resource-exhausted') { try { window.dispatchEvent(new Event('lf-quota')); } catch { /* ignore */ } } toast(errText(e)); return false; }
}

/** Searchable select over [{id, name, ...}] */
export function Combo({ value, onChange, options, placeholder = 'اختار…', render, id, disabled, allowEmpty }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const box = useRef();
  const cur = options.find((o) => o.id === value);
  const list = useMemo(() => { const k = loose(q); return (k ? options.filter((o) => loose(o.name).includes(k)) : options).slice(0, 80); }, [q, options]);
  useEffect(() => { const c = (e) => box.current && !box.current.contains(e.target) && setOpen(false); document.addEventListener('mousedown', c); return () => document.removeEventListener('mousedown', c); }, []);
  const pick = (o) => { onChange(o ? o.id : ''); setOpen(false); setQ(''); };
  return (
    <div ref={box} style={{ position: 'relative' }}>
      <input id={id} disabled={disabled} value={open ? q : cur?.name || ''} placeholder={cur ? cur.name : placeholder}
        onFocus={() => { setOpen(true); setQ(''); setHi(0); }} onInput={(e) => { setQ(e.target.value); setOpen(true); setHi(0); }}
        onKeyDown={(e) => { if (e.key === 'ArrowDown') { setHi((h) => Math.min(h + 1, list.length - 1)); e.preventDefault(); } else if (e.key === 'ArrowUp') { setHi((h) => Math.max(h - 1, 0)); e.preventDefault(); } else if (e.key === 'Enter' && open && list[hi]) { pick(list[hi]); e.preventDefault(); } else if (e.key === 'Escape') setOpen(false); }} autocomplete="off" />
      {open && (
        <div style={{ position: 'absolute', insetInline: 0, top: '100%', marginTop: 4, background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12, boxShadow: '0 10px 30px rgba(0,0,0,.15)', maxHeight: 280, overflowY: 'auto', zIndex: 20 }}>
          {allowEmpty && <div class="opt" onMouseDown={() => pick(null)} style={{ padding: '8px 12px', cursor: 'pointer', color: 'var(--mute)' }}>— الكل —</div>}
          {list.map((o, i) => (
            <div key={o.id} onMouseDown={() => pick(o)} onMouseEnter={() => setHi(i)}
              style={{ padding: '8px 12px', cursor: 'pointer', background: i === hi ? 'var(--soft)' : '', display: 'flex', alignItems: 'center', gap: 8 }}>
              {render ? render(o) : o.name}
            </div>
          ))}
          {!list.length && <div style={{ padding: 12, color: 'var(--mute)' }}>مفيش نتايج</div>}
        </div>
      )}
    </div>
  );
}

export function Field({ label, children, hint }) {
  return <label class="f"><span>{label}</span>{children}{hint && <small class="mute">{hint}</small>}</label>;
}

/** Simple confirm-in-place button: first click arms, second click runs. */
export function SureButton({ children, onClick, cls = 'btn bad', armed = 'دوس تاني للتأكيد' }) {
  const [a, setA] = useState(false);
  useEffect(() => { if (!a) return; const t = setTimeout(() => setA(false), 4000); return () => clearTimeout(t); }, [a]);
  return <button type="button" class={cls} onClick={() => (a ? (setA(false), onClick()) : setA(true))}>{a ? armed : children}</button>;
}

export function useLocal(key, init) {
  const [v, setV] = useState(() => { try { const s = localStorage.getItem('lf.' + key); return s == null ? init : JSON.parse(s); } catch { return init; } });
  useEffect(() => { try { localStorage.setItem('lf.' + key, JSON.stringify(v)); } catch { /* ignore */ } }, [key, v]);
  return [v, setV];
}

/** Newest-first ('desc') or oldest-first ('asc'), remembered per screen on this device. */
export function useSortDir(key, init = 'desc') { return useLocal('sort.' + key, init); }
/** Shows a list in the chosen order. `natural` is the order the list already comes in. */
export const byDir = (list, dir, natural = 'desc') => (dir === natural ? list : [...list].reverse());
export function SortToggle({ value, onChange, labels }) {
  const [newL, oldL] = labels || ['الأحدث أولًا', 'الأقدم أولًا'];
  return <button type="button" class="btn sm fixed" title="غيّر ترتيب العرض" onClick={() => onChange(value === 'desc' ? 'asc' : 'desc')}>
    <Icon name={value === 'desc' ? 'arrow-down-wide-narrow' : 'arrow-up-narrow-wide'} size={16} />{value === 'desc' ? newL : oldL}</button>;
}

/** For lists that also have a smart «what needs you first» order: newest / oldest / by importance. */
export function OrderSelect({ value, onChange }) {
  return <select class="fixed" value={value} onChange={(e) => onChange(e.target.value)} title="ترتيب العرض" style={{ width: 'auto', flex: 'none' }}>
    <option value="desc">الأحدث أولًا</option><option value="asc">الأقدم أولًا</option><option value="urgent">حسب الأهمية</option></select>;
}
/** `urgent` is the list already in its importance order; `dateOf` gives a comparable date (all numbers or all strings). */
export const orderBy = (list, ord, dateOf, urgent) => (ord === 'urgent' ? urgent : list.slice().sort((a, b) => { const x = dateOf(a), y = dateOf(b); return (x < y ? -1 : x > y ? 1 : 0) * (ord === 'asc' ? 1 : -1); }));

export function Empty({ children }) { return <div class="empty">{children}</div>; }

// ---------------------------------------------------------------- dates: always shown day/month/year
const isoToDmy = (iso) => (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
/** "30/11/2026", "30-11-26", "٣٠/١١/٢٠٢٦" or "30112026" → "2026-11-30" (null if not a real date). */
export function dmyToIso(s) {
  const t = String(s || '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();
  let m = t.match(/^(\d{1,2})\D+(\d{1,2})\D+(\d{2}|\d{4})$/) || t.match(/^(\d{2})(\d{2})(\d{4})$/);
  if (!m) return null;
  let [, d, mo, y] = m; if (y.length === 2) y = '20' + y;
  const iso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const dt = new Date(iso + 'T12:00:00Z');
  return !isNaN(dt) && dt.toISOString().slice(0, 10) === iso ? iso : null;
}
/** Date field shown as day/month/year on every device; the value in and out stays yyyy-mm-dd. */
export function DateInput({ value = '', onInput, onChange, min, max, style, disabled, autofocus }) {
  const [txt, setTxt] = useState(isoToDmy(value));
  const pick = useRef();
  useEffect(() => { if (dmyToIso(txt) !== (value || null)) setTxt(isoToDmy(value)); }, [value]);
  const emit = (iso) => { const e = { target: { value: iso } }; if (onInput) onInput(e); if (onChange) onChange(e); };
  const typed = (t) => {
    setTxt(t);
    if (!t.trim()) return emit('');
    const iso = dmyToIso(t);
    if (iso && (!min || iso >= min) && (!max || iso <= max)) emit(iso);
  };
  const open = () => { const el = pick.current; if (!el) return; try { el.showPicker(); } catch { el.focus(); el.click(); } };
  return (
    <span class="date-in" style={style}>
      <input type="text" inputmode="numeric" dir="ltr" placeholder="يوم/شهر/سنة" value={txt} disabled={disabled} autofocus={autofocus}
        onInput={(e) => typed(e.target.value)} onBlur={() => { if (txt.trim() && !dmyToIso(txt)) setTxt(isoToDmy(value)); }} />
      <button type="button" class="date-btn" tabindex="-1" disabled={disabled} onClick={open} aria-label="اختار من التقويم"><Icon name="calendar" size={18} /></button>
      <input ref={pick} type="date" class="date-pick" value={value} min={min} max={max} tabindex="-1" onInput={(e) => { setTxt(isoToDmy(e.target.value)); emit(e.target.value); }} />
    </span>
  );
}

/** «اعرض أكتر (n لسه)» under a list that shows only its first part. */
export function MoreBtn({ total, shown, onMore }) {
  if (total <= shown) return null;
  return <button class="btn" style={{ marginTop: 8 }} onClick={onMore}>اعرض أكتر ({String(total - shown).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d])} لسه)</button>;
}
