// Your own helper server for link import, on Cloudflare Workers (the free plan is enough).
// It fetches a recipe page for the app, because browsers do not let a web page read other websites directly.
// Setup: see proxy/README.md. Afterwards, paste the worker's address (https://<name>.<you>.workers.dev)
// into the app: Menu → Settings and backup → Link import helper server.

// The app's own addresses. Only pages served from these may use the helper.
const ALLOWED_ORIGINS = [
  'https://kokkivihko.ohjelma.app',
  // The old addresses, in use until the move ends (1 December 2027).
  'https://kokkivihko.app',
  'https://veli-mikko.github.io',
];

export default {
  async fetch(request) {
    // Only answer requests made by the app's own pages. This stops casual misuse by other websites;
    // it is not a password, because a determined person can fake these headers.
    const origin = request.headers.get('Origin') ?? '';
    const referer = request.headers.get('Referer') ?? '';
    const allowed =
      ALLOWED_ORIGINS.find((o) => o === origin) ?? ALLOWED_ORIGINS.find((o) => referer.startsWith(`${o}/`));
    if (!allowed) return new Response('Forbidden', { status: 403 });
    const cors = {
      'Access-Control-Allow-Origin': allowed,
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      Vary: 'Origin',
    };
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });

    const target = new URL(request.url).searchParams.get('url');
    if (!target || !/^https?:\/\//i.test(target)) {
      return new Response('Missing ?url=', { status: 400, headers: cors });
    }
    const res = await fetch(target, {
      headers: { 'User-Agent': 'Mozilla/5.0 (recipe-book link import)', Accept: 'text/html,image/*,*/*' },
      redirect: 'follow',
    });
    const type = res.headers.get('content-type') ?? '';
    if (!/text\/html|application\/xhtml|image\//i.test(type)) {
      return new Response('Unsupported content', { status: 415, headers: cors });
    }
    return new Response(res.body, { status: res.status, headers: { ...cors, 'Content-Type': type } });
  },
};
