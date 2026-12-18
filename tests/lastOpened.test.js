import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { emptyRecipe, getRecipe, markOpened, normaliseRecipe, saveRecipe } from '../src/lib/db.js';
import { relativeDay } from '../src/lib/time.js';

describe('last opened', () => {
  it('old recipes and backups without the field count as never opened', () => {
    expect(normaliseRecipe({ id: 'old', title: 'Old' }).lastOpenedAt).toBeNull();
    expect(normaliseRecipe({ id: 'bad', lastOpenedAt: 'yesterday' }).lastOpenedAt).toBeNull();
    expect(normaliseRecipe({ id: 'ok', lastOpenedAt: 1700000000000 }).lastOpenedAt).toBe(1700000000000);
  });

  it('records the opening without changing the edit time, and returns the previous opening', async () => {
    const saved = await saveRecipe({ ...emptyRecipe(), title: 'Pizza' });
    expect(await markOpened(saved.id, 1000)).toBeNull();
    expect(await markOpened(saved.id, 2000)).toBe(1000);
    const r = await getRecipe(saved.id);
    expect(r.lastOpenedAt).toBe(2000);
    expect(r.updatedAt).toBe(saved.updatedAt);
    expect(await markOpened('missing')).toBeNull();
  });
});

describe('relativeDay', () => {
  const now = new Date(2026, 11, 17, 21, 0).getTime();
  const daysAgo = (n) => new Date(2026, 11, 17 - n, 9, 0).getTime();
  it.each([
    [0, 'en', 'today'],
    [1, 'en', 'yesterday'],
    [3, 'en', '3 days ago'],
    [14, 'en', '2 weeks ago'],
    [90, 'en', '3 months ago'],
    [362, 'en', 'last year'],
    [800, 'en', '2 years ago'],
    [0, 'fi', 'tänään'],
    [1, 'fi', 'eilen'],
    [3, 'fi', '3 päivää sitten'],
  ])('%i days ago in %s', (n, lang, text) => expect(relativeDay(daysAgo(n), lang, now)).toBe(text));

  it('treats a time in the future (clock changes) as today', () => {
    expect(relativeDay(now + 5 * 86400000, 'en', now)).toBe('today');
  });
});
