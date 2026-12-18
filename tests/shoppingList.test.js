import { describe, expect, it, vi } from 'vitest';
import { ingredientsFor } from '../src/lib/variations.js';
import { shareOrCopy, shoppableIngredients, shoppingListText } from '../src/lib/shoppingList.js';

const pizza = {
  ingredients: [
    { id: 'a', amount: '2 dl', name: 'maitoa', note: 'tai kauramaitoa' },
    { id: 'b', amount: '', name: 'kinkkua', note: '' },
    { id: 'c', amount: '', name: '', note: '' },
  ],
  variations: [{ id: 'v', name: 'Kasvis', removeIds: ['b'], add: [{ id: 'd', amount: '1', name: 'paprika', note: '' }] }],
};

describe('shopping list', () => {
  it('leaves out items the variation removes and empty rows', () => {
    const items = shoppableIngredients(ingredientsFor(pizza, 'v'));
    expect(items.map((i) => i.id)).toEqual(['a', 'd']);
  });

  it('builds a bulleted message with a heading', () => {
    const items = shoppableIngredients(ingredientsFor(pizza, 'v'));
    expect(shoppingListText('Pizza · Kasvis', items)).toBe('Pizza · Kasvis\n• 2 dl maitoa (tai kauramaitoa)\n• 1 paprika');
  });

  it('uses the Share menu when available', async () => {
    const share = vi.fn().mockResolvedValue();
    expect(await shareOrCopy('x', { share })).toBe('shared');
    expect(share).toHaveBeenCalledWith({ text: 'x' });
  });

  it('does nothing more when the user cancels sharing', async () => {
    const writeText = vi.fn();
    const err = Object.assign(new Error('no'), { name: 'AbortError' });
    expect(await shareOrCopy('x', { share: vi.fn().mockRejectedValue(err), clipboard: { writeText } })).toBe('cancelled');
    expect(writeText).not.toHaveBeenCalled();
  });

  it('copies when sharing is not available', async () => {
    const writeText = vi.fn().mockResolvedValue();
    expect(await shareOrCopy('x', { clipboard: { writeText } })).toBe('copied');
    expect(writeText).toHaveBeenCalledWith('x');
  });

  it('reports failure when neither works', async () => {
    expect(await shareOrCopy('x', {})).toBe('failed');
  });
});
