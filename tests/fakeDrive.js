// An in-memory Google Drive that answers the calls the app makes (src/lib/drive.js).
import { createHash } from 'node:crypto';

export class FakeDrive {
  files = [];
  log = [];
  user = { permissionId: 'u1', emailAddress: 'test@example.com' };
  sessions = new Map();

  view = (f) => ({
    id: f.id,
    name: f.name,
    createdTime: new Date(f.created).toISOString(),
    appProperties: f.appProperties,
    md5Checksum: createHash('md5').update(f.content).digest('hex'),
  });
  live = (kind) => this.files.filter((f) => !f.trashed && f.appProperties.kokkivihko === kind);

  /** body: Buffer. Returns { status, headers, body }. */
  handle(method, href, headers, body) {
    const url = new URL(href);
    const ok = (v, h = {}) => ({ status: 200, headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify(v) });
    const id = url.pathname.match(/\/files\/([^/]+)$/)?.[1];
    this.log.push(`${method} ${url.pathname}`);
    if (headers.authorization !== 'Bearer ok') return { status: 401, headers: {}, body: '{}' };
    if (url.pathname.endsWith('/about')) return ok({ user: this.user });
    if (url.pathname.startsWith('/session/')) {
      const s = this.sessions.get(url.pathname);
      return ok(this.view(this.save(s.id, s.meta, body, headers['content-type'])));
    }
    if (url.pathname.startsWith('/upload/')) {
      if (url.searchParams.get('uploadType') === 'resumable') {
        const path = `/session/${this.sessions.size}`;
        this.sessions.set(path, { id, meta: JSON.parse(body.toString()) });
        return ok({}, { Location: `https://www.googleapis.com${path}`, 'Access-Control-Expose-Headers': 'Location' });
      }
      const mark = headers['content-type'].split('boundary=')[1];
      const head = body.indexOf('\r\n\r\n') + 4;
      const metaEnd = body.indexOf(`\r\n--${mark}`, head);
      const start = body.indexOf('\r\n\r\n', metaEnd) + 4;
      const type = body.subarray(metaEnd, start).toString().match(/Content-Type: (.*)\r/)[1];
      const content = body.subarray(start, body.lastIndexOf(`\r\n--${mark}--`));
      return ok(this.view(this.save(id, JSON.parse(body.subarray(head, metaEnd).toString()), content, type)));
    }
    if (method === 'GET' && id) {
      const f = this.files.find((x) => x.id === id && !x.trashed);
      return f ? { status: 200, headers: { 'Content-Type': f.type }, body: f.content } : { status: 404, headers: {}, body: '{}' };
    }
    if (method === 'GET') {
      const kind = url.searchParams.get('q').match(/value='(\w+)'/)[1];
      return ok({ files: this.live(kind).map(this.view) });
    }
    return ok(this.view(this.save(id, JSON.parse(body.toString()))));
  }

  save(id, meta, content, type) {
    let f = this.files.find((x) => x.id === id);
    if (!f) {
      f = { id: `d${this.files.length + 1}`, name: '', appProperties: {}, trashed: false, created: Date.now(), content: Buffer.alloc(0) };
      this.files.push(f);
    }
    Object.assign(f, meta, { appProperties: { ...f.appProperties, ...meta.appProperties } });
    if (content) Object.assign(f, { content: Buffer.from(content), type });
    return f;
  }
}
