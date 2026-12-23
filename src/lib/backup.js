// Saves everything (recipes and pictures) into one file, and restores from it.
import { listRecipes, allImages, restoreRecipe, putImageWithId, normaliseRecipe } from './db.js';
import { blobToDataUrl, dataUrlToBlob } from './images.js';
import { markBackupSaved } from './backupReminder.js';

export async function buildBackup() {
  const recipes = await listRecipes();
  const images = await Promise.all(
    (await allImages()).map(async (img) => ({ id: img.id, dataUrl: await blobToDataUrl(img.blob) })),
  );
  return { app: 'recipe-book', version: 1, exportedAt: new Date().toISOString(), recipes, images };
}

/**
 * Saves the backup file. Returns true when it was saved or shared, false when the user cancelled
 * the phone's share menu. A successful save is remembered for the backup reminder.
 */
export async function downloadBackup() {
  const data = await buildBackup();
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const name = `kokkivihko-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([blob], name, { type: 'application/json' });
  // On phones, offer the share sheet (save to Files, Drive, email…) when available.
  let shareFailed = false;
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      markBackupSaved();
      return true;
    } catch (e) {
      if (e?.name === 'AbortError') return false;
      shareFailed = true;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  // A plain download cannot report whether the file was kept; the browser saves it by itself.
  // If the share menu failed first (it can on iPhone), it is unsure whether anything was kept,
  // so the reminder is not reset.
  if (shareFailed) return false;
  markBackupSaved();
  return true;
}

/**
 * Adds the backup's recipes. If some of them have been changed on this device after the backup was made,
 * askReplace(count) decides whether the backup's versions replace them. Returns the number restored.
 */
export async function restoreBackup(file, askReplace = () => true) {
  const data = JSON.parse(await file.text());
  // Restoring onto an empty device adds nothing that is not already in the backup file,
  // so that file counts as the latest backup (dated when it was made).
  const wasEmpty = (await listRecipes()).length === 0;
  if (data?.app !== 'recipe-book' || !Array.isArray(data.recipes)) throw new Error('not a backup');
  const recipes = data.recipes.filter((r) => r && typeof r === 'object').map(normaliseRecipe);
  for (const img of Array.isArray(data.images) ? data.images : []) {
    if (typeof img?.id === 'string' && /^data:image\//.test(img?.dataUrl ?? '')) {
      await putImageWithId(img.id, await dataUrlToBlob(img.dataUrl));
    }
  }
  const here = new Map((await listRecipes()).map((r) => [r.id, r]));
  const isNewerHere = (r) => here.get(r.id)?.updatedAt > r.updatedAt;
  const newer = recipes.filter(isNewerHere).length;
  const chosen = newer && !askReplace(newer) ? recipes.filter((r) => !isNewerHere(r)) : recipes;
  for (const r of chosen) await restoreRecipe(r);
  if (wasEmpty) {
    const made = Date.parse(data.exportedAt);
    markBackupSaved(Number.isFinite(made) && made > 0 ? Math.min(made, Date.now()) : Date.now());
  }
  return chosen.length;
}
