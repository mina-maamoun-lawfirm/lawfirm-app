// Pages as icon tiles with a live counter: a door's surface (what a click on a door opens) and the home grid of every door.
// Shared by the office app and the lawyer app. A door item is [key, label, icon, …, badge?] — the badge position is given.
import { h } from 'preact';
import { Icon } from './kit.jsx';
import { toArDigits } from './format.js';

export function Tile({ k, label, icon, badge, red, open }) {
  const n = typeof badge === 'number' ? badge : 0;
  return (
    <button class={'ht' + ((n || badge === '!') && red ? ' r' : '')} onClick={() => open(k)}>
      <Icon name={icon} size={26} /><span>{label}</span>{n ? <b class="hb num">{toArDigits(n)}</b> : badge === '!' ? <b class="hb">!</b> : null}
    </button>
  );
}

/** item → tile props. at: where the badge sits in the item array (office: 4, lawyer: 3). */
const props = (it, at) => ({ k: it[0], label: it[1], icon: it[2], badge: it[at] });

export function DoorSurface({ door, open, red = new Set(), at = 4 }) {
  return (
    <div class="dsurf">
      <h2 class="hh"><Icon name={door.icon} size={20} />{door.name}</h2>
      <div class="hg">{door.items.map((it) => <Tile key={it[0]} {...props(it, at)} red={red.has(it[0])} open={open} />)}</div>
    </div>
  );
}

export function IconGrid({ groups, open, red = new Set(), at = 4 }) {
  if (!groups.length) return null;
  return (
    <div class="hgrid">{groups.map((d) => (
      <section key={d.name}>
        <h3 class="hh"><Icon name={d.icon} size={17} />{d.name}</h3>
        <div class="hg">{d.items.map((it) => <Tile key={it[0]} {...props(it, at)} red={red.has(it[0])} open={open} />)}</div>
      </section>))}
    </div>
  );
}

/**
 * A page's own sub-pages as an icon surface (like a door's): with none picked, the tiles; with one picked, a back button
 * (the page's name) and the sub-page's name above it. items: [key, label, icon, badge?]. The page renders the picked one.
 */
export function SubNav({ title, items, cur, set, red = true }) {
  const shown = items.filter(Boolean);
  if (!cur) return <div class="hg subsurf">{shown.map((it) => <Tile key={it[0]} k={it[0]} label={it[1]} icon={it[2]} badge={it[3]} red={red} open={set} />)}</div>;
  const it = shown.find((x) => x[0] === cur);
  return (
    <div class="sub back subnav">
      <button class="btn bk" onClick={() => set('')}><Icon name="arrow-right" size={16} />{title}</button>
      <span class="crumb">{it ? it[1] : ''}</span>
    </div>
  );
}
