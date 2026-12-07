// Small checks used by the desktop program's main process (kept apart so they can be tested).
const path = require('path');
// Links the program may hand to Windows: web pages, WhatsApp, e-mail, phone. Anything else (file:, ms-msdt:,
// search-ms:, javascript: …) is dropped: some Windows handlers have been used to run code from a link.
const EXTERNAL = /^(https?:\/\/|whatsapp:|mailto:|tel:)/i;
const okExternal = (url) => typeof url === 'string' && url.length < 4000 && EXTERNAL.test(url.trim());
/** true when file is root itself or inside it (not a sibling that only starts with the same letters). */
function inside(root, file) {
  const r = path.resolve(root), f = path.resolve(file);
  return f === r || f.startsWith(r + path.sep);
}
module.exports = { okExternal, inside };
