// Google Drive from the browser. Only files that this app has created are visible to it (scope drive.file).
const API = 'https://www.googleapis.com';
const FOLDER = 'application/vnd.google-apps.folder';
const MULTIPART_LIMIT = 4_000_000;

export class SignedOut extends Error {}
export class Offline extends Error {}
export class DriveError extends Error {
  constructor(status, reason) {
    super(`Drive ${status} ${reason}`);
    this.status = status;
    this.reason = reason;
  }
}

const request = (url, init) =>
  fetch(url, init).catch(() => {
    throw new Offline();
  });

let cached = null;
export const forgetToken = () => {
  cached = null;
};

/** A short-lived key from the app's own server (worker/index.js). */
async function token() {
  if (cached && cached.until > Date.now()) return cached.token;
  const res = await request('/api/auth/token', { method: 'POST' });
  if (!res.ok || !res.headers.get('Content-Type')?.includes('application/json')) throw new DriveError(res.status, 'auth');
  const body = await res.json();
  if (!body.signedIn) throw new SignedOut();
  cached = { token: body.accessToken, until: Date.now() + (body.expiresIn - 120) * 1000 };
  return cached.token;
}

async function call(url, init = {}, retry = true) {
  const res = await request(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${await token()}` } });
  if (res.ok) return res;
  if (res.status === 401 && retry) {
    forgetToken();
    return call(url, init, false);
  }
  const body = await res.json().catch(() => null);
  throw new DriveError(res.status, body?.error?.errors?.[0]?.reason ?? '');
}

const sendJson = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export async function account() {
  const { user } = await (await call(`${API}/drive/v3/about?fields=user(permissionId,emailAddress)`)).json();
  return { id: user.permissionId, email: user.emailAddress ?? '' };
}

/** Files are recognised by a mark (appProperties), so moving or renaming them in Drive does no harm. */
export async function list(kind) {
  const files = [];
  let page = '';
  do {
    const query = new URLSearchParams({
      q: `appProperties has { key='kokkivihko' and value='${kind}' } and trashed = false`,
      fields: 'nextPageToken,files(id,name,md5Checksum,createdTime,appProperties)',
      pageSize: '1000',
      orderBy: 'createdTime',
      ...(page && { pageToken: page }),
    });
    const body = await (await call(`${API}/drive/v3/files?${query}`)).json();
    files.push(...body.files);
    page = body.nextPageToken ?? '';
  } while (page);
  return files;
}

export async function folder(kind, name, parent) {
  const [found] = await list(kind);
  if (found) return found;
  const meta = { name, mimeType: FOLDER, appProperties: { kokkivihko: kind }, ...(parent && { parents: [parent] }) };
  return (await call(`${API}/drive/v3/files?fields=id,name,appProperties`, sendJson('POST', meta))).json();
}

export const download = async (id) => (await call(`${API}/drive/v3/files/${id}?alt=media`)).blob();

/** Moves a file to Drive's bin, where Google keeps it for 30 days. */
export const trash = (id) => call(`${API}/drive/v3/files/${id}?fields=id`, sendJson('PATCH', { trashed: true }));

/** Creates a file, or replaces the content of an existing one (`id`). */
export async function upload(meta, content, id) {
  const url = `${API}/upload/drive/v3/files${id ? `/${id}` : ''}?fields=id,name,md5Checksum&uploadType=`;
  const method = id ? 'PATCH' : 'POST';
  if (content.size <= MULTIPART_LIMIT) {
    const mark = crypto.randomUUID();
    const body = new Blob([
      `--${mark}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n`,
      `--${mark}\r\nContent-Type: ${content.type}\r\n\r\n`,
      content,
      `\r\n--${mark}--`,
    ]);
    const headers = { 'Content-Type': `multipart/related; boundary=${mark}` };
    return (await call(`${url}multipart`, { method, headers, body })).json();
  }
  const start = await call(`${url}resumable`, {
    method,
    headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': content.type },
    body: JSON.stringify(meta),
  });
  const session = start.headers.get('Location');
  if (!session?.startsWith(`${API}/`)) throw new DriveError(0, 'upload');
  return (await call(session, { method: 'PUT', body: content })).json();
}
