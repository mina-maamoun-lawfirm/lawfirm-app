// «الرئيسية»: every page of the program as an icon tile with a live counter, grouped by door.
import { h } from 'preact';
import { useAdmin } from './AdminApp.jsx';
import { Icon } from '../kit.jsx';
import { toArDigits } from '../format.js';

/** Tiles whose counter is something waiting for the owner (shown red); the rest are plain counts. */
const RED = new Set(['follow', 'sess', 'fees', 'bills', 'monthly', 'companies', 'bailiffs']);

function Tile({ it: [k, label, icon, , badge], open }) {
  return (
    <button class={'ht' + (badge && RED.has(k) ? ' r' : '')} onClick={() => open(k)}>
      <Icon name={icon} size={26} /><span>{label}</span>{badge ? <b class="hb num">{toArDigits(badge)}</b> : null}
    </button>
  );
}

/** What a click on a door opens: the pages of that door as big icon tiles (the page itself has a «رجوع» to here). */
export function DoorSurface({ door, open }) {
  return (
    <div class="dsurf">
      <h2 class="hh"><Icon name={door.icon} size={20} />{door.name}</h2>
      <div class="hg">{door.items.map((it) => <Tile key={it[0]} it={it} open={open} />)}</div>
    </div>
  );
}

/** open(key) goes to the page; only (a Set of keys) limits the tiles (the phone has fewer pages). */
export function HomeGrid({ open, only }) {
  const { doors = [] } = useAdmin();
  const groups = doors.filter((d) => d.items.length > 1 || d.name !== 'الرئيسية').map((d) => ({ ...d, items: d.items.filter((x) => !only || only.has(x[0])) })).filter((d) => d.items.length && d.name !== 'الرئيسية');
  if (!groups.length) return null;
  return (
    <div class="hgrid">{groups.map((d) => (
      <section key={d.name}>
        <h3 class="hh"><Icon name={d.icon} size={17} />{d.name}</h3>
        <div class="hg">{d.items.map((it) => <Tile key={it[0]} it={it} open={open} />)}</div>
      </section>))}
    </div>
  );
}
