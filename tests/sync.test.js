// @vitest-environment node
import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDrive } from './fakeDrive.js';

const DAY = 864e5;
const tick = () => new Promise((r) => setTimeout(r, 5));
let drive;
let signedIn;

/** A device has its own storage and its own copy of the app's code. */
async function device() {
  const idb = new IDBFactory();
  const local = new Map();
  const localStorage = {
    getItem: (k) => local.get(k) ?? null,
    setItem: (k, v) => local.set(k, String(v)),
    removeItem: (k) => local.delete(k),
  };
  vi.resetModules();
  const [db, sync, backup, reminder, store] = [
    await import('../src/lib/db.js'),
    await import('../src/lib/sync.js'),
    await import('../src/lib/backup.js'),
    await import('../src/lib/backupReminder.js'),
    await import('../src/lib/syncStore.js'),
  ];
  const use = async (fn) => {
    vi.stubGlobal('indexedDB', idb);
    vi.stubGlobal('localStorage', localStorage);
    return fn();
  };
  return {
    reminder,
    use,
    local,
    sync: () => use(() => sync.sync()),
    state: () => sync.syncState(),
    signOut: () => use(() => sync.signOut()),
    switchAccount: () => use(() => sync.switchAccount()),
    add: (fields) => use(() => db.saveRecipe({ ...db.emptyRecipe(), ...fields })),
    edit: (id, fields) => use(async () => db.saveRecipe({ ...(await db.getRecipe(id)), ...fields })),
    saveEdited: (recipe, base) => use(() => db.saveEdited(recipe, base)),
    copies: () => use(async () => (await store.listCopies()).map((c) => c.recipe)),
    remove: (id) => use(() => db.deleteRecipe(id)),
    open: (id, at) => use(() => db.markOpened(id, at)),
    picture: (text, type = 'image/png') => use(() => db.putImage(new Blob([text], { type }))),
    getPicture: (id) => use(() => db.getImage(id)),
    list: () => use(() => db.listRecipes()),
    titles: () => use(async () => (await db.listRecipes()).map((r) => r.title)),
    restore: (data, ask) => use(() => backup.restoreBackup({ text: async () => JSON.stringify(data) }, ask)),
  };
}

beforeEach(() => {
  drive = new FakeDrive();
  signedIn = true;
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('fetch', async (input, init = {}) => {
    const url = String(input);
    if (url === '/api/auth/token') return Response.json(signedIn ? { signedIn: true, accessToken: 'ok', expiresIn: 3600 } : { signedIn: false });
    if (url === '/api/auth/logout') return Response.json({ signedIn: false });
    const body = init.body == null ? Buffer.alloc(0) : Buffer.from(await new Response(init.body).arrayBuffer());
    const headers = Object.fromEntries(Object.entries(init.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
    const r = drive.handle(init.method ?? 'GET', url, headers, body);
    return new Response(r.body, { status: r.status, headers: r.headers });
  });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Google Drive sync', () => {
  it('joins the recipes and pictures of two devices', async () => {
    const [phone, computer] = [await device(), await device()];
    const pic = await phone.picture('pizza-photo');
    await phone.add({ title: 'Pizza', dishPhotoId: pic });
    await computer.add({ title: 'Soup' });
    await phone.sync();
    expect(phone.state().phase).toBe('ok');
    await computer.sync();
    await phone.sync();
    expect(await phone.titles()).toEqual(['Pizza', 'Soup']);
    expect(await computer.titles()).toEqual(['Pizza', 'Soup']);
    const copy = await computer.getPicture(pic);
    expect(copy.blob.type).toBe('image/png');
    expect(await copy.blob.text()).toBe('pizza-photo');
    expect(drive.live('data')).toHaveLength(2);
    expect(drive.live('image').map((f) => f.name)).toEqual(['Pizza.png']);
  });

  it('settles: with nothing new, a sync sends nothing', async () => {
    const [a, b] = [await device(), await device()];
    await a.add({ title: 'Pizza' });
    for (const d of [a, b, a, b]) await d.sync();
    drive.log = [];
    for (const d of [a, b]) await d.sync();
    expect(drive.log.filter((l) => !l.startsWith('GET'))).toEqual([]);
  });

  it('keeps the latest edit, whichever device syncs last', async () => {
    const [a, b] = [await device(), await device()];
    const { id } = await a.add({ title: 'Pizza' });
    await a.sync();
    await b.sync();
    await b.edit(id, { title: 'Older edit' });
    await tick();
    await a.edit(id, { title: 'Latest edit' });
    for (const d of [a, b, a]) await d.sync();
    expect(await a.titles()).toEqual(['Latest edit']);
    expect(await b.titles()).toEqual(['Latest edit']);
  });

  it('deletes everywhere, and a later edit wins over a deletion', async () => {
    const [a, b] = [await device(), await device()];
    const gone = await a.add({ title: 'Gone' });
    const saved = await a.add({ title: 'Saved' });
    await a.sync();
    await b.sync();
    await a.remove(gone.id);
    await a.remove(saved.id);
    await tick();
    await b.edit(saved.id, { title: 'Saved by an edit' });
    for (const d of [a, b, a]) await d.sync();
    expect(await a.titles()).toEqual(['Saved by an edit']);
    expect(await b.titles()).toEqual(['Saved by an edit']);
  });

  it('a change made after a sync wins even when the other device has its clock ahead', async () => {
    const [a, b] = [await device(), await device()];
    const { id } = await a.add({ title: 'Pizza' });
    drive.save(undefined, { appProperties: { kokkivihko: 'data', device: 'x' } }, Buffer.from(JSON.stringify({
      app: 'kokkivihko', version: 1, deleted: {}, recipes: [{ id, title: 'From the future', updatedAt: Date.now() + DAY }],
    })), 'application/json');
    await a.sync();
    expect(await a.titles()).toEqual(['From the future']);
    await a.edit(id, { title: 'My edit' });
    for (const d of [a, b]) await d.sync();
    expect(await b.titles()).toEqual(['My edit']);
    await b.remove(id);
    for (const d of [b, a]) await d.sync();
    expect(await a.titles()).toEqual([]);
  });

  it('shares when a recipe was last opened without counting it as an edit', async () => {
    const [a, b] = [await device(), await device()];
    const { id } = await a.add({ title: 'Pizza' });
    await a.sync();
    await b.sync();
    await b.open(id, 1_900_000_000_000);
    await a.edit(id, { title: 'Pizza 2' });
    for (const d of [b, a, b]) await d.sync();
    for (const d of [a, b]) expect(await d.list()).toMatchObject([{ title: 'Pizza 2', lastOpenedAt: 1_900_000_000_000 }]);
  });

  it('an old backup restored on a new device does not undo newer changes', async () => {
    const [a, b] = [await device(), await device()];
    const old = await a.add({ title: 'Old version' });
    await tick();
    await a.edit(old.id, { title: 'New version' });
    await a.sync();
    await b.restore({ app: 'recipe-book', recipes: [old], images: [] });
    await b.sync();
    await a.sync();
    expect(await a.titles()).toEqual(['New version']);
    expect(await b.titles()).toEqual(['New version']);
    // On a device with a newer version, the user decides.
    expect(await a.restore({ app: 'recipe-book', recipes: [old], images: [] }, () => false)).toBe(0);
    expect(await a.titles()).toEqual(['New version']);
    // Restoring brings back a recipe that this device knows was deleted.
    await a.remove(old.id);
    await a.restore({ app: 'recipe-book', recipes: [old], images: [] });
    for (const d of [a, b]) await d.sync();
    expect(await b.titles()).toEqual(['Old version']);
  });

  it('moves a picture to the bin only when it has been unused for a month', async () => {
    const a = await device();
    const [one, two] = [await a.picture('one'), await a.picture('two')];
    const { id } = await a.add({ title: 'Pizza', dishPhotoId: one, screenshotIds: [two] });
    await a.sync();
    for (const f of drive.files) f.created -= 100 * DAY; // the age of the picture itself does not matter
    await a.edit(id, { screenshotIds: [] });
    await a.sync();
    expect(drive.live('image')).toHaveLength(2);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 31 * DAY });
    await a.sync();
    expect(drive.live('image').map((f) => f.appProperties.image)).toEqual([one]);
  });

  it('a recipe deleted elsewhere while it is being edited comes back with its picture', async () => {
    const [a, b] = [await device(), await device()];
    const pic = await a.picture('photo');
    const { id } = await a.add({ title: 'Pizza', dishPhotoId: pic });
    await a.sync();
    await b.sync();
    const open = (await b.list())[0];
    await a.remove(id);
    for (const d of [a, b]) await d.sync();
    expect(await b.titles()).toEqual([]);
    await b.saveEdited({ ...open, title: 'Pizza 2' }, open);
    for (const d of [b, a]) await d.sync();
    for (const d of [a, b]) {
      expect(await d.titles()).toEqual(['Pizza 2']);
      expect(await (await d.getPicture(pic)).blob.text()).toBe('photo');
    }
  });

  it('saving an open edit page keeps what another device changed meanwhile', async () => {
    const [a, b] = [await device(), await device()];
    const { id } = await a.add({ title: 'Pizza', steps: 'Old', notes: 'Old' });
    await a.sync();
    await b.sync();
    const open = (await b.list())[0];
    await tick();
    await a.edit(id, { steps: 'New steps', notes: 'From A' });
    for (const d of [a, b]) await d.sync();
    await b.saveEdited({ ...open, title: 'Pizza 2' }, open);
    expect(await b.list()).toMatchObject([{ title: 'Pizza 2', steps: 'New steps', notes: 'From A' }]);
    expect(await b.copies()).toEqual([]);
    // The same field changed on both: the page wins and the other version is kept.
    await b.saveEdited({ ...open, notes: 'From B' }, open);
    expect(await b.list()).toMatchObject([{ title: 'Pizza 2', steps: 'New steps', notes: 'From B' }]);
    expect(await b.copies()).toMatchObject([{ notes: 'From A' }]);
  });

  it('keeps a safety copy when the same recipe was changed on two devices, and only then', async () => {
    const [a, b] = [await device(), await device()];
    const { id } = await a.add({ title: 'Pizza' });
    for (const d of [a, b]) await d.sync();
    for (const title of ['One', 'Two', 'Three']) {
      await tick();
      await a.edit(id, { title });
      for (const d of [a, b]) await d.sync();
    }
    await b.edit(id, { title: 'Four' });
    for (const d of [b, a]) await d.sync();
    expect([await a.copies(), await b.copies()]).toEqual([[], []]);

    await tick();
    await b.edit(id, { title: 'From B' });
    await tick();
    await a.edit(id, { title: 'From A' });
    for (const d of [b, a, b, a]) await d.sync();
    for (const d of [a, b]) expect(await d.titles()).toEqual(['From A']);
    expect(await a.copies()).toMatchObject([{ title: 'From B' }]);
    expect(await b.copies()).toEqual([]);

    // The other order: the device that syncs last has the older change.
    await tick();
    await b.edit(id, { title: 'B again' });
    await tick();
    await a.edit(id, { title: 'A again' });
    for (const d of [a, b, a]) await d.sync();
    for (const d of [a, b]) expect(await d.titles()).toEqual(['A again']);
    expect(await b.copies()).toMatchObject([{ title: 'B again' }]);
  });

  it('keeps an edit that lost to a deletion as a safety copy', async () => {
    const [a, b] = [await device(), await device()];
    const { id } = await a.add({ title: 'Pizza' });
    for (const d of [a, b]) await d.sync();
    await tick();
    await b.edit(id, { title: 'Edited' });
    await tick();
    await a.remove(id);
    for (const d of [a, b, a]) await d.sync();
    for (const d of [a, b]) expect(await d.titles()).toEqual([]);
    expect(await b.copies()).toMatchObject([{ title: 'Edited' }]);
  });

  it('joins collections at the first sync: no silent loss and no old deletions', async () => {
    const [a, b] = [await device(), await device()];
    // The same backup on both devices, before Drive. On B it was restored later by an older app, which gave it a new time.
    const r = await a.add({ title: 'Pizza' });
    const kept = await a.add({ title: 'Soup' });
    await tick();
    await a.edit(r.id, { title: 'Edited on the phone' });
    await tick();
    await b.add({ ...r, title: 'Pizza' });
    await b.add(kept);
    await b.remove(kept.id);
    for (const d of [a, b, a]) await d.sync();
    for (const d of [a, b]) expect(await d.titles()).toEqual(['Pizza', 'Soup']);
    expect((await b.copies()).map((c) => c.title)).toEqual(['Edited on the phone']);
  });

  it('skips a damaged file but keeps the rest in sync and tells about it', async () => {
    const [a, b] = [await device(), await device()];
    drive.save(undefined, { appProperties: { kokkivihko: 'data', device: 'x' } }, Buffer.from('{"app":"kok'), 'application/json');
    drive.save(undefined, { appProperties: { kokkivihko: 'data', device: 'y' } }, Buffer.from('{"app":"kokkivihko","version":1,"recipes":[],"deleted":null}'), 'application/json');
    await a.add({ title: 'Pizza' });
    for (const d of [a, b]) await d.sync();
    expect(await b.titles()).toEqual(['Pizza']);
    expect(b.state()).toMatchObject({ phase: 'error', error: 'partial' });
  });

  it('one bad picture does not stop the others', async () => {
    const a = await device();
    for (const n of [1, 2, 3]) await a.add({ title: `R${n}`, dishPhotoId: await a.picture(`p${n}`) });
    const real = globalThis.fetch;
    let uploads = 0;
    vi.stubGlobal('fetch', async (url, init) => {
      if (String(url).includes('/upload/') && ++uploads === 2) return new Response('{}', { status: 400 });
      return real(url, init);
    });
    await a.sync();
    expect(a.state()).toMatchObject({ phase: 'error', error: 'partial' });
    expect(drive.live('image')).toHaveLength(2);
    await a.sync();
    expect(a.state().phase).toBe('ok');
    expect(drive.live('image')).toHaveLength(3);
  });

  it('notices a change that another device sends in the middle of a sync', async () => {
    const [a, b] = [await device(), await device()];
    const { id } = await a.add({ title: 'Pizza' });
    for (const d of [a, b]) await d.sync();
    await tick();
    await a.edit(id, { title: 'From A' });
    const real = globalThis.fetch;
    let release;
    vi.stubGlobal('fetch', async (url, init) => {
      if (!release && String(url).includes('/upload/')) await new Promise((r) => (release = r));
      return real(url, init);
    });
    const running = a.sync();
    await vi.waitFor(() => expect(release).toBeTruthy());
    await tick();
    // B's change arrives in Drive after A has read the files but before A sends its own.
    const bFile = drive.live('data').find((f) => JSON.parse(f.content).recipes[0].title === 'Pizza' && f !== drive.live('data')[0]);
    const data = JSON.parse(bFile.content);
    data.recipes[0] = { ...data.recipes[0], title: 'From B', updatedAt: Date.now() };
    drive.save(bFile.id, {}, Buffer.from(JSON.stringify(data)), 'application/json');
    release();
    await running;
    expect(await a.titles()).toEqual(['From B']);
    expect(await a.copies()).toMatchObject([{ title: 'From A' }]);
  });

  it('agrees on one version when two different ones have the same time, and keeps the other', async () => {
    const [a, b] = [await device(), await device()];
    const r = await a.add({ title: 'Pizza' });
    for (const d of [a, b]) await d.sync();
    vi.useFakeTimers({ toFake: ['Date'], now: r.updatedAt + 1000 });
    await a.edit(r.id, { title: 'A edit' });
    await b.edit(r.id, { title: 'B edit' });
    for (const d of [a, b, a, b]) await d.sync();
    const [title] = await a.titles();
    expect(await b.titles()).toEqual([title]);
    const copies = [...(await a.copies()), ...(await b.copies())];
    expect(copies.map((c) => c.title)).toEqual([title === 'A edit' ? 'B edit' : 'A edit']);
  });

  it('keeps the pictures of a safety copy', async () => {
    const [a, b] = [await device(), await device()];
    const { id } = await a.add({ title: 'Pizza' });
    for (const d of [a, b]) await d.sync();
    const pic = await b.picture('b-photo');
    await tick();
    await b.edit(id, { title: 'From B', dishPhotoId: pic });
    await tick();
    await a.edit(id, { title: 'From A' });
    for (const d of [b, a]) await d.sync();
    expect(await a.copies()).toMatchObject([{ title: 'From B' }]);
    expect(await (await a.getPicture(pic)).blob.text()).toBe('b-photo');
  });

  it('makes no safety copies when an old backup or an abandoned device has older versions', async () => {
    const [a, old, fresh] = [await device(), await device(), await device()];
    const r = await a.add({ title: 'Pizza' });
    for (const d of [a, old]) await d.sync();
    await tick();
    await a.edit(r.id, { title: 'Pizza 2' });
    await a.sync();
    await fresh.restore({ app: 'recipe-book', recipes: [r], images: [] });
    await fresh.sync();
    expect(await fresh.titles()).toEqual(['Pizza 2']);
    expect(await fresh.copies()).toEqual([]);
  });

  it('makes no safety copy when the other device had already read the change, even if a sync was cut off', async () => {
    const [phone, computer] = [await device(), await device()];
    const { id } = await phone.add({ title: 'v1' });
    for (const d of [phone, computer]) await d.sync();
    await tick();
    await phone.edit(id, { title: 'v2' });
    const real = globalThis.fetch;
    let sent = false;
    vi.stubGlobal('fetch', async (url, init) => {
      if (sent) throw new TypeError('offline');
      const res = await real(url, init);
      sent = String(url).includes('/upload/');
      return res;
    });
    await phone.sync();
    expect(sent).toBe(true);
    vi.stubGlobal('fetch', real);
    await computer.sync();
    await tick();
    await computer.edit(id, { title: 'v3' });
    await computer.sync();
    await phone.sync();
    expect(await phone.titles()).toEqual(['v3']);
    expect(await phone.copies()).toEqual([]);
    expect(await computer.copies()).toEqual([]);
  });

  it('makes no safety copy of its own older version when it comes back from another device', async () => {
    const [phone, computer] = [await device(), await device()];
    const { id } = await phone.add({ title: 'v1' });
    for (const d of [phone, computer]) await d.sync();
    await tick();
    await phone.edit(id, { title: 'v2' });
    const real = globalThis.fetch;
    let sent = false;
    vi.stubGlobal('fetch', async (url, init) => {
      if (sent) throw new TypeError('offline');
      const res = await real(url, init);
      sent = String(url).includes('/upload/');
      return res;
    });
    await phone.sync();
    expect(sent).toBe(true);
    vi.stubGlobal('fetch', real);
    await computer.sync();
    await tick();
    await phone.edit(id, { title: 'v3' });
    await phone.sync();
    expect(await phone.titles()).toEqual(['v3']);
    expect(await phone.copies()).toEqual([]);
    expect(await computer.copies()).toEqual([]);
  });

  it('keeps a copy of each losing change when three devices changed the same recipe', async () => {
    const [a, b, c] = [await device(), await device(), await device()];
    const { id } = await a.add({ title: 'Pizza' });
    for (const d of [a, b, c]) await d.sync();
    for (const [d, title] of [[a, 'A'], [b, 'B'], [c, 'C']]) {
      await tick();
      await d.edit(id, { title });
    }
    for (const d of [b, c, a, b, c]) await d.sync();
    for (const d of [a, b, c]) expect(await d.titles()).toEqual(['C']);
    const copies = (await Promise.all([a.copies(), b.copies(), c.copies()])).flat().map((r) => r.title);
    expect(new Set(copies)).toEqual(new Set(['A', 'B']));
  });

  it('keeps a copy when a recipe restored from a backup had been deleted in Drive', async () => {
    const [a, fresh] = [await device(), await device()];
    const r = await a.add({ title: 'Pizza' });
    await a.sync();
    await tick();
    await a.remove(r.id);
    await a.sync();
    await fresh.restore({ app: 'recipe-book', recipes: [r], images: [] });
    await fresh.sync();
    expect(await fresh.titles()).toEqual([]);
    expect(await fresh.copies()).toMatchObject([{ title: 'Pizza' }]);
  });

  it('keeps a copy of the losing change also when a backup was restored over the same version', async () => {
    const [a, b] = [await device(), await device()];
    const { id } = await a.add({ title: 'Pizza' });
    for (const d of [a, b]) await d.sync();
    await tick();
    await b.edit(id, { title: 'B' });
    await tick();
    const mine = await a.edit(id, { title: 'A' });
    await b.sync();
    await a.restore({ app: 'recipe-book', recipes: [mine], images: [] });
    for (const d of [a, b]) await d.sync();
    for (const d of [a, b]) expect(await d.titles()).toEqual(['A']);
    expect([...(await a.copies()), ...(await b.copies())].map((r) => r.title)).toContain('B');
  });

  it('makes no safety copy of a backup version that was edited before connecting', async () => {
    const [a, fresh] = [await device(), await device()];
    const r = await a.add({ title: 'Pizza' });
    await a.sync();
    await fresh.restore({ app: 'recipe-book', recipes: [r], images: [] });
    await tick();
    await fresh.edit(r.id, { title: 'Pizza 2' });
    await fresh.sync();
    expect(await fresh.titles()).toEqual(['Pizza 2']);
    expect(await fresh.copies()).toEqual([]);
  });

  it('sends nothing after signing out, even with a key left in another tab', async () => {
    const a = await device();
    await a.sync();
    const real = globalThis.fetch;
    let release;
    vi.stubGlobal('fetch', async (url, init) => {
      if (String(url).includes('/about')) await new Promise((r) => (release = r));
      return real(url, init);
    });
    await a.add({ title: 'Private' });
    const running = a.sync();
    await vi.waitFor(() => expect(release).toBeTruthy());
    signedIn = false;
    await a.signOut();
    drive.log = [];
    release();
    await running;
    vi.stubGlobal('fetch', real);
    await a.sync();
    expect(drive.log.filter((l) => !l.startsWith('GET'))).toEqual([]);
    expect(a.state().phase).toBe('off');
  });

  it('sends large pictures too', async () => {
    const [a, b] = [await device(), await device()];
    const pic = await a.picture('x'.repeat(4_500_000));
    await a.add({ title: 'Big', dishPhotoId: pic });
    await a.sync();
    await b.sync();
    expect((await b.getPicture(pic)).blob.size).toBe(4_500_000);
  });

  it('continues after a break without losing or repeating anything', async () => {
    const a = await device();
    for (const n of [1, 2, 3]) await a.add({ title: `R${n}`, dishPhotoId: await a.picture(`p${n}`) });
    const real = globalThis.fetch;
    let uploads = 0;
    vi.stubGlobal('fetch', async (url, init) => {
      if (String(url).includes('/upload/') && ++uploads === 3) throw new TypeError('network');
      return real(url, init);
    });
    await a.sync();
    expect(a.state().phase).toBe('offline');
    await a.sync();
    expect(a.state().phase).toBe('ok');
    expect(drive.live('image')).toHaveLength(3);
  });

  it('stops when the sign-in ends and says so', async () => {
    const a = await device();
    await a.sync();
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 2 * 3600e3 });
    signedIn = false;
    await a.sync();
    expect(a.state().phase).toBe('expired');
  });

  it('asks before mixing two Google accounts', async () => {
    const a = await device();
    await a.add({ title: 'Pizza' });
    await a.sync();
    drive = new FakeDrive();
    drive.user = { permissionId: 'u2', emailAddress: 'other@example.com' };
    await a.sync();
    expect(a.state()).toMatchObject({ phase: 'mismatch', email: 'other@example.com', previous: 'test@example.com' });
    expect(drive.files).toEqual([]);
    await a.switchAccount();
    expect(a.state().phase).toBe('ok');
    expect(drive.live('data')).toHaveLength(1);
  });

  it('does not touch a file from a newer version of the app', async () => {
    const a = await device();
    await a.add({ title: 'Pizza' });
    drive.save(undefined, { appProperties: { kokkivihko: 'data', device: 'x' } }, Buffer.from('{"app":"kokkivihko","version":2,"recipes":[]}'), 'application/json');
    await a.sync();
    expect(a.state()).toMatchObject({ phase: 'error', error: 'newer' });
    expect(await a.titles()).toEqual(['Pizza']);
  });

  it('stays quiet about backups while the sync works, and reminds again after signing out', async () => {
    const a = await device();
    await a.add({ title: 'Pizza' });
    const later = Date.now() + 15 * DAY;
    const due = () => a.use(() => a.reminder.reminderDue(1, later));
    expect(await due()).toBe(true);
    await a.sync();
    a.local.set('driveSyncedAt', String(later - DAY));
    expect(await due()).toBe(false);
    await a.signOut();
    expect(a.state().phase).toBe('off');
    expect(await due()).toBe(true);
  });
});
