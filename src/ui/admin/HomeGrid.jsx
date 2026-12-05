// «الرئيسية»: every page of the program as an icon tile with a live counter, grouped by door.
import { h } from 'preact';
import { useAdmin } from './AdminApp.jsx';
import { DoorSurface as Surface, IconGrid } from '../IconSurface.jsx';

/** Tiles whose counter is something waiting for the owner (shown red); the rest are plain counts. */
const RED = new Set(['follow', 'sess', 'done', 'req', 'fees', 'bills', 'monthly', 'companies', 'bailiffs', 'staff', 'tasks', 'archive', 'clients']);

/** What a click on a door opens: the pages of that door as big icon tiles (the page itself has a «رجوع» to here). */
export function DoorSurface({ door, open }) { return <Surface door={door} open={open} red={RED} at={4} />; }

/** open(key) goes to the page; only (a Set of keys) limits the tiles (the phone has fewer pages). */
export function HomeGrid({ open, only }) {
  const { doors = [] } = useAdmin();
  const groups = doors.filter((d) => d.items.length > 1 || d.name !== 'الرئيسية').map((d) => ({ ...d, items: d.items.filter((x) => !only || only.has(x[0])) })).filter((d) => d.items.length && d.name !== 'الرئيسية');
  return <IconGrid groups={groups} open={open} red={RED} at={4} />;
}
