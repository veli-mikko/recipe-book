import { useEffect, useState } from 'react';
import { useI18n } from '../i18n.jsx';
import { downloadBackup } from '../lib/backup.js';
import {
  lastBackupAt,
  onBackupStateChange,
  reminderDue,
  snoozeReminder,
  startTracking,
} from '../lib/backupReminder.js';
import { relativeDay } from '../lib/time.js';
import { tourActive } from '../lib/tour.js';
import { tourPending } from '../tourText.js';

/** True while the reminder should be shown; updates when the backup state changes. */
export function useBackupReminderDue(recipeCount) {
  const [, setTick] = useState(0);
  useEffect(() => onBackupStateChange(() => setTick((n) => n + 1)), []);
  useEffect(() => {
    if (recipeCount != null) startTracking(recipeCount);
  }, [recipeCount]);
  return recipeCount != null && reminderDue(recipeCount);
}

/**
 * Bar at the top of the recipe list: "Your last backup was 2 weeks ago" with a Save backup button.
 * Shown only when recipes were added or changed since the last backup and the chosen number of
 * days (Settings, default 14) has passed. "Later" hides it for a few days.
 */
export default function BackupReminder({ recipeCount, hold = false }) {
  const { t, lang } = useI18n();
  const due = useBackupReminderDue(recipeCount);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  // A tour started from the menu hides the bar until the list is opened again.
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (hold) setHeld(true);
  }, [hold]);

  // When the user saved the backup from this bar, show a short "saved" note, then hide the bar.
  useEffect(() => {
    if (!done) return undefined;
    const id = setTimeout(() => setDone(false), 4000);
    return () => clearTimeout(id);
  }, [done]);

  if (done) {
    return (
      <div className="clip-offer backup-offer" role="status">
        <div className="clip-offer-text">✓ {t('backupSavedNow')}</div>
      </div>
    );
  }
  if (!due || hold || held || tourActive() || tourPending()) return null;

  const last = lastBackupAt();
  const save = async () => {
    setBusy(true);
    try {
      if (await downloadBackup()) setDone(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="clip-offer backup-offer" role="status">
      <div className="clip-offer-text">
        <span aria-hidden="true">💾 </span>
        {last ? t('backupDue', relativeDay(last, lang)) : t('backupDueNever')}
      </div>
      <div className="clip-offer-actions">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>
          {t('exportBackup')}
        </button>
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => snoozeReminder()}>
          {t('backupLater')}
        </button>
      </div>
    </div>
  );
}
