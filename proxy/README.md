# Your own helper server for link import

Browsers do not let one website read another website directly. To read a recipe page, the app therefore
asks a small "helper server" to fetch the page for it. Free public helper servers no longer work, so you run
your own, for free, on Cloudflare Workers. It takes about 10 minutes and you only do it once.

## Steps

1. Go to https://dash.cloudflare.com/sign-up and create a free account (email and password). Confirm your email.
2. If Cloudflare asks you to choose a **workers.dev subdomain**, pick any name (for example your name).
   It becomes part of the helper's address.
3. In the left menu choose **Compute (Workers)** → **Workers & Pages** (the name may differ slightly),
   then **Create** → **Create Worker** / **Start with Hello World**.
4. Give it a name, for example `recipe-proxy`, and click **Deploy**.
5. Click **Edit code**. Delete all the code you see, and paste in the full contents of
   [`worker.js`](worker.js) from this folder (open it, then use the "Copy raw file" button). Click **Deploy**.
6. Copy the worker's address shown on the page, for example `https://recipe-proxy.yourname.workers.dev`.
7. In the app, open **☰ Menu → Settings and backup → Link import helper server**, paste the address and tap **Save**.

Test it: open **Import from link** in the app and paste the address of a recipe page.

## Good to know

- The free plan allows 100,000 requests a day, far more than you need, and never costs money.
- Cloudflare sees the addresses of the recipe pages you import. Nothing else from the app is sent.
- The helper only answers requests that come from the app's own address
  (`https://kokkivihko.ohjelma.app`, and the old `https://kokkivihko.app` and `https://veli-mikko.github.io`). This stops other websites from using it, but it is not a lock: someone who
  knows the worker address could fake that. The address of the owner's helper is built into the app's public code,
  so the worst case is that someone uses up the free daily limit; it can never cost money.
- If you run your own copy of the app, set your own address in `DEFAULT_HELPER` (`src/lib/importRecipe.js`)
  and your own site address in `ALLOWED_ORIGINS` (`worker.js`).
