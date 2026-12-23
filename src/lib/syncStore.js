// Notes for the Google Drive sync: which recipes were deleted, what has been synced, and safety copies.
//
// They are in a database of their own, so the recipes' database keeps its format and older versions
// of the app can still open it.
import { openDB } from 'idb';

let dbPromise;
function db() {
  dbPromise ??= openDB('kokkivihko-sync', 1, {
    upgrade(d) {
      d.createObjectStore('deleted'); // recipe id → time of deletion
      d.createObjectStore('meta');
      d.createObjectStore('copies'); // see addCopies
    },
  });
  return dbPromise;
}

export const getMeta = async (key) => (await db()).get('meta', key);
export const setMeta = async (key, value) => (await db()).put('meta', value, key);
export async function clearMeta(...keys) {
  const tx = (await db()).transaction('meta', 'readwrite');
  for (const k of keys) tx.store.delete(k);
  await tx.done;
}

/** Deletion marks: without them, another device would bring a deleted recipe back. */
export async function markDeleted(marks) {
  const tx = (await db()).transaction('deleted', 'readwrite');
  for (const [id, at] of Object.entries(marks)) {
    if (at > ((await tx.store.get(id)) ?? 0)) tx.store.put(at, id);
  }
  await tx.done;
}
export const deletedAt = async (id) => (await db()).get('deleted', id);
export const unmarkDeleted = async (id) => (await db()).delete('deleted', id);
export const clearDeleted = async () => (await db()).clear('deleted');
export async function allDeleted() {
  const tx = (await db()).transaction('deleted');
  const [ids, times] = await Promise.all([tx.store.getAllKeys(), tx.store.getAll()]);
  return Object.fromEntries(ids.map((id, i) => [id, times[i]]));
}

const listeners = new Set();
export function onCopiesChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const notify = () => listeners.forEach((fn) => fn());

/**
 * Safety copies: when the same recipe was changed in two places, the version that did not stay is kept
 * here on this device until the user takes it back or deletes it.
 */
export async function addCopies(recipes) {
  if (!recipes.length) return;
  const tx = (await db()).transaction('copies', 'readwrite');
  for (const recipe of recipes) {
    const key = `${recipe.id}@${recipe.updatedAt}`;
    tx.store.put({ key, recipe, savedAt: Date.now() }, key);
  }
  await tx.done;
  notify();
}
export const listCopies = async () => (await (await db()).getAll('copies')).sort((a, b) => b.savedAt - a.savedAt);
export async function removeCopy(key) {
  await (await db()).delete('copies', key);
  notify();
}
