import { normaliseUrl, safeHttpUrl } from './url.js';

// Reading the clipboard. The copied text is looked at only on this device: nothing is sent
// anywhere unless the user chooses to import the link (then the helper server fetches the page).
//
// Browsers protect the clipboard:
// - iPhone/iPad (Safari) and Firefox always need a tap, and then show their own "Paste" bubble.
// - Chrome on Android asks once for permission. After "Allow" the app may read it by itself.

const SEEN_KEY = 'clipboardLinksSeen';
const SEEN_MAX = 20;

/** 'granted' when the app may read the clipboard without a tap, otherwise 'prompt', 'denied' or 'unsupported'. */
export async function clipboardPermission() {
  if (!navigator.clipboard?.readText) return 'unsupported';
  try {
    const status = await navigator.permissions.query({ name: 'clipboard-read' });
    return status.state;
  } catch {
    // Safari and Firefox cannot be asked in advance; they ask on each tap instead.
    return 'unsupported';
  }
}

/** Reads the copied text. Rejects if the browser or the user does not allow it. */
export async function readClipboardText() {
  if (!navigator.clipboard?.readText) throw new Error('unsupported');
  return (await navigator.clipboard.readText()) ?? '';
}

/**
 * Finds a web link in copied text.
 * strict: only a full address starting with http:// or https:// counts. Used when the app looks
 * by itself, so that ordinary copied text (for example "notes.txt") is not offered as a link.
 */
export function linkFromText(text, { strict = false } = {}) {
  const s = (text ?? '').trim();
  if (!s || s.length > 4000) return '';
  if (strict && !/https?:\/\//i.test(s)) return '';
  return safeHttpUrl(normaliseUrl(s));
}

function seenList() {
  try {
    const v = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/** True if this link was already offered once (imported or dismissed), so it is not offered again. */
export function linkSeen(url) {
  return seenList().includes(url);
}

export function markLinkSeen(url) {
  if (!url) return;
  const list = [url, ...seenList().filter((u) => u !== url)].slice(0, SEEN_MAX);
  localStorage.setItem(SEEN_KEY, JSON.stringify(list));
}

/** Compares two links loosely: ignores http/https, "www.", a trailing slash and #anchors. */
export function sameLink(a, b) {
  const key = (u) => {
    try {
      const x = new URL(u);
      return `${x.hostname.replace(/^www\./, '')}${x.pathname.replace(/\/+$/, '')}${x.search}`.toLowerCase();
    } catch {
      return (u ?? '').trim().toLowerCase();
    }
  };
  return !!a && !!b && key(a) === key(b);
}

/** The recipe that was already imported from this link, if any. */
export function recipeWithLink(recipes, url) {
  return (recipes ?? []).find((r) => sameLink(r.sourceUrl, url)) ?? null;
}
