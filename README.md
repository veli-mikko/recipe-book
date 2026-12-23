# Kokkivihko

Kokkivihko ("cook's notebook" in Finnish) is a personal recipe collection that works on your phone like an app (a PWA, "progressive web app").

**Open the app:** https://kokkivihko.ohjelma.app/

The old address https://kokkivihko.app/ works until 1 December 2027, so that people can move their recipes
(it shows how). Recipes are stored per web address, so they do not follow by themselves.

## What it does

- **Save recipes three ways:** type or paste them, import from a link, or save screenshots.
- **Variations:** one base recipe (e.g. *Pizza*) with named variations (e.g. *Margherita*, *Pepperoni*)
  that add extra ingredients, leave out base ingredients and add extra steps. Each can have its own photo.
- **Substitutes:** an ingredient can have a note such as "or oat milk".
- **Photos:** a photo of the finished dish, and screenshots that you can tap to enlarge.
- **Find:** search (names, ingredients, tags, variations), tag filters and favourites.
- **Finnish and English**, chosen in the menu.
- **Works offline** once opened.

## Where is my data?

Everything is stored on your device, in the browser's storage (IndexedDB). Two things can leave the device: the
address of a page you import from a link (see below) and, only if you connect **Google Drive** in the settings, your
recipes and pictures, which are copied to your own Drive so that your devices show the same recipes.
The privacy notice is `public/tietosuoja.html`.

If you do not use Google Drive, use **Menu → Settings and backup → Save a backup** regularly. The backup file
contains all recipes and pictures, and **Restore from a backup** brings them back, also on a new phone.

## Install on your phone

- **Android (Chrome):** open the app address, then menu ⋮ → *Add to Home screen* (or *Install app*).
  After installing, you can also **share** a recipe page from Chrome to the app.
- **iPhone (Safari):** open the app address, then the Share button → *Add to Home Screen*.

## Link import

The app reads the recipe data that most recipe sites publish for search engines (schema.org "Recipe").
Browsers do not let one website read another directly, so the page is fetched through **your own free helper
server** on Cloudflare, which is built into the app (`DEFAULT_HELPER` in `src/lib/importRecipe.js`), so
it works on every device without setup. How it was set up: [`proxy/README.md`](proxy/README.md). Cloudflare sees the
address of the pages you import, nothing else.

Without a helper server you can still save the link and add the recipe as a screenshot.

Imported recipes are for personal use. The app keeps the link to the original page with each recipe.

## For developers

```bash
npm install
npm run dev      # local development server
npm test         # unit tests
npm run build    # production build into dist/
```

Every push to `main` is published twice: Cloudflare builds it for https://kokkivihko.ohjelma.app (`wrangler.jsonc`),
and `.github/workflows/deploy.yml` tests, builds and publishes it to GitHub Pages for the old address.
The same build serves both; `src/lib/move.js` decides from the address whether to show the moving notice.
Cloudflare also runs `worker/index.js`, the server part for Google sign-in (`/api/auth/*`). The sync itself runs in the
browser: `src/lib/sync.js` (each device writes its own file and reads the others'; the latest change to a recipe
stays), `src/lib/drive.js` and `src/lib/syncStore.js` (deletion marks). Sign-in needs `GOOGLE_CLIENT_ID` in
`wrangler.jsonc` and `GOOGLE_CLIENT_SECRET` as a Secret in the Worker's settings in Cloudflare, never in the code.
The build uses relative paths (`base: './'`), so it works both at the domain root and under `/recipe-book/`.
The old custom domain is set in the repository's Settings → Pages.

## Licence

The app's code is released under the [MIT licence](LICENSE): anyone may use, change and share it, as long as
the licence text is kept. Your recipes are not part of the code.
