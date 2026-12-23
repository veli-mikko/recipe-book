// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { DAY } from '../src/lib/backupReminder.js';
import { deadlinePassed, isNewAddress, isOldAddress, moveSnoozed, snoozeMove } from '../src/lib/move.js';
import { moveText } from '../src/moveText.js';

describe('move to the new address', () => {
  beforeEach(() => localStorage.clear());

  it('knows the old and new addresses', () => {
    for (const h of ['kokkivihko.app', 'www.kokkivihko.app', 'veli-mikko.github.io']) {
      expect(isOldAddress(h)).toBe(true);
      expect(isNewAddress(h)).toBe(false);
    }
    expect(isOldAddress('kokkivihko.ohjelma.app')).toBe(false);
    expect(isNewAddress('kokkivihko.ohjelma.app')).toBe(true);
    expect(isOldAddress('localhost')).toBe(false);
  });

  it('1 December 2027 is still in time, the next day is not', () => {
    expect(deadlinePassed(new Date(2027, 11, 1, 23, 59).getTime())).toBe(false);
    expect(deadlinePassed(new Date(2027, 11, 2, 0, 0).getTime())).toBe(true);
  });

  it('"Later" hides the notice for a week', () => {
    const now = Date.now();
    expect(moveSnoozed(now)).toBe(false);
    snoozeMove(now);
    expect(moveSnoozed(now + 6 * DAY)).toBe(true);
    expect(moveSnoozed(now + 7 * DAY)).toBe(false);
  });

  it('has the same texts in both languages, with the date and address', () => {
    expect(Object.keys(moveText.fi)).toEqual(Object.keys(moveText.en));
    expect(moveText.fi.bar).toContain('1.12.2027');
    expect(moveText.en.bar).toContain('1 December 2027');
    for (const w of Object.values(moveText)) expect(w.bar).toContain('kokkivihko.ohjelma.app');
  });
});
