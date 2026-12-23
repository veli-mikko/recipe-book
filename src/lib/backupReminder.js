// Backup reminder. Everything here is stored in this browser only (localStorage); nothing is sent.
//
// The app remembers when the last backup was saved and when recipes were first added, changed or
// deleted after it. The reminder is shown when there are such unsaved changes and the last backup
// (or, if there is none yet, the first unsaved change) is older than the chosen number of days.
export const DAY = 24 * 60 * 60 * 1000;
export const DEFAULT_REMIND_DAYS = 14;
export const REMIND_CHOICES = [7, 14, 30, 0]; // 0 = never remind
export const SNOOZE_DAYS = 3; // "Later" hides the reminder for this long

const K_LAST = 'backupLastAt';
const K_CHANGED = 'backupChangedSince';
const K_DAYS = 'backupRemindDays';
const K_SNOOZE = 'backupSnoozeUntil';
const K_SYNCED = 'driveSyncedAt';

const store = () => (typeof localStorage === 'undefined' ? null : localStorage);
const num = (k) => {
  const v = Number(store()?.getItem(k));
  return Number.isFinite(v) && v > 0 ? v : null;
};
const listeners = new Set();
export function onBackupStateChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const notify = () => listeners.forEach((fn) => fn());

export const lastBackupAt = () => num(K_LAST);
export const changedSince = () => num(K_CHANGED);

export function remindDays() {
  const raw = store()?.getItem(K_DAYS);
  const v = Number(raw);
  return raw !== null && raw !== undefined && REMIND_CHOICES.includes(v) ? v : DEFAULT_REMIND_DAYS;
}

export function setRemindDays(days) {
  if (!REMIND_CHOICES.includes(days)) return;
  store()?.setItem(K_DAYS, String(days));
  notify();
}

/** Called when recipes are added, changed or deleted. Only the first change after a backup counts. */
export function markDataChanged(now = Date.now()) {
  const s = store();
  if (!s || num(K_CHANGED)) return;
  s.setItem(K_CHANGED, String(now));
  notify();
}

/** Called when a backup file was saved (or shared) successfully. */
export function markBackupSaved(now = Date.now()) {
  const s = store();
  if (!s) return;
  s.setItem(K_LAST, String(now));
  s.removeItem(K_CHANGED);
  s.removeItem(K_SNOOZE);
  notify();
}

/**
 * Google Drive sync keeps a copy outside this device, so no reminder is needed while it works.
 * Null means that the sync was turned off.
 */
export function markSynced(now = Date.now()) {
  if (now) store()?.setItem(K_SYNCED, String(now));
  else store()?.removeItem(K_SYNCED);
  notify();
}

/** "Later": hides the reminder for a few days. */
export function snoozeReminder(now = Date.now()) {
  store()?.setItem(K_SNOOZE, String(now + SNOOZE_DAYS * DAY));
  notify();
}

/**
 * People who used the app before this feature have recipes but no backup record. Their waiting
 * time starts now, so they are not reminded on the very first opening after the update.
 */
export function startTracking(recipeCount, now = Date.now()) {
  if (recipeCount > 0 && !lastBackupAt() && !changedSince()) markDataChanged(now);
}

export function reminderDue(recipeCount, now = Date.now()) {
  const days = remindDays();
  if (!days || !(recipeCount > 0)) return false;
  const changed = changedSince();
  if (!changed) return false;
  const snooze = num(K_SNOOZE);
  if (snooze && snooze > now) return false;
  const synced = num(K_SYNCED);
  if (synced && now - synced < days * DAY) return false;
  const since = lastBackupAt() ?? changed;
  return now - since >= days * DAY;
}
