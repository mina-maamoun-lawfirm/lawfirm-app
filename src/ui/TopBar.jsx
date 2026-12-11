// The end of the top bar, the same in the office and lawyer apps: search, update, and one round account button whose menu
// holds the person's name, text size, switching view (deputies) and sign-out — instead of five things side by side.
import { h } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from './kit.jsx';
import { UpdateButton } from './updates.jsx';
import { FONT_SIZES, getFont, setFont } from './FontSize.jsx';

export function TopEnd({ name, onSearch, onSignOut, switchLabel, onSwitch, bell }) {
  return (
    <div class="tn-end">
      {bell}
      <button class="tn-ic" onClick={onSearch} title="ابحث في كل حاجة (Ctrl K)" aria-label="ابحث في كل حاجة"><Icon name="search" size={19} /></button>
      <UpdateButton cls="tn-ic" label={false} />
      <AccountMenu name={name} onSignOut={onSignOut} switchLabel={switchLabel} onSwitch={onSwitch} />
    </div>
  );
}

function AccountMenu({ name, onSignOut, switchLabel, onSwitch }) {
  const [open, setOpen] = useState(false), [z, setZ] = useState(getFont());
  const box = useRef();
  useEffect(() => {
    if (!open) return undefined;
    const c = (e) => box.current && !box.current.contains(e.target) && setOpen(false);
    const k = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', c); document.addEventListener('keydown', k);
    return () => { document.removeEventListener('mousedown', c); document.removeEventListener('keydown', k); };
  }, [open]);
  const first = (name || 'م').trim().charAt(0);
  return (
    <span class="acct" ref={box}>
      <button class="tn-av" aria-expanded={open} aria-label="حسابي" title={name} onClick={() => setOpen(!open)}>{first}</button>
      {open && <div class="acct-pop" role="menu">
        <div class="acct-name">{name}</div>
        <div class="acct-sec"><span class="mute">حجم الخط</span>
          <div class="acct-fs">{FONT_SIZES.map(([k, l]) => <button key={k} type="button" aria-pressed={z === k} onClick={() => { setFont(k); setZ(k); }} style={{ fontSize: `${Math.round(13 * k)}px` }}>{l}</button>)}</div>
        </div>
        {onSwitch && <button class="acct-it" onClick={() => { setOpen(false); onSwitch(); }}><Icon name="repeat" size={17} />{switchLabel}</button>}
        <button class="acct-it bad" onClick={onSignOut}><Icon name="log-out" size={17} />خروج</button>
      </div>}
    </span>
  );
}
