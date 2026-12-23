import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../proxy/worker.js';

const call = (headers, url = 'https://w.dev/?url=https%3A%2F%2Fsite.fi%2Fr') => worker.fetch(new Request(url, { headers }));

describe('helper server', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('refuses requests from other websites', async () => {
    expect((await call({ Origin: 'https://evil.example' })).status).toBe(403);
    expect((await call({})).status).toBe(403);
  });

  it('fetches pages for the app', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>ok</html>', { headers: { 'content-type': 'text/html' } })));
    const res = await call({ Origin: 'https://veli-mikko.github.io' });
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe('https://veli-mikko.github.io');
    expect(await res.text()).toBe('<html>ok</html>');
    expect(fetch).toHaveBeenCalledWith('https://site.fi/r', expect.anything());
  });

  it('serves the app at its new address', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>ok</html>', { headers: { 'content-type': 'text/html' } })));
    const res = await call({ Origin: 'https://kokkivihko.ohjelma.app' });
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe('https://kokkivihko.ohjelma.app');
    expect((await call({ Origin: 'https://other.ohjelma.app' })).status).toBe(403);
  });

  it('also serves the app at kokkivihko.app', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>ok</html>', { headers: { 'content-type': 'text/html' } })));
    const res = await call({ Origin: 'https://kokkivihko.app' });
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe('https://kokkivihko.app');
    expect((await call({ Origin: 'https://kokkivihko.app.evil.example' })).status).toBe(403);
    expect((await call({ Referer: 'https://kokkivihko.app.evil.example/x' })).status).toBe(403);
  });

  it('rejects non-web addresses', async () => {
    const res = await call({ Origin: 'https://veli-mikko.github.io' }, 'https://w.dev/?url=file%3A%2F%2F%2Fetc');
    expect(res.status).toBe(400);
  });
});
