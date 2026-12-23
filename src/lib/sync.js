// Sync of recipes and pictures through the user's own Google Drive.
//
// Each device writes only its own file (all its recipes and deletion marks) and reads the others', so
// devices cannot overwrite each other's files. For each recipe the latest change stays (db.js).
// Pictures never change after they are saved, so each is one file that is copied once.
// The phone's own copy is always the one in use: if a sync fails, nothing is lost and it is tried again.
import { useSyncExternalStore } from 'react';
import {
  getImage,
  imageIdsOf,
  joinFiles,
  longUnused,
  mergeFromSync,
  onChange,
  picturesArrived,
  putImageWithId,
  recordSynced,
  storedImageIds,
  syncedVersions,
  syncSnapshot,
  versionsOf,
} from './db.js';
import { account, download, DriveError, folder, forgetToken, list, Offline, SignedOut, trash, upload } from './drive.js';
import { newId } from './id.js';
import { isNewAddress } from './move.js';
import { markSynced } from './backupReminder.js';
import { clearDeleted, clearMeta, getMeta, listCopies, setMeta } from './syncStore.js';

const FORMAT = 1;
const MINUTE = 60_000;
const K_LOGIN = 'driveLoginStarted';
/** Tells the app's other tabs about signing in and out. */
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('kokkivihko-drive');

/**
 * phase: 'off' (not connected) | 'expired' | 'syncing' | 'ok' | 'offline' | 'mismatch' | 'error'
 * error: 'full' | 'setup' | 'newer' | 'partial' | 'other', when phase is 'error'
 */
let state = { phase: 'off' };
const listeners = new Set();
function set(next) {
  state = { ...state, error: undefined, ...next };
  listeners.forEach((fn) => fn());
}
const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const syncState = () => state;
export const useSync = () => useSyncExternalStore(subscribe, syncState);

async function deviceId() {
  const old = await getMeta('device');
  if (old) return old;
  const id = newId();
  await setMeta('device', id);
  return id;
}

async function hash(text) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return Array.from(d, (b) => b.toString(16).padStart(2, '0')).join('');
}

class NewerFormat extends Error {}
function parse(text) {
  const data = JSON.parse(text);
  if (data?.app !== 'kokkivihko' || !Array.isArray(data.recipes)) throw new Error('not a Kokkivihko file');
  if (data.version > FORMAT) throw new NewerFormat();
  return {
    recipes: data.recipes,
    deleted: data.deleted && typeof data.deleted === 'object' ? data.deleted : {},
    read: Array.isArray(data.read) ? data.read : [],
  };
}

/**
 * Reads the device files that have changed and merges them into this device's recipes. A file that cannot
 * be read does not stop the others; `problem` tells about it.
 *
 * At the first sync the files are joined before they are compared with this device's recipes, so that old
 * versions in the file of a device no longer in use do not look like changes. After that each file is
 * compared by itself, so that a change on each of three devices is noticed.
 */
async function pull(first = false) {
  const device = await deviceId();
  const isOwn = (f) => f.appProperties?.device === device;
  const files = (await list('data')).sort((a, b) => isOwn(b) - isOwn(a));
  let problem = null;
  await mergeFromSync(); // finishes a deletion that was interrupted
  const seen = { ...(await getMeta('seen')) };
  const news = [];
  for (const f of files) {
    if (f.md5Checksum && seen[f.id] === f.md5Checksum) continue;
    const text = await (await download(f.id)).text();
    try {
      news.push({ ...parse(text), own: isOwn(f), sum: f.md5Checksum });
      seen[f.id] = f.md5Checksum;
    } catch (e) {
      console.warn(e);
      problem = e instanceof NewerFormat ? 'newer' : (problem ?? 'partial');
    }
  }
  if (news.length) {
    if (first) await mergeFromSync(joinFiles(news));
    else {
      for (const f of news) {
        // This device's file has news only if its last sending was interrupted before the answer came.
        if (f.own) await setMeta('sent', { sum: f.sum, versions: versionsOf(f) });
        const sent = await getMeta('sent');
        const known = sent?.sum && f.read.includes(sent.sum) ? sent.versions : {};
        await mergeFromSync(f, { known, sent: sent?.versions, own: f.own });
      }
    }
    // Marked as read only after the recipes are stored, so an interrupted merge is done again.
    await setMeta('seen', seen);
  }
  return { files, problem };
}

/** Nothing more is sent once the user has signed out, in this tab or another. */
async function checkSignedIn() {
  if (await getMeta('signedOut')) throw new SignedOut();
}

/** Returns true when something was sent. */
async function push(files, root, snapshot) {
  const device = await deviceId();
  const own = files.find((f) => f.appProperties?.device === device);
  const digest = await hash(JSON.stringify({ version: FORMAT, ...snapshot }));
  // A damaged file of this device is written again.
  const intact = own && (await getMeta('seen'))?.[own.id] === own.md5Checksum;
  if (intact && (await getMeta('uploaded')) === digest) return false;
  await checkSignedIn();
  // `read` tells the other devices which of their files this one had read. It is not a reason to send anything.
  const read = Object.values((await getMeta('seen')) ?? {}).filter(Boolean);
  const text = JSON.stringify({ app: 'kokkivihko', version: FORMAT, ...snapshot, read });
  const saved = await upload(
    own
      ? {}
      : {
          name: `Kokkivihkon tietokanta - älä poista (${device.slice(0, 8)}).json`,
          parents: [root],
          appProperties: { kokkivihko: 'data', device },
        },
    new Blob([text], { type: 'application/json' }),
    own?.id,
  );
  await setMeta('seen', { ...(await getMeta('seen')), [saved.id]: saved.md5Checksum });
  await setMeta('sent', { sum: saved.md5Checksum, versions: versionsOf(snapshot) });
  await setMeta('uploaded', digest);
  return true;
}

const extension = (type) => ({ 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' })[type] ?? '';

/** Problems that concern one picture only; the others can still be copied. */
const onePictureOnly = (e) => e instanceof DriveError && [400, 404, 413, 415].includes(e.status);

/** Returns the number of pictures that could not be copied. */
async function syncPictures(root, { recipes }, mayRemove) {
  const remote = await list('image');
  const inDrive = new Map(remote.map((f) => [f.appProperties?.image, f.id]));
  const here = new Set(await storedImageIds());
  const copies = (await listCopies()).map((c) => c.recipe);
  const needed = new Map([...copies, ...recipes].flatMap((r) => imageIdsOf(r).map((id) => [id, r.title])));
  const work = [...needed.keys()].filter((id) => here.has(id) !== inDrive.has(id));
  let target = '';
  let failed = 0;
  for (const [n, id] of work.entries()) {
    set({ phase: 'syncing', picturesLeft: work.length - n });
    await checkSignedIn();
    try {
      if (here.has(id)) {
        const img = await getImage(id);
        if (!img) continue;
        target ||= (await folder('images', 'Kuvat', root)).id;
        const type = img.blob.type || 'application/octet-stream';
        await upload(
          { name: `${needed.get(id) || 'Kuva'}${extension(type)}`, parents: [target], appProperties: { kokkivihko: 'image', image: id } },
          new Blob([img.blob], { type }),
        );
      } else {
        await putImageWithId(id, await download(inDrive.get(id)));
        picturesArrived();
      }
    } catch (e) {
      if (!onePictureOnly(e)) throw e;
      console.warn(e);
      failed++;
    }
  }
  if (mayRemove) {
    const unused = new Map(remote.filter((f) => !needed.has(f.appProperties?.image)).map((f) => [f.id, f]));
    for (const id of await longUnused('unusedInDrive', [...unused.keys()])) await trash(id);
  }
  return failed;
}

async function run() {
  if (navigator.onLine === false) throw new Offline();
  // After signing out, only a new sign-in gives a key; an old one must not be used.
  const signedOut = await getMeta('signedOut');
  if (signedOut) forgetToken();
  const current = await account();
  if ((await getMeta('signedOut')) !== signedOut) throw new SignedOut();
  const known = await getMeta('account');
  if (known && known.id !== current.id) {
    set({ phase: 'mismatch', email: current.email, previous: known.email });
    return;
  }
  const justSignedIn = !known || signedOut || loginPending();
  localStorage.removeItem(K_LOGIN);
  // The first sync with an account joins both collections: what was deleted here earlier is not deleted there.
  if (!known) await clearDeleted();
  await setMeta('account', current);
  await clearMeta('signedOut');
  if (!known || signedOut) await setMeta('connectedAt', Date.now());
  if (justSignedIn) channel?.postMessage('signed-in');
  set({ phase: 'syncing', email: current.email, picturesLeft: 0, connectedAt: await getMeta('connectedAt') });
  let { files, problem } = await pull(!known);
  const root = (await folder('root', 'Kokkivihko')).id;
  await setMeta('folder', root);
  let snapshot = await syncSnapshot();
  const agreed = await syncedVersions();
  // Recipes go before pictures: a picture whose recipe is not known yet could look unused to another device.
  if (await push(files, root, snapshot)) {
    // Another device may have sent its own change between the reading and the sending above. Reading again
    // before anything is noted as agreed makes sure that at least one of the devices notices.
    const late = await pull();
    problem ??= late.problem;
  }
  await recordSynced(snapshot, agreed);
  snapshot = await syncSnapshot();
  // While some device's file is unread, no picture can be said to be unused.
  const failed = await syncPictures(root, snapshot, !problem);
  await checkSignedIn();
  if (problem || failed) {
    set({ phase: 'error', error: problem ?? 'partial', folderId: root });
    return;
  }
  const lastSync = Date.now();
  await setMeta('lastSync', lastSync);
  markSynced(lastSync);
  set({ phase: 'ok', folderId: root, lastSync });
}

function describe(e) {
  if (e instanceof Offline || navigator.onLine === false) return { phase: 'offline' };
  if (e.reason === 'storageQuotaExceeded') return { phase: 'error', error: 'full' };
  if (e.reason === 'accessNotConfigured') return { phase: 'error', error: 'setup' };
  return { phase: 'error', error: 'other' };
}

const connected = async () => Boolean(await getMeta('account')) && !(await getMeta('signedOut'));

let running = false;
let again = false;
export async function sync() {
  if (running) {
    again = true;
    return;
  }
  running = true;
  try {
    do {
      again = false;
      try {
        // The lock keeps two tabs from writing this device's file at the same time.
        if (navigator.locks) await navigator.locks.request('kokkivihko-sync', run);
        else await run();
      } catch (e) {
        if (e instanceof SignedOut) set({ phase: (await connected()) ? 'expired' : 'off' });
        else {
          console.warn(e);
          set(describe(e));
        }
        return;
      }
    } while (again && state.phase === 'ok');
  } finally {
    running = false;
  }
}

/** Called when the user presses Connect; the browser then goes to Google and back. */
export const loginStarted = () => localStorage.setItem(K_LOGIN, String(Date.now()));
/** On iPhone the sign-in can happen in a separate window, so the app checks by itself when it is shown again. */
const loginPending = () => Date.now() - Number(localStorage.getItem(K_LOGIN)) < 15 * MINUTE;

function stopHere() {
  forgetToken();
  set({ phase: 'off' });
}

export async function signOut() {
  // The note comes first, so that a sync that is running stops at once.
  await setMeta('signedOut', Date.now());
  const res = await fetch('/api/auth/logout', { method: 'POST' }).catch(() => null);
  if (!res?.ok) {
    await clearMeta('signedOut');
    throw new Error('logout');
  }
  localStorage.removeItem(K_LOGIN);
  markSynced(null);
  stopHere();
  channel?.postMessage('signed-out');
}

/** Starts using a different Google account; this device's recipes are copied there. */
export async function switchAccount() {
  await clearMeta('account', 'folder', 'seen', 'uploaded', 'lastSync', 'synced', 'sent', 'fromBackup', 'unusedInDrive');
  set({ folderId: undefined, lastSync: undefined });
  await sync();
}

let timer;
let started = false;
/** Nothing is sent anywhere before the user connects Google Drive. */
export async function startSync() {
  if (started || !isNewAddress()) return;
  started = true;
  const active = () => ['ok', 'offline', 'error', 'syncing'].includes(state.phase);
  const resume = () => {
    if (document.visibilityState === 'visible' && (active() || loginPending())) sync();
  };
  const soon = (ms) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      if (active()) sync();
    }, ms);
  };
  onChange(() => active() && soon(2000));
  // A change made just before the app is put away is sent at once.
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && timer && soon(0));
  channel?.addEventListener('message', ({ data }) => {
    if (data === 'signed-out') stopHere();
    else if (!active()) sync();
  });
  window.addEventListener('online', resume);
  document.addEventListener('visibilitychange', resume);
  setInterval(resume, 5 * MINUTE);
  const isConnected = await connected();
  if (isConnected) {
    set({
      phase: 'syncing',
      email: (await getMeta('account')).email,
      folderId: await getMeta('folder'),
      lastSync: await getMeta('lastSync'),
      connectedAt: await getMeta('connectedAt'),
    });
  }
  if (isConnected || loginPending()) await sync();
}
