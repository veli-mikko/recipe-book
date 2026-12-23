// @vitest-environment node
import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDrive } from './fakeDrive.js';

const DAY = 864e5;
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
  const [db, sync, backup, reminder] = [
    await import('../src/lib/db.js'),
    await import('../src/lib/sync.js'),
    await import('../src/lib/backup.js'),
    await import('../src/lib/backupReminder.js'),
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
    remove: (id) => use(() => db.deleteRecipe(id)),
    open: (id, at) => use(() => db.markOpened(id, at)),
    picture: (text, type = 'image/png') => use(() => db.putImage(new Blob([text], { type }))),
    getPicture: (id) => use(() => db.getImage(id)),
    list: () => use(() => db.listRecipes()),
    titles: () => use(async () => (await db.listRecipes()).map((r) => r.title)),
    restore: (data) => use(() => backup.restoreBackup({ text: async () => JSON.stringify(data) })),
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
    await new Promise((r) => setTimeout(r, 5));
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
    await new Promise((r) => setTimeout(r, 5));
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
    await new Promise((r) => setTimeout(r, 5));
    await a.edit(old.id, { title: 'New version' });
    await a.sync();
    await b.restore({ app: 'recipe-book', recipes: [old], images: [] });
    await b.sync();
    await a.sync();
    expect(await a.titles()).toEqual(['New version']);
    expect(await b.titles()).toEqual(['New version']);
    // Restoring brings back a recipe that this device knows was deleted.
    await a.remove(old.id);
    await a.restore({ app: 'recipe-book', recipes: [old], images: [] });
    for (const d of [a, b]) await d.sync();
    expect(await b.titles()).toEqual(['Old version']);
  });

  it('moves unused pictures to the bin only after two days', async () => {
    const a = await device();
    const [one, two] = [await a.picture('one'), await a.picture('two')];
    const { id } = await a.add({ title: 'Pizza', dishPhotoId: one, screenshotIds: [two] });
    await a.sync();
    await a.edit(id, { screenshotIds: [] });
    await a.sync();
    expect(drive.live('image')).toHaveLength(2);
    for (const f of drive.files) f.created -= 3 * DAY;
    await a.sync();
    expect(drive.live('image').map((f) => f.appProperties.image)).toEqual([one]);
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
