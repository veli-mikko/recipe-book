// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { linkFromText, linkSeen, markLinkSeen, recipeWithLink, sameLink } from '../src/lib/clipboard.js';
import { dict } from '../src/i18n.jsx';

describe('copied link detection', () => {
  beforeEach(() => localStorage.clear());

  it('finds a link in copied text', () => {
    expect(linkFromText('https://www.valio.fi/reseptit/pizza/')).toBe('https://www.valio.fi/reseptit/pizza/');
    expect(linkFromText('Katso tämä! https://www.k-ruoka.fi/reseptit/lasagne kiva')).toBe('https://www.k-ruoka.fi/reseptit/lasagne');
    expect(linkFromText('  valio.fi/reseptit/pizza ')).toBe('https://valio.fi/reseptit/pizza');
  });

  it('when looking by itself, offers only full http(s) links', () => {
    expect(linkFromText('notes.txt', { strict: true })).toBe('');
    expect(linkFromText('valio.fi/reseptit/pizza', { strict: true })).toBe('');
    expect(linkFromText('buy milk and eggs', { strict: true })).toBe('');
    expect(linkFromText('https://www.valio.fi/x', { strict: true })).toBe('https://www.valio.fi/x');
  });

  it('after a Paste tap, accepts addresses without https:// but not file names', () => {
    expect(linkFromText('www.valio.fi')).toBe('https://www.valio.fi/');
    expect(linkFromText('notes.txt')).toBe('');
    expect(linkFromText('Kiitos, tämä oli hyvä.')).toBe('');
  });

  it('ignores empty, very long and non-web text', () => {
    expect(linkFromText('')).toBe('');
    expect(linkFromText(null)).toBe('');
    expect(linkFromText('javascript:alert(1)')).toBe('');
    expect(linkFromText(`https://a.fi/${'x'.repeat(5000)}`)).toBe('');
  });

  it('does not offer the same link twice', () => {
    expect(linkSeen('https://a.fi/1')).toBe(false);
    markLinkSeen('https://a.fi/1');
    expect(linkSeen('https://a.fi/1')).toBe(true);
    for (let i = 0; i < 30; i++) markLinkSeen(`https://b.fi/${i}`);
    expect(linkSeen('https://b.fi/29')).toBe(true);
    expect(linkSeen('https://a.fi/1')).toBe(false); // only the latest 20 are kept
  });

  it('recognises a link that is already saved as a recipe', () => {
    expect(sameLink('https://www.valio.fi/r/pizza/', 'http://valio.fi/r/pizza#top')).toBe(true);
    expect(sameLink('https://valio.fi/r/pizza', 'https://valio.fi/r/lasagne')).toBe(false);
    const recipes = [{ id: '1', title: 'Pizza', sourceUrl: 'https://www.valio.fi/r/pizza/' }, { id: '2', sourceUrl: '' }];
    expect(recipeWithLink(recipes, 'https://valio.fi/r/pizza').id).toBe('1');
    expect(recipeWithLink(recipes, 'https://valio.fi/r/other')).toBeNull();
  });

  it('has the paste texts in Finnish and English', () => {
    for (const k of ['pasteAndImport', 'clipOffer', 'clipPasteBtn', 'clipFound', 'clipImport', 'clipExisting', 'clipOpen', 'clipImportAgain', 'clipNoLink', 'clipDenied', 'clipDeniedList', 'clipPrivacy']) {
      expect(dict.fi[k], k).toBeTruthy();
      expect(dict.en[k], k).toBeTruthy();
    }
  });
});
