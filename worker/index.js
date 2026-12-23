// Server part of https://kokkivihko.ohjelma.app on Cloudflare: Google sign-in for the Drive sync.
// (proxy/worker.js is a different program, the link import helper.)
//
// Nothing is stored here. Google's long-lived key (refresh token) is kept encrypted in the user's own
// HttpOnly cookie, which the app's code cannot read, and recipes travel directly between the browser and Google.

/** Allows only the Drive files this app has created itself. */
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SESSION = '__Host-kv_session';
const LOGIN = '__Host-kv_login';
const YEAR = 60 * 60 * 24 * 365;

const encode = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const decode = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const utf8 = (s) => new TextEncoder().encode(s);
const random = () => encode(crypto.getRandomValues(new Uint8Array(32)));
const hasScope = (granted) => Boolean(granted?.split(' ').includes(SCOPE));

/** Each purpose has its own key, so a sign-in cookie cannot be used as a session. */
async function key(secret, purpose) {
  const base = await crypto.subtle.importKey('raw', utf8(secret), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: utf8('kokkivihko'), info: utf8(purpose) },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function seal(secret, purpose, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(secret, purpose), utf8(JSON.stringify(value)));
  return `${encode(iv)}.${encode(new Uint8Array(data))}`;
}

/** Returns null for anything that this server did not seal for the same purpose. */
async function unseal(secret, purpose, text) {
  if (!text) return null;
  try {
    const [iv, data] = text.split('.').map(decode);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await key(secret, purpose), data);
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    return null;
  }
}

function readCookie(request, name) {
  for (const part of (request.headers.get('Cookie') ?? '').split(/;\s*/)) {
    if (part.startsWith(`${name}=`)) return part.slice(name.length + 1);
  }
  return null;
}

const setCookie = (name, value, maxAge, sameSite) =>
  `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=${sameSite}`;

function reply(body, status, headers, cookies = []) {
  const h = new Headers({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
  for (const c of cookies) h.append('Set-Cookie', c);
  return new Response(body, { status, headers: h });
}
const json = (value, status = 200, cookies = []) =>
  reply(JSON.stringify(value), status, { 'Content-Type': 'application/json' }, cookies);
const redirect = (to, cookies = []) => reply(null, 302, { Location: to }, cookies);
/** Back to the app's settings; `result` tells the app what happened. */
const toApp = (result, cookies) => redirect(`/#/settings?google=${result}`, cookies);

const askGoogle = (config, params) =>
  fetch(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({ client_id: config.id, client_secret: config.secret, ...params }),
  });

async function login(url, config) {
  const state = random();
  const verifier = random();
  const challenge = encode(new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(verifier))));
  const to = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  to.search = new URLSearchParams({
    client_id: config.id,
    redirect_uri: `${url.origin}/api/auth/callback`,
    response_type: 'code',
    scope: SCOPE,
    access_type: 'offline',
    prompt: 'consent',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  }).toString();
  return redirect(to.href, [setCookie(LOGIN, await seal(config.secret, 'login', { state, verifier }), 600, 'Lax')]);
}

async function callback(request, url, config) {
  const clear = setCookie(LOGIN, '', 0, 'Lax');
  const pending = await unseal(config.secret, 'login', readCookie(request, LOGIN));
  if (!pending || pending.state !== url.searchParams.get('state')) return toApp('expired', [clear]);
  const code = url.searchParams.get('code');
  if (!code) return toApp('cancelled', [clear]);
  const res = await askGoogle(config, {
    grant_type: 'authorization_code',
    code,
    code_verifier: pending.verifier,
    redirect_uri: `${url.origin}/api/auth/callback`,
  }).catch(() => null);
  if (!res?.ok) {
    console.error('Code exchange failed', res?.status, (await res?.json().catch(() => null))?.error);
    return toApp('error', [clear]);
  }
  const token = await res.json().catch(() => null);
  if (!token) return toApp('error', [clear]);
  // People can leave the Drive box unticked in Google's window.
  if (!hasScope(token.scope)) return toApp('permission', [clear]);
  if (!token.refresh_token) return toApp('error', [clear]);
  return toApp('ok', [clear, setCookie(SESSION, await seal(config.secret, 'session', token.refresh_token), YEAR, 'Strict')]);
}

/** Gives the app a short-lived key to the user's own Drive files. */
async function accessToken(request, config) {
  const sealed = readCookie(request, SESSION);
  const refresh = await unseal(config.secret, 'session', sealed);
  if (!refresh) return json({ signedIn: false });
  const res = await askGoogle(config, { grant_type: 'refresh_token', refresh_token: refresh }).catch(() => null);
  if (!res?.ok) {
    const error = (await res?.json().catch(() => null))?.error;
    // The permission was withdrawn or has expired: signing in again is the only way on.
    if (error === 'invalid_grant') return json({ signedIn: false }, 200, [setCookie(SESSION, '', 0, 'Strict')]);
    console.error('Key renewal failed', res?.status, error);
    return json({ error: 'google' }, 502);
  }
  const t = await res.json().catch(() => null);
  if (!t?.access_token) return json({ error: 'google' }, 502);
  // Each use extends the cookie.
  return json({ signedIn: true, accessToken: t.access_token, expiresIn: t.expires_in }, 200, [
    setCookie(SESSION, sealed, YEAR, 'Strict'),
  ]);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    const id = env.GOOGLE_CLIENT_ID?.trim(); // wrangler.jsonc, public
    const secret = env.GOOGLE_CLIENT_SECRET?.trim(); // only in Cloudflare's settings, never in the code
    const config = id && secret ? { id, secret } : null;

    const route = `${request.method} ${url.pathname}`;
    if (route === 'GET /api/auth/login') return config ? login(url, config) : toApp('setup');
    if (route === 'GET /api/auth/callback') return config ? callback(request, url, config) : toApp('setup');
    if (request.method === 'POST') {
      // Only the app's own pages may ask for keys or sign out.
      if (request.headers.get('Origin') !== url.origin) return json({ error: 'origin' }, 403);
      if (route === 'POST /api/auth/token') return config ? accessToken(request, config) : json({ signedIn: false });
      if (route === 'POST /api/auth/logout') return json({ signedIn: false }, 200, [setCookie(SESSION, '', 0, 'Strict')]);
    }
    return json({ error: 'not found' }, 404);
  },
};
