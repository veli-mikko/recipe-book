import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { normaliseUrl, safeHttpUrl } from '../src/lib/url.js';
import { cleanupOrphanImages, getImage, normaliseRecipe, putImage, saveRecipe, emptyRecipe } from '../src/lib/db.js';

describe('links', () => {
  it.each([
    ['https://a.fi/x', 'https://a.fi/x'],
    ['www.k-ruoka.fi/reseptit/pizza', 'https://www.k-ruoka.fi/reseptit/pizza'],
    ['Katso tämä https://valio.fi/r/1 hyvä', 'https://valio.fi/r/1'],
    ['just words', ''],
    ['Kotiliesi 3.2024', ''],
    ['(https://a.fi/x)', 'https://a.fi/x'],
    ['katso valio.fi/r/1.', 'https://valio.fi/r/1'],
  ])('normaliseUrl(%s)', (input, out) => expect(normaliseUrl(input)).toBe(out));

  it('allows only web links', () => {
    expect(safeHttpUrl('javascript:alert(1)')).toBe('');
    expect(safeHttpUrl('https://a.fi/')).toBe('https://a.fi/');
    expect(safeHttpUrl('')).toBe('');
  });
});

describe('normaliseRecipe', () => {
  it('fills in missing fields from a damaged backup', () => {
    const r = normaliseRecipe({ id: 'a', variations: [{ name: 'X' }], ingredients: [{ name: 'flour' }] });
    expect(r.title).toBe('');
    expect(r.tags).toEqual([]);
    expect(r.variations[0]).toMatchObject({ name: 'X', add: [], removeIds: [], steps: '' });
    expect(r.ingredients[0]).toMatchObject({ name: 'flour', amount: '', note: '' });
    expect(r.ingredients[0].id).toBeTruthy();
  });
});

describe('cleanupOrphanImages', () => {
  it('keeps new unsaved pictures but removes old unused ones', async () => {
    const blob = new Blob(['x'], { type: 'image/png' });
    const fresh = await putImage(blob);
    const used = await putImage(blob);
    await saveRecipe({ ...emptyRecipe(), title: 'T', dishPhotoId: used });
    expect(await cleanupOrphanImages()).toBe(0);
    expect(await getImage(fresh)).toBeTruthy();
    // three days later, the unsaved picture is removed but the used one stays
    expect(await cleanupOrphanImages(Date.now() + 3 * 864e5)).toBe(1);
    expect(await getImage(fresh)).toBeUndefined();
    expect(await getImage(used)).toBeTruthy();
  });
});

import { helperTemplate } from '../src/lib/importRecipe.js';
describe('helperTemplate', () => {
  it.each([
    ['https://recipe-proxy.me.workers.dev', 'https://recipe-proxy.me.workers.dev/?url={url}'],
    ['recipe-proxy.me.workers.dev/', 'https://recipe-proxy.me.workers.dev/?url={url}'],
    ['https://x.dev/?q={url}', 'https://x.dev/?q={url}'],
    ['  ', ''],
  ])('%s', (input, out) => expect(helperTemplate(input)).toBe(out));
});

import { DEFAULT_HELPER, getHelper, setHelper } from '../src/lib/importRecipe.js';
describe('getHelper', () => {
  it('carries over the own helper from the first version', () => {
    localStorage.clear();
    localStorage.setItem('proxies', JSON.stringify(['https://corsproxy.io/?url={url}', 'https://me.workers.dev/?url={url}']));
    expect(getHelper()).toBe('https://me.workers.dev/?url={url}');
    localStorage.clear();
    localStorage.setItem('proxies', JSON.stringify(['https://corsproxy.io/?url={url}']));
    expect(getHelper()).toBe(DEFAULT_HELPER);
  });
  it('uses the built-in helper unless another is saved, and returns to it when cleared', () => {
    localStorage.clear();
    expect(getHelper()).toBe(DEFAULT_HELPER);
    expect(setHelper('other.workers.dev')).toBe('https://other.workers.dev/?url={url}');
    expect(getHelper()).toBe('https://other.workers.dev/?url={url}');
    expect(setHelper('')).toBe(DEFAULT_HELPER);
    setHelper('https://recipe-proxy.velimikkoikonen.workers.dev');
    expect(localStorage.getItem('linkHelper')).toBeNull();
  });
});

describe('more link cleanup', () => {
  it('finds a bare link in brackets', () => expect(normaliseUrl('Valion sivut (valio.fi/r/2).')).toBe('https://valio.fi/r/2'));
});
