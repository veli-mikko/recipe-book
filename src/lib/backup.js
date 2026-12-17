// Saves everything (recipes and pictures) into one file, and restores from it.
import { listRecipes, allImages, saveRecipe, putImageWithId } from './db.js';
import { blobToDataUrl, dataUrlToBlob } from './images.js';

export async function buildBackup() {
  const recipes = await listRecipes();
  const images = await Promise.all(
    (await allImages()).map(async (img) => ({ id: img.id, dataUrl: await blobToDataUrl(img.blob) })),
  );
  return { app: 'recipe-book', version: 1, exportedAt: new Date().toISOString(), recipes, images };
}

export async function downloadBackup() {
  const data = await buildBackup();
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const name = `recipe-book-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([blob], name, { type: 'application/json' });
  // On phones, offer the share sheet (save to Files, Drive, email…) when available.
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return;
    } catch (e) {
      if (e?.name === 'AbortError') return;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

/** Adds the backup's recipes; a recipe with the same id is replaced by the backup's copy. */
export async function restoreBackup(file) {
  const data = JSON.parse(await file.text());
  if (data?.app !== 'recipe-book' || !Array.isArray(data.recipes)) throw new Error('not a backup');
  for (const img of data.images ?? []) {
    await putImageWithId(img.id, await dataUrlToBlob(img.dataUrl));
  }
  for (const r of data.recipes) await saveRecipe(r);
  return data.recipes.length;
}
