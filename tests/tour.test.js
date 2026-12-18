// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { setTourPending, tourPending, tourSteps, tourText } from '../src/tourText.js';

describe('spotlight tour', () => {
  beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = '';
  });

  it('is only pending after a new user finishes the welcome page', () => {
    expect(tourPending()).toBe(false);
    setTourPending(true);
    expect(tourPending()).toBe(true);
    setTourPending(false);
    expect(tourPending()).toBe(false);
  });

  it('has the same texts in Finnish and English', () => {
    expect(Object.keys(tourText.fi).sort()).toEqual(Object.keys(tourText.en).sort());
    for (const lang of ['fi', 'en']) for (const v of Object.values(tourText[lang])) expect(v.trim()).not.toBe('');
  });

  it('shows five steps on a full list', () => {
    document.body.innerHTML = ['search', 'sort', 'add', 'recipe', 'menu'].map((k) => `<div data-tour="${k}"></div>`).join('');
    const steps = tourSteps(tourText.fi);
    expect(steps.map((s) => s.element)).toEqual(['search', 'sort', 'add', 'recipe', 'menu'].map((k) => `[data-tour="${k}"]`));
  });

  it('leaves out sorting and centres the recipe tip when there are no recipes', () => {
    document.body.innerHTML = ['search', 'add', 'menu'].map((k) => `<div data-tour="${k}"></div>`).join('');
    const steps = tourSteps(tourText.en);
    expect(steps).toHaveLength(4);
    expect(steps[2]).toEqual({ title: tourText.en.recipeTitle, text: tourText.en.recipeTextEmpty });
  });
});
