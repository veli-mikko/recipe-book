/**
 * Builds the ingredient list shown for a variation:
 * base ingredients (some marked as left out) followed by the variation's own extra ingredients.
 */
export function ingredientsFor(recipe, variationId) {
  const v = recipe.variations?.find((x) => x.id === variationId);
  const base = recipe.ingredients ?? [];
  if (!v) return base.map((i) => ({ ...i, status: 'base' }));
  const removed = new Set(v.removeIds ?? []);
  return [
    ...base.map((i) => ({ ...i, status: removed.has(i.id) ? 'removed' : 'base' })),
    ...(v.add ?? []).map((i) => ({ ...i, status: 'added' })),
  ];
}

export function stepsFor(recipe, variationId) {
  const lines = (s) => (s ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  const v = recipe.variations?.find((x) => x.id === variationId);
  return { base: lines(recipe.steps), extra: v ? lines(v.steps) : [] };
}
