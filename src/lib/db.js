// All data is stored in the browser's IndexedDB, on this device only.
import { openDB } from 'idb';
import { newId } from './id.js';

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
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

export async function listRecipes() {
  const all = await (await db()).getAll('recipes');
  return all.sort((a, b) => a.title.localeCompare(b.title));
}

export async function getRecipe(id) {
  return (await db()).get('recipes', id);
}

export async function saveRecipe(recipe) {
  const r = { ...recipe, updatedAt: Date.now() };
  await (await db()).put('recipes', r);
  notify();
  return r;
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
  const tx = d.transaction(['recipes', 'images'], 'readwrite');
  if (r) for (const imgId of imageIdsOf(r)) tx.objectStore('images').delete(imgId);
  tx.objectStore('recipes').delete(id);
  await tx.done;
  notify();
}

export async function putImage(blob) {
  const id = newId();
  await (await db()).put('images', { id, blob, type: blob.type });
  return id;
}

export async function putImageWithId(id, blob) {
  await (await db()).put('images', { id, blob, type: blob.type });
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

/** Removes stored pictures that no recipe uses any more. */
export async function cleanupOrphanImages() {
  const used = new Set((await listRecipes()).flatMap(imageIdsOf));
  const d = await db();
  const keys = await d.getAllKeys('images');
  const orphans = keys.filter((k) => !used.has(k));
  if (orphans.length) await deleteImages(orphans);
  return orphans.length;
}
