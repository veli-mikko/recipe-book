// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { markWelcomeSeen, welcomeSeen, welcomeText } from '../src/welcomeText.js';

describe('welcome page', () => {
  beforeEach(() => localStorage.clear());

  it('is shown until the user has dismissed it once', () => {
    expect(welcomeSeen()).toBe(false);
    markWelcomeSeen();
    expect(welcomeSeen()).toBe(true);
  });

  it('has the same texts in Finnish and English', () => {
    expect(Object.keys(welcomeText.fi).sort()).toEqual(Object.keys(welcomeText.en).sort());
    for (const lang of ['fi', 'en']) for (const v of Object.values(welcomeText[lang])) expect(v.trim()).not.toBe('');
  });
});
