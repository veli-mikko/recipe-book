// All data is stored in the browser's IndexedDB on this device. If the user connects Google Drive,
// sync.js also keeps a copy in the user's own Drive.
import { openDB } from 'idb';
import { newId } from './id.js';
import { markDataChanged } from './backupReminder.js';
import { addCopies, allDeleted, deletedAt, getMeta, listCopies, markDeleted, setMeta, unmarkDeleted } from './syncStore.js';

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

/**
 * A change always gets a later time than the version it replaces, even if another device's clock is ahead.
 * In that case the time gets a random part, so that two devices do not give the same time to different changes.
 */
function laterThan(before) {
  const now = Date.now();
  return now > before ? now : before + 1 + Math.floor(Math.random() * 1000);
}

/**
 * Saves what `change` makes of the recipe as it is stored now (undefined: nothing is saved). Reading and
 * writing are one step, so a version that a sync brings at the same moment is not written over unnoticed.
 */
async function change(id, make) {
  const mark = time(await deletedAt(id));
  const tx = (await db()).transaction('recipes', 'readwrite');
  const stored = await tx.store.get(id);
  const made = make(stored && normaliseRecipe(stored));
  const r = made && { ...made, updatedAt: laterThan(Math.max(time(stored?.updatedAt), mark)) };
  if (r) tx.store.put(r);
  await tx.done;
  if (!r) return undefined;
  await unmarkDeleted(id);
  markDataChanged();
  notify();
  return r;
}

export const saveRecipe = (recipe) => change(recipe.id, () => recipe);

/** Changes some fields of a recipe as it is stored now, so a page that shows an older version cannot bring it back. */
export const updateRecipe = (id, patch) => change(id, (r) => r && { ...r, ...patch });

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Saves the edit page. `base` is the recipe as it was when the page was opened. If the recipe has changed
 * since then (a sync from another device), only the fields edited on the page are written over it.
 * If both changed the same field, the page wins and the other version is kept as a safety copy.
 */
export async function saveEdited(recipe, base) {
  let replaced;
  const saved = await change(recipe.id, (current) => {
    if (!current || !base || current.updatedAt === base.updatedAt) return recipe;
    const result = { ...current };
    for (const k of Object.keys(recipe)) {
      if (['updatedAt', 'lastOpenedAt'].includes(k) || same(recipe[k], base[k])) continue;
      if (!same(current[k], base[k]) && !same(current[k], recipe[k])) replaced = current;
      result[k] = recipe[k];
    }
    return result;
  });
  if (replaced) await addCopies([replaced]);
  return saved;
}

/**
 * Restores a recipe from a backup file. It keeps the time it was last changed, so that an old backup does
 * not override newer changes made on the user's other devices. If this device has a newer version, or the
 * recipe was deleted here, the restored one counts as a new change.
 */
export async function restoreRecipe(recipe) {
  const d = await db();
  const existing = await d.get('recipes', recipe.id);
  const known = Math.max(time(existing?.updatedAt), time(await deletedAt(recipe.id)));
  if (known > time(recipe.updatedAt) || !time(recipe.updatedAt)) return saveRecipe(recipe);
  await d.put('recipes', recipe);
  await unmarkDeleted(recipe.id);
  // The backup file has this version, so no safety copy is needed if another device has a newer one.
  // That does not hold for a version that was already here: it can be a change that is not in Drive yet.
  if (time(existing?.updatedAt) !== time(recipe.updatedAt)) {
    await setMeta('fromBackup', { ...(await getMeta('fromBackup')), [recipe.id]: recipe.updatedAt });
  }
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

/** Pictures used by recipes (other than `exceptId`) or by safety copies. */
async function usedImageIds(exceptId) {
  const recipes = [...(await listRecipes()).filter((r) => r.id !== exceptId), ...(await listCopies()).map((c) => c.recipe)];
  return new Set(recipes.flatMap(imageIdsOf));
}

export async function deleteRecipe(id) {
  const d = await db();
  const r = await d.get('recipes', id);
  // The mark is written first: if the app closes in between, the next sync finishes the deletion.
  await markDeleted({ [id]: Math.max(Date.now(), time(r?.updatedAt) + 1) });
  const usedElsewhere = await usedImageIds(id);
  // With Google Drive, an edit on another device can still bring the recipe back, so the pictures stay for a while.
  const keepPictures = Boolean(await getMeta('account'));
  const tx = d.transaction(['recipes', 'images'], 'readwrite');
  if (r && !keepPictures) for (const imgId of imageIdsOf(r)) if (!usedElsewhere.has(imgId)) tx.objectStore('images').delete(imgId);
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

/**
 * Unused pictures are removed only after this time. A picture is stored before its recipe is saved, and a
 * recipe deleted on one device can come back through an edit made on another.
 */
export const UNUSED_PICTURE_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Picks the pictures that have been unused for long enough. The time counts from when they were first
 * noticed to be unused, which is remembered under `key`.
 */
export async function longUnused(key, unusedIds, now = Date.now()) {
  const before = (await getMeta(key)) ?? {};
  const since = Object.fromEntries(unusedIds.map((id) => [id, before[id] ?? now]));
  await setMeta(key, since);
  return unusedIds.filter((id) => now - since[id] > UNUSED_PICTURE_MS);
}

/** Removes stored pictures that no recipe has used for a while. */
export async function cleanupOrphanImages(now = Date.now()) {
  const used = await usedImageIds();
  const unused = (await storedImageIds()).filter((id) => !used.has(id));
  const orphans = await longUnused('unusedHere', unused, now);
  if (orphans.length) await deleteImages(orphans);
  return orphans.length;
}

/** The recipes exactly as stored, in id order, and the deletion marks. Used by the Google Drive sync. */
export async function syncSnapshot() {
  const deleted = await allDeleted();
  const recipes = (await (await db()).getAll('recipes')).filter((r) => !(deleted[r.id] >= time(r.updatedAt)));
  return { recipes, deleted };
}

/** Compares what the user has written, not times or stars. */
function sameContent(a, b) {
  const content = (r) => ({ ...normaliseRecipe(r), updatedAt: 0, createdAt: 0, lastOpenedAt: 0, favourite: false });
  return Boolean(a && b) && same(content(a), content(b));
}

/** When two versions have the same time, every device must choose the same one. */
const firstOfEqual = (a, b) => (JSON.stringify(normaliseRecipe(a)) >= JSON.stringify(normaliseRecipe(b)) ? a : b);

/** Recipe id → the time of its version, or of its deletion. */
export const versionsOf = ({ recipes, deleted }) => ({
  ...deleted,
  ...Object.fromEntries(recipes.map((r) => [r.id, time(r.updatedAt)])),
});

/** Which version of each recipe (or deletion) this device and Drive last agreed on. */
export const syncedVersions = async () => (await getMeta('synced')) ?? {};

/**
 * Notes that a snapshot is now in Drive. `before` is what was agreed before it was sent; anything that has
 * been agreed on since then came from another device and is newer.
 */
export async function recordSynced(snapshot, before) {
  const now = await syncedVersions();
  const later = Object.fromEntries(Object.entries(now).filter(([id, at]) => at !== before[id]));
  await setMeta('synced', { ...versionsOf(snapshot), ...later });
}

/** Joins the files of several devices: the latest version of each recipe, or its deletion. */
export function joinFiles(files) {
  const recipes = new Map();
  const deleted = {};
  for (const f of files) {
    for (const [id, at] of Object.entries(f.deleted ?? {})) if (time(at) > (deleted[id] ?? 0)) deleted[id] = at;
    for (const r of f.recipes ?? []) {
      if (typeof r?.id !== 'string' || !r.id) continue;
      const other = recipes.get(r.id);
      let best = r;
      if (other) {
        const [a, b] = [time(r.updatedAt), time(other.updatedAt)];
        best = a === b ? firstOfEqual(r, other) : a > b ? r : other;
      }
      const lastOpenedAt = Math.max(time(r.lastOpenedAt), time(other?.lastOpenedAt)) || null;
      recipes.set(r.id, { ...best, lastOpenedAt });
    }
  }
  return { recipes: [...recipes.values()], deleted };
}

/**
 * Merges recipes and deletion marks from another device. For each recipe the latest change stays,
 * whether it was an edit or a deletion. If both devices had changed it since they last agreed, the
 * version that does not stay is kept as a safety copy.
 *
 * `known`: the versions of this device that the other device had already read when it wrote its file.
 * `sent`: the versions in this device's own file; an older one of them can come back from another device.
 * `own`: the data is from this device's own file, so it is only an older version of what is here.
 */
export async function mergeFromSync({ recipes = [], deleted = {} } = {}, { known = {}, sent = {}, own = false } = {}) {
  const theirs = new Map();
  for (const raw of recipes) {
    if (typeof raw?.id !== 'string' || !raw.id) continue;
    theirs.set(raw.id, { time: time(raw.updatedAt), recipe: { ...normaliseRecipe(raw), updatedAt: time(raw.updatedAt) } });
  }
  for (const [id, at] of Object.entries(deleted)) {
    if (time(at) && time(at) >= (theirs.get(id)?.time ?? 0)) theirs.set(id, { time: at, recipe: null });
  }

  const d = await db();
  const marks = await allDeleted();
  const synced = await syncedVersions();
  const fromBackup = (await getMeta('fromBackup')) ?? {};
  const stored = new Map((await d.getAll('recipes')).map((r) => [r.id, r]));
  const copies = [];
  const wins = new Map(); // id → the time of the local version it replaces
  const agreed = {};
  for (const [id, their] of theirs) {
    const storedTime = time(stored.get(id)?.updatedAt);
    const mark = marks[id] ?? 0;
    const mine = stored.has(id) && storedTime > mark ? stored.get(id) : null;
    const myTime = Math.max(storedTime, mark);
    const differs = !sameContent(mine, their.recipe);
    let win = their.time > myTime || (!stored.has(id) && !mark);
    // The same time on two different versions: a deletion stays, and of two edits every device picks the same one.
    if (their.time === myTime && mine && differs) win = !their.recipe || firstOfEqual(mine, their.recipe) !== mine;
    const loser = win ? mine : their.recipe;
    // A version from a backup file is old, so replacing it with a newer one is no conflict. A deletion is.
    const backup = their.recipe ? fromBackup[id] : undefined;
    const mineKnown = [synced[id], known[id]].includes(myTime) || (win && myTime === backup);
    const theirsKnown = their.time !== myTime && (their.time === (synced[id] ?? backup) || (!win && their.time === sent[id]));
    const noConflict = (own && !win) || !myTime || mineKnown || theirsKnown;
    if (!noConflict && loser && differs) copies.push(loser);
    if (win) {
      wins.set(id, storedTime);
      agreed[id] = their.time;
    }
  }
  // Safety copies and deletion marks are stored before anything is replaced.
  await addCopies(copies);
  await markDeleted(Object.fromEntries([...wins.keys()].filter((id) => !theirs.get(id).recipe).map((id) => [id, theirs.get(id).time])));
  Object.assign(marks, await allDeleted());

  const tx = d.transaction('recipes', 'readwrite');
  let changed = false;
  let editedMeanwhile = false;
  for (const [id, their] of theirs) {
    if (!their.recipe) continue;
    const now = await tx.store.get(id);
    if (wins.has(id) && time(now?.updatedAt) !== wins.get(id)) {
      editedMeanwhile = true;
      delete agreed[id];
      continue;
    }
    // Opening a recipe is not an edit, so the latest opening is kept separately.
    const lastOpenedAt = Math.max(time(now?.lastOpenedAt), time(their.recipe.lastOpenedAt)) || null;
    if (wins.has(id)) tx.store.put({ ...their.recipe, lastOpenedAt });
    else if (now && lastOpenedAt !== (now.lastOpenedAt ?? null)) tx.store.put({ ...now, lastOpenedAt });
    else continue;
    changed = true;
  }
  // Finishes deletions. Pictures stay for a while (cleanupOrphanImages).
  for (const r of await tx.store.getAll()) {
    if (!(marks[r.id] >= time(r.updatedAt))) continue;
    tx.store.delete(r.id);
    changed = true;
  }
  await tx.done;
  if (Object.keys(agreed).length) await setMeta('synced', { ...synced, ...agreed });
  if (changed) {
    markDataChanged();
    notify();
  }
  if (editedMeanwhile) await mergeFromSync({ recipes, deleted }, { known, sent, own });
}

/** Tells the open pages that pictures have arrived. */
export const picturesArrived = notify;

export const storedImageIds = async () => (await db()).getAllKeys('images');
