// Pages as icon tiles with a live counter: a door's surface (what a click on a door opens) and the home grid of every door.
// Shared by the office app and the lawyer app. A door item is [key, label, icon, …, badge?] — the badge position is given.
import { h } from 'preact';
import { useState } from 'preact/hooks';
import { useBack } from './back.js';
import { Icon } from './kit.jsx';
import { toArDigits } from './format.js';

/** A tile; its counter is a round dot: red = something waiting for you, green = new or for your information. */
export function Tile({ k, label, icon, badge, red, open }) {
  const n = typeof badge === 'number' ? badge : 0;
  const dot = red ? ' r' : ' g';
  return (
    <button class="ht" onClick={() => open(k)}>
      <Icon name={icon} size={26} /><span>{label}</span>{n ? <b class={'hb num' + dot}>{toArDigits(n)}</b> : badge === '!' ? <b class={'hb' + dot}>!</b> : null}
    </button>
  );
}
// red: true = every counter is something to act on (office app), or the set of keys that are (lawyer app)
const isRed = (red, k) => red === true || (red instanceof Set && red.has(k));

/** item → tile props. at: where the badge sits in the item array (office: 4, lawyer: 3). */
const props = (it, at) => ({ k: it[0], label: it[1], icon: it[2], badge: it[at] });

export function DoorSurface({ door, open, red = true, at = 4 }) {
  const tiles = (items) => <div class="hg">{items.map((it) => <Tile key={it[0]} {...props(it, at)} red={isRed(red, it[0])} open={open} />)}</div>;
  // a long door is split into groups (door.sections: [[title, keys, icon]]): big tiles first, each opens its own pages.
  // The open group is remembered for the session, so coming back from a page lands on that group again.
  const mem = 'lf.grp.' + door.name;
  const [g, setG0] = useState(() => { try { return sessionStorage.getItem(mem) || ''; } catch { return ''; } });
  const setG = (v) => { try { v ? sessionStorage.setItem(mem, v) : sessionStorage.removeItem(mem); } catch { /* ignore */ } setG0(v); };
  useBack(!!(door.sections && g), () => setG(''));
  if (!door.sections) return <div class="dsurf"><h2 class="hh"><Icon name={door.icon} size={20} />{door.name}</h2>{tiles(door.items)}</div>;
  const secs = door.sections.map(([t, keys, icon]) => ({ t, icon, its: keys.map((k) => door.items.find((x) => x[0] === k)).filter(Boolean) })).filter((x) => x.its.length);
  const rest = door.items.filter((x) => !door.sections.some(([, keys]) => keys.includes(x[0])));
  if (rest.length) secs.push({ t: 'تاني', icon: 'ellipsis', its: rest });
  const cur = secs.find((x) => x.t === g);
  if (cur) return (
    <div class="dsurf">
      <div class="sub back subnav" style={{ marginBottom: 14 }}><button class="btn bk" onClick={() => setG('')}><Icon name="arrow-right" size={16} />{door.name}</button><span class="crumb">{cur.t}</span></div>
      {tiles(cur.its)}
    </div>
  );
  return (
    <div class="dsurf">
      <h2 class="hh"><Icon name={door.icon} size={20} />{door.name}</h2>
      <div class="bigtiles">{secs.map((x) => {
        const n = x.its.reduce((a, it) => a + (typeof it[at] === 'number' ? it[at] : 0), 0);
        const r = x.its.some((it) => typeof it[at] === 'number' && it[at] > 0 && isRed(red, it[0]));
        return <button key={x.t} class="bigt" onClick={() => (x.its.length === 1 ? open(x.its[0][0]) : setG(x.t))}>
          {n > 0 && <b class={'hb num' + (r ? ' r' : ' g')}>{toArDigits(n)}</b>}
          <Icon name={x.icon || 'folder'} size={38} /><b class="bt-t">{x.t}</b><small>{x.its.map((it) => it[1]).join(' · ')}</small>
        </button>;
      })}</div>
    </div>
  );
}

export function IconGrid({ groups, open, red = true, at = 4 }) {
  if (!groups.length) return null;
  return (
    <div class="hgrid">{groups.map((d) => (
      <section key={d.name}>
        <h3 class="hh"><Icon name={d.icon} size={17} />{d.name}</h3>
        <div class="hg">{d.items.map((it) => <Tile key={it[0]} {...props(it, at)} red={isRed(red, it[0])} open={open} />)}</div>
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
  useBack(!!cur, () => set(''));
  if (!cur) return <div class="hg subsurf">{shown.map((it) => <Tile key={it[0]} k={it[0]} label={it[1]} icon={it[2]} badge={it[3]} red={red} open={set} />)}</div>;
  const it = shown.find((x) => x[0] === cur);
  return (
    <div class="sub back subnav">
      <button class="btn bk" onClick={() => set('')}><Icon name="arrow-right" size={16} />{title}</button>
      <span class="crumb">{it ? it[1] : ''}</span>
    </div>
  );
}
