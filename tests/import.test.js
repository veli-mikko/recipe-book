import { describe, expect, it } from 'vitest';
import { parseRecipeFromHtml } from '../src/lib/importRecipe.js';
import { parseIngredientLine } from '../src/lib/ingredients.js';
import { ingredientsFor, stepsFor } from '../src/lib/variations.js';

describe('parseIngredientLine', () => {
  it.each([
    ['2 dl maitoa', '2 dl', 'maitoa'],
    ['1 1/2 tl suolaa', '1 1/2 tl', 'suolaa'],
    ['½ cup sugar', '½ cup', 'sugar'],
    ['400 g tomaattimurskaa', '400 g', 'tomaattimurskaa'],
    ['3 eggs', '3', 'eggs'],
    ['salt and pepper', '', 'salt and pepper'],
    ['2-3 valkosipulinkynttä', '2-3', 'valkosipulinkynttä'],
    ['1 l vettä', '1 l', 'vettä'],
    ['1 lime', '1', 'lime'],
  ])('%s', (line, amount, name) => {
    const r = parseIngredientLine(line);
    expect(r.amount).toBe(amount);
    expect(r.name).toBe(name);
  });
  it('reads a substitute in brackets', () => {
    expect(parseIngredientLine('2 dl maitoa (tai kauramaitoa)')).toMatchObject({
      amount: '2 dl', name: 'maitoa', note: 'tai kauramaitoa',
    });
  });
});

describe('parseRecipeFromHtml', () => {
  const html = `<html><head><title>Page</title>
  <script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebPage', name: 'x' },
      {
        '@type': ['Recipe'],
        name: 'Pizza &amp; friends',
        image: [{ url: '/img/pizza.jpg' }],
        recipeYield: ['4 annosta'],
        totalTime: 'PT1H15M',
        recipeIngredient: ['5 dl vehnäjauhoja', '25 g hiivaa'],
        recipeCategory: 'Pääruoka',
        keywords: 'pizza, italia',
        recipeInstructions: [
          { '@type': 'HowToSection', name: 'Pohja', itemListElement: [{ '@type': 'HowToStep', text: 'Sekoita.' }] },
          { '@type': 'HowToStep', text: 'Paista <b>15 min</b>.' },
        ],
      },
    ],
  })}</script></head><body></body></html>`;

  it('reads schema.org recipe data', () => {
    const r = parseRecipeFromHtml(html, 'https://example.com/r/1');
    expect(r.found).toBe(true);
    expect(r.title).toBe('Pizza & friends');
    expect(r.servings).toBe('4');
    expect(r.time).toBe('1 h 15 min');
    expect(r.ingredients.map((i) => [i.amount, i.name])).toEqual([['5 dl', 'vehnäjauhoja'], ['25 g', 'hiivaa']]);
    expect(r.steps).toBe('Pohja:\nSekoita.\nPaista 15 min.');
    expect(r.tags).toEqual(['pääruoka', 'pizza', 'italia']);
    expect(r.imageUrl).toBe('https://example.com/img/pizza.jpg');
  });

  it('falls back to page title when there is no recipe data', () => {
    const r = parseRecipeFromHtml('<html><head><meta property="og:title" content="Hello"></head></html>', 'https://e.com');
    expect(r.found).toBe(false);
    expect(r.title).toBe('Hello');
  });
});

describe('variations', () => {
  const recipe = {
    ingredients: [{ id: 'a', name: 'dough' }, { id: 'b', name: 'tomato sauce' }, { id: 'c', name: 'cheese' }],
    steps: 'Make dough\nBake',
    variations: [{ id: 'v', name: 'Bianca', add: [{ id: 'd', name: 'ricotta' }], removeIds: ['b'], steps: 'Add basil' }],
  };
  it('marks added and left-out ingredients', () => {
    expect(ingredientsFor(recipe, 'v').map((i) => `${i.name}:${i.status}`)).toEqual([
      'dough:base', 'tomato sauce:removed', 'cheese:base', 'ricotta:added',
    ]);
    expect(ingredientsFor(recipe, '').every((i) => i.status === 'base')).toBe(true);
  });
  it('appends extra steps', () => {
    expect(stepsFor(recipe, 'v')).toEqual({ base: ['Make dough', 'Bake'], extra: ['Add basil'] });
  });
});
