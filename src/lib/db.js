// All data is stored in the browser's IndexedDB on this device. If the user connects Google Drive,
// sync.js also keeps a copy in the user's own Drive.
import { openDB } from 'idb';
import { newId } from './id.js';
import { markDataChanged } from './backupReminder.js';
import { allDeleted, deletedAt, markDeleted, unmarkDeleted } from './syncStore.js';

const DB_NAME = 'recipe-book';
let dbPromise;

function db() {
  dbPromise ??= openDB(DB_NAME, 1, {
    upgrade(d) {
      d.createObjectStore('recipes', { keyPath: 'id' });
      d.createObjectStore('images', { keyPath: 'id' });
    },
  });
  return dbPromise;
}

const listeners = new Set();
export function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const notify = () => listeners.forEach((fn) => fn());

export function emptyRecipe() {
  return {
    id: newId(),
    title: '',
    description: '',
    servings: '',
    time: '',
    tags: [],
    sourceUrl: '',
    ingredients: [],
    steps: '',
    notes: '',
    dishPhotoId: null,
    screenshotIds: [],
    variations: [],
    favourite: false,
    lastOpenedAt: null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

const str = (v) => (v == null ? '' : String(v));
const arr = (v) => (Array.isArray(v) ? v : []);
const ingredient = (i) => ({ id: str(i?.id) || newId(), amount: str(i?.amount), name: str(i?.name), note: str(i?.note) });

/** Fills in anything missing, so a recipe from an old or damaged backup cannot break the app. */
export function normaliseRecipe(r) {
  const base = emptyRecipe();
  return {
    ...base,
    ...r,
    id: str(r?.id) || base.id,
    title: str(r?.title),
    description: str(r?.description),
    servings: str(r?.servings),
    time: str(r?.time),
    sourceUrl: str(r?.sourceUrl),
    steps: str(r?.steps),
    notes: str(r?.notes),
    tags: arr(r?.tags).map(str).filter(Boolean),
    ingredients: arr(r?.ingredients).map(ingredient),
    screenshotIds: arr(r?.screenshotIds).map(str).filter(Boolean),
    dishPhotoId: r?.dishPhotoId ? str(r.dishPhotoId) : null,
    favourite: Boolean(r?.favourite),
    lastOpenedAt: Number.isFinite(r?.lastOpenedAt) && r.lastOpenedAt > 0 ? r.lastOpenedAt : null,
    variations: arr(r?.variations).map((v) => ({
      id: str(v?.id) || newId(),
      name: str(v?.name),
      add: arr(v?.add).map(ingredient),
      removeIds: arr(v?.removeIds).map(str),
      steps: str(v?.steps),
      notes: str(v?.notes),
      dishPhotoId: v?.dishPhotoId ? str(v.dishPhotoId) : null,
    })),
  };
}

export async function listRecipes() {
  const all = (await (await db()).getAll('recipes')).map(normaliseRecipe);
  return all.sort((a, b) => a.title.localeCompare(b.title));
}

export async function getRecipe(id) {
  const r = await (await db()).get('recipes', id);
  return r ? normaliseRecipe(r) : undefined;
}

const time = (v) => (Number.isFinite(v) && v > 0 ? v : 0);

/** A change always gets a later time than the version it replaces, even if another device's clock is ahead. */
export async function saveRecipe(recipe) {
  const d = await db();
  const before = Math.max(time((await d.get('recipes', recipe.id))?.updatedAt), time(await deletedAt(recipe.id)));
  const r = { ...recipe, updatedAt: Math.max(Date.now(), before + 1) };
  await d.put('recipes', r);
  await unmarkDeleted(r.id);
  markDataChanged();
  notify();
  return r;
}

/**
 * Restores a recipe from a backup file. A recipe this device does not know keeps the time it was last
 * changed, so that an old backup does not override newer changes made on the user's other devices.
 */
export async function restoreRecipe(recipe) {
  const d = await db();
  const existing = await d.get('recipes', recipe.id);
  const known = existing ? existing.updatedAt !== recipe.updatedAt : Boolean(await deletedAt(recipe.id));
  if (known || !time(recipe.updatedAt)) return saveRecipe(recipe);
  await d.put('recipes', recipe);
  markDataChanged();
  notify();
  return recipe;
}

/**
 * Records that a recipe was opened now. Stored on this device (and in backups). Not an edit, so
 * updatedAt stays as it is. Returns the previous opening time (or null if never opened before).
 */
export async function markOpened(id, now = Date.now()) {
  const d = await db();
  const tx = d.transaction('recipes', 'readwrite');
  const r = await tx.store.get(id);
  if (!r) {
    await tx.done;
    return null;
  }
  const previous = normaliseRecipe(r).lastOpenedAt;
  await tx.store.put({ ...r, lastOpenedAt: now });
  await tx.done;
  notify();
  return previous;
}

/** All image ids a recipe refers to (its own and its variations'). */
export function imageIdsOf(recipe) {
  return [
    recipe.dishPhotoId,
    ...(recipe.screenshotIds ?? []),
    ...(recipe.variations ?? []).map((v) => v.dishPhotoId),
  ].filter(Boolean);
}

export async function deleteRecipe(id) {
  const d = await db();
  const r = await d.get('recipes', id);
  // The mark is written first: if the app closes in between, the next sync finishes the deletion.
  await markDeleted({ [id]: Math.max(Date.now(), time(r?.updatedAt) + 1) });
  const tx = d.transaction(['recipes', 'images'], 'readwrite');
  if (r) for (const imgId of imageIdsOf(r)) tx.objectStore('images').delete(imgId);
  tx.objectStore('recipes').delete(id);
  await tx.done;
  markDataChanged();
  notify();
}

export async function putImage(blob) {
  const id = newId();
  await (await db()).put('images', { id, blob, type: blob.type, createdAt: Date.now() });
  return id;
}

export async function putImageWithId(id, blob) {
  await (await db()).put('images', { id, blob, type: blob.type, createdAt: Date.now() });
}

export async function getImage(id) {
  return (await db()).get('images', id);
}

export async function deleteImages(ids) {
  const d = await db();
  const tx = d.transaction('images', 'readwrite');
  for (const id of ids) tx.store.delete(id);
  await tx.done;
}

export async function allImages() {
  return (await db()).getAll('images');
}

// A picture is stored as soon as it is picked, before the recipe is saved. The phone may reload
// the page meanwhile (e.g. while the camera is open), so only clean up pictures older than this.
const ORPHAN_GRACE_MS = 2 * 24 * 60 * 60 * 1000;

/** Removes stored pictures that no recipe has used for a while. */
export async function cleanupOrphanImages(now = Date.now()) {
  const used = new Set((await listRecipes()).flatMap(imageIdsOf));
  const d = await db();
  const orphans = [];
  let cursor = await d.transaction('images').store.openCursor();
  while (cursor) {
    const img = cursor.value;
    if (!used.has(img.id) && now - (img.createdAt ?? 0) > ORPHAN_GRACE_MS) orphans.push(img.id);
    cursor = await cursor.continue();
  }
  if (orphans.length) await deleteImages(orphans);
  return orphans.length;
}

/** The recipes exactly as stored, in id order, and the deletion marks. Used by the Google Drive sync. */
export async function syncSnapshot() {
  const deleted = await allDeleted();
  const recipes = (await (await db()).getAll('recipes')).filter((r) => !(deleted[r.id] >= time(r.updatedAt)));
  return { recipes, deleted };
}

/**
 * Merges recipes and deletion marks from another device. For each recipe the latest change stays,
 * whether it was an edit or a deletion. Returns true when something changed on this device.
 */
export async function mergeFromSync({ recipes = [], deleted = {} }) {
  await markDeleted(Object.fromEntries(Object.entries(deleted).filter(([, at]) => time(at))));
  const marks = await allDeleted();
  const d = await db();
  const tx = d.transaction(['recipes', 'images'], 'readwrite');
  const store = tx.objectStore('recipes');
  let changed = false;
  for (const raw of recipes) {
    if (typeof raw?.id !== 'string' || !raw.id) continue;
    const theirs = { ...normaliseRecipe(raw), updatedAt: time(raw.updatedAt) };
    if (marks[theirs.id] >= theirs.updatedAt) continue;
    const mine = await store.get(theirs.id);
    const newer = !mine || theirs.updatedAt > time(mine.updatedAt) ? theirs : mine;
    // Opening a recipe is not an edit, so the latest opening is kept separately.
    const lastOpenedAt = Math.max(time(mine?.lastOpenedAt), time(theirs.lastOpenedAt)) || null;
    if (newer === mine && lastOpenedAt === (mine.lastOpenedAt ?? null)) continue;
    await store.put({ ...newer, lastOpenedAt });
    changed = true;
  }
  for (const r of await store.getAll()) {
    if (!(marks[r.id] >= time(r.updatedAt))) continue;
    for (const imgId of imageIdsOf(r)) tx.objectStore('images').delete(imgId);
    store.delete(r.id);
    changed = true;
  }
  await tx.done;
  if (changed) {
    markDataChanged();
    notify();
  }
  return changed;
}

/** Tells the open pages that pictures have arrived. */
export const picturesArrived = notify;

export const storedImageIds = async () => (await db()).getAllKeys('images');
