// Turns a past moment into friendly text such as "3 days ago" / "3 päivää sitten".
const DAY = 24 * 60 * 60 * 1000;

function startOfDay(ms) {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Relative day text in the given language: today, yesterday, 5 days ago, 2 weeks ago, 3 months ago… */
export function relativeDay(ms, lang, now = Date.now()) {
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
  // Count calendar days, so "yesterday" means the previous date, not "24 hours ago".
  const days = Math.max(0, Math.round((startOfDay(now) - startOfDay(ms)) / DAY));
  if (days < 7) return rtf.format(-days, 'day');
  if (days < 31) return rtf.format(-Math.floor(days / 7), 'week');
  if (days < 360) return rtf.format(-Math.floor(days / 30), 'month');
  return rtf.format(-Math.max(1, Math.floor(days / 365)), 'year');
}
