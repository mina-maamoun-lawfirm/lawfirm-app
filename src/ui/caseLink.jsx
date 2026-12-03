// Any case or work named anywhere on screen opens its file (and from the file you add a session, a note, an expense, a task…).
// The app (lawyer or office) provides how a file is opened; screens only say which one.
import { h, createContext } from 'preact';
import { useContext } from 'preact/hooks';

export const OpenCaseCtx = createContext(null);
export const useOpenCase = () => useContext(OpenCaseCtx);

/** The name of a case as a link to its file. Without an opener (or an id) it is plain text. */
export function CaseLink({ id, children, strong = true }) {
  const open = useOpenCase();
  if (!open || !id) return strong ? <b>{children}</b> : <>{children}</>;
  return <button type="button" class="lnk case-lnk" title="افتح الملف" onClick={(e) => { e.stopPropagation(); open(id); }}>{strong ? <b>{children}</b> : children}</button>;
}
