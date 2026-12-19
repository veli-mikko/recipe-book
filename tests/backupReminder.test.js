import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  DAY,
  changedSince,
  lastBackupAt,
  markBackupSaved,
  markDataChanged,
  remindDays,
  reminderDue,
  setRemindDays,
  snoozeReminder,
  startTracking,
} from '../src/lib/backupReminder.js';
import { deleteRecipe, emptyRecipe, markOpened, saveRecipe } from '../src/lib/db.js';

const mem = { clear: () => localStorage.clear(), set: (k, v) => localStorage.setItem(k, v) };

const T0 = new Date(2026, 11, 1, 12).getTime();

describe('backup reminder', () => {
  beforeEach(() => mem.clear());

  it('does not remind without recipes or without changes', () => {
    expect(reminderDue(0, T0 + 100 * DAY)).toBe(false);
    expect(reminderDue(5, T0 + 100 * DAY)).toBe(false);
  });

  it('never backed up: reminds 14 days after the first change', () => {
    markDataChanged(T0);
    markDataChanged(T0 + 5 * DAY); // later changes do not move the start
    expect(changedSince()).toBe(T0);
    expect(reminderDue(3, T0 + 13 * DAY)).toBe(false);
    expect(reminderDue(3, T0 + 14 * DAY)).toBe(true);
  });

  it('a backup clears the reminder until something changes again', () => {
    markDataChanged(T0);
    markBackupSaved(T0 + 20 * DAY);
    expect(lastBackupAt()).toBe(T0 + 20 * DAY);
    expect(reminderDue(3, T0 + 60 * DAY)).toBe(false);
    // A change after an old backup: remind at once if the backup is already older than 14 days.
    markDataChanged(T0 + 40 * DAY);
    expect(reminderDue(3, T0 + 40 * DAY)).toBe(true);
  });

  it('counts from the last backup when one exists', () => {
    markBackupSaved(T0);
    markDataChanged(T0 + 1 * DAY);
    expect(reminderDue(3, T0 + 13 * DAY)).toBe(false);
    expect(reminderDue(3, T0 + 14 * DAY)).toBe(true);
  });

  it('"Later" hides the reminder for 3 days', () => {
    markDataChanged(T0);
    snoozeReminder(T0 + 14 * DAY);
    expect(reminderDue(3, T0 + 16 * DAY)).toBe(false);
    expect(reminderDue(3, T0 + 17 * DAY)).toBe(true);
  });

  it('interval can be 7, 14 or 30 days, or off', () => {
    expect(remindDays()).toBe(14);
    markDataChanged(T0);
    setRemindDays(7);
    expect(reminderDue(1, T0 + 7 * DAY)).toBe(true);
    setRemindDays(30);
    expect(reminderDue(1, T0 + 29 * DAY)).toBe(false);
    setRemindDays(0);
    expect(remindDays()).toBe(0);
    expect(reminderDue(1, T0 + 365 * DAY)).toBe(false);
    setRemindDays(99); // not a choice: ignored
    expect(remindDays()).toBe(0);
    mem.set('backupRemindDays', 'garbage');
    expect(remindDays()).toBe(14);
  });

  it('existing users start counting from the update, not from the past', () => {
    startTracking(0, T0);
    expect(changedSince()).toBeNull();
    startTracking(10, T0);
    expect(changedSince()).toBe(T0);
    expect(reminderDue(10, T0 + 1 * DAY)).toBe(false);
  });

  it('saving and deleting recipes count as changes, opening does not', async () => {
    const r = await saveRecipe({ ...emptyRecipe(), title: 'Pizza' });
    expect(changedSince()).not.toBeNull();
    markBackupSaved();
    await markOpened(r.id);
    expect(changedSince()).toBeNull();
    await deleteRecipe(r.id);
    expect(changedSince()).not.toBeNull();
  });
});

describe('restoring a backup', () => {
  beforeEach(() => localStorage.clear());
  it('onto an empty device does not start the reminder', async () => {
    const { restoreBackup } = await import('../src/lib/backup.js');
    const { listRecipes } = await import('../src/lib/db.js');
    for (const r of await listRecipes()) await deleteRecipe(r.id);
    localStorage.clear();
    const file = { text: async () => JSON.stringify({ app: 'recipe-book', recipes: [{ id: 'x1', title: 'Soup' }], images: [] }) };
    expect(await restoreBackup(file)).toBe(1);
    expect(changedSince()).toBeNull();
    // Opening the list afterwards must not start the reminder either.
    startTracking(1);
    expect(changedSince()).toBeNull();
    expect(lastBackupAt()).not.toBeNull();
    // Restoring onto a device that already has recipes mixes the two, so it counts as a change.
    expect(await restoreBackup({ text: async () => JSON.stringify({ app: 'recipe-book', recipes: [{ id: 'x2', title: 'Pie' }] }) })).toBe(1);
    expect(changedSince()).not.toBeNull();
  });
});
