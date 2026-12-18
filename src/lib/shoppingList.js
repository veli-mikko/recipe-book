import { ingredientToText } from './ingredients.js';

/** Ingredients that can go on a shopping list: everything shown for the recipe except items the variation leaves out. */
export function shoppableIngredients(ingredients) {
  return ingredients.filter((i) => i.status !== 'removed' && (i.name || i.amount));
}

/** "Pizza · Margarita\n• 2 dl maitoa (tai kauramaitoa)\n• …" */
export function shoppingListText(heading, items) {
  const lines = items.map((i) => {
    const text = ingredientToText(i);
    return `• ${i.note ? `${text} (${i.note})` : text}`;
  });
  return [heading, ...lines].filter(Boolean).join('\n');
}

/**
 * Opens the phone's Share menu with the text. Falls back to copying.
 * Returns 'shared', 'cancelled', 'copied' or 'failed'.
 */
export async function shareOrCopy(text, nav = globalThis.navigator) {
  if (nav?.share) {
    try {
      await nav.share({ text });
      return 'shared';
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled';
      // Otherwise fall through to copying (e.g. share not allowed in this browser).
    }
  }
  try {
    await nav.clipboard.writeText(text);
    return 'copied';
  } catch {
    return 'failed';
  }
}
