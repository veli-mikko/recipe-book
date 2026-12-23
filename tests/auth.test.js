// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../worker/index.js';

const HOME = 'https://kokkivihko.ohjelma.app';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const env = {
  GOOGLE_CLIENT_ID: 'id-1',
  GOOGLE_CLIENT_SECRET: 'secret-1',
  ASSETS: { fetch: async () => new Response('asset') },
};
// Plain objects stand in for requests, because the test environment may drop Cookie and Origin headers.
const call = (method, path, headers = {}, e = env) =>
  worker.fetch({ method, url: HOME + path, headers: new Map(Object.entries(headers)) }, e);
const cookies = (res) => Object.fromEntries(res.headers.getSetCookie().map((c) => c.split(';')[0].split(/=(.*)/s).slice(0, 2)));
const google = (body, status = 200) => {
  const f = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', f);
  return f;
};

async function startLogin() {
  const res = await call('GET', '/api/auth/login');
  const to = new URL(res.headers.get('location'));
  return { res, to, state: to.searchParams.get('state'), cookie: `__Host-kv_login=${cookies(res)['__Host-kv_login']}` };
}
async function signIn() {
  const { state, cookie } = await startLogin();
  google({ refresh_token: 'refresh-1', scope: SCOPE });
  const res = await call('GET', `/api/auth/callback?code=c1&state=${state}`, { Cookie: cookie });
  return { res, session: cookies(res)['__Host-kv_session'] };
}

describe('Google sign-in', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('leaves everything outside /api/ to the app files', async () => {
    expect(await (await call('GET', '/')).text()).toBe('asset');
  });

  it('works without the Google settings, so the app can be published before them', async () => {
    const none = { ASSETS: env.ASSETS };
    expect((await call('GET', '/api/auth/login', {}, none)).headers.get('location')).toBe('/#/settings?google=setup');
    expect(await (await call('POST', '/api/auth/token', { Origin: HOME }, none)).json()).toEqual({ signedIn: false });
  });

  it('asks Google only for the files the app creates', async () => {
    const { res, to } = await startLogin();
    expect(res.status).toBe(302);
    expect(to.origin).toBe('https://accounts.google.com');
    expect(to.searchParams.get('scope')).toBe(SCOPE);
    expect(to.searchParams.get('redirect_uri')).toBe(`${HOME}/api/auth/callback`);
    expect(to.searchParams.get('code_challenge_method')).toBe('S256');
    expect(to.href).not.toContain('secret-1');
  });

  it('keeps the Google key encrypted in a cookie the app cannot read', async () => {
    const { res, session } = await signIn();
    expect(res.headers.get('location')).toBe('/#/settings?google=ok');
    expect(session).toBeTruthy();
    expect(session).not.toContain('refresh-1');
    const line = res.headers.getSetCookie().find((c) => c.startsWith('__Host-kv_session='));
    expect(line).toMatch(/HttpOnly; Secure; SameSite=Strict/);
  });

  it('refuses a return from Google that this browser did not start', async () => {
    const { cookie } = await startLogin();
    const f = google({});
    for (const headers of [{ Cookie: cookie }, {}]) {
      const res = await call('GET', '/api/auth/callback?code=c1&state=other', headers);
      expect(res.headers.get('location')).toBe('/#/settings?google=expired');
    }
    expect(f).not.toHaveBeenCalled();
  });

  it('tells the app when signing in was cancelled, the Drive box was left empty or Google failed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { state, cookie } = await startLogin();
    const back = async (query) =>
      (await call('GET', `/api/auth/callback?state=${state}${query}`, { Cookie: cookie })).headers.get('location');
    expect(await back('&error=access_denied')).toBe('/#/settings?google=cancelled');
    google({ refresh_token: 'r', scope: 'openid' });
    expect(await back('&code=c')).toBe('/#/settings?google=permission');
    google({ error: 'invalid_client' }, 401);
    expect(await back('&code=c')).toBe('/#/settings?google=error');
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('network'))));
    expect(await back('&code=c')).toBe('/#/settings?google=error');
  });

  it('gives a short-lived key only to the app itself', async () => {
    const { session } = await signIn();
    const f = google({ access_token: 'access-1', expires_in: 3600 });
    const Cookie = `__Host-kv_session=${session}`;
    expect((await call('POST', '/api/auth/token', { Cookie, Origin: 'https://evil.example' })).status).toBe(403);
    expect((await call('POST', '/api/auth/token', { Cookie })).status).toBe(403);
    expect(f).not.toHaveBeenCalled();
    const res = await call('POST', '/api/auth/token', { Cookie, Origin: HOME });
    expect(await res.json()).toEqual({ signedIn: true, accessToken: 'access-1', expiresIn: 3600 });
    expect(f.mock.calls[0][1].body.get('refresh_token')).toBe('refresh-1');
  });

  it('does not accept a sign-in cookie or a changed cookie as a session', async () => {
    const { cookie } = await startLogin();
    const f = google({});
    for (const value of [cookie.split(/=(.*)/s)[1], 'x', 'a.b']) {
      const res = await call('POST', '/api/auth/token', { Cookie: `__Host-kv_session=${value}`, Origin: HOME });
      expect(await res.json()).toEqual({ signedIn: false });
    }
    expect(f).not.toHaveBeenCalled();
  });

  it('signs out when the permission was withdrawn, but not when Google is only out of reach', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { session } = await signIn();
    const headers = { Cookie: `__Host-kv_session=${session}`, Origin: HOME };
    google({ error: 'backend' }, 500);
    const down = await call('POST', '/api/auth/token', headers);
    expect(down.status).toBe(502);
    expect(down.headers.getSetCookie()).toEqual([]);
    google({ error: 'invalid_grant' }, 400);
    const gone = await call('POST', '/api/auth/token', headers);
    expect(await gone.json()).toEqual({ signedIn: false });
    expect(cookies(gone)['__Host-kv_session']).toBe('');
  });

  it('survives an unreadable answer from Google', async () => {
    const { session } = await signIn();
    const { state, cookie } = await startLogin();
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>')));
    const back = await call('GET', `/api/auth/callback?code=c&state=${state}`, { Cookie: cookie });
    expect(back.headers.get('location')).toBe('/#/settings?google=error');
    const token = await call('POST', '/api/auth/token', { Cookie: `__Host-kv_session=${session}`, Origin: HOME });
    expect(token.status).toBe(502);
  });

  it('signs out by removing the cookie', async () => {
    const res = await call('POST', '/api/auth/logout', { Origin: HOME });
    expect(res.headers.getSetCookie()[0]).toMatch(/^__Host-kv_session=; Path=\/; Max-Age=0/);
  });
});
