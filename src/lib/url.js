/** Finds a web address in pasted text and adds https:// when it is missing. */
export function normaliseUrl(s) {
  const text = (s ?? '').trim();
  if (!text) return '';
  const found = text.match(/https?:\/\/\S+/i)?.[0] ?? text.split(/\s+/).find((w) => /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(w)) ?? '';
  if (!found) return '';
  return /^https?:\/\//i.test(found) ? found : `https://${found}`;
}

/** Returns the address only if it is a normal http(s) web link, otherwise ''. */
export function safeHttpUrl(s) {
  try {
    const u = new URL(s);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : '';
  } catch {
    return '';
  }
}
