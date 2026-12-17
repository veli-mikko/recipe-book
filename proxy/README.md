# Own helper server for link import (optional)

The app reads recipe pages through a "helper server" (a CORS proxy), because browsers block a web page
from reading other websites directly. By default the app uses free public helper servers. They can be slow
or stop working. If that happens, you can run your own for free on Cloudflare:

1. Create a free account at https://dash.cloudflare.com.
2. Go to **Workers & Pages → Create → Create Worker**, give it a name (e.g. `recipe-proxy`) and click **Deploy**.
3. Click **Edit code**, replace everything with the contents of `worker.js` in this folder, and click **Deploy**.
4. Copy the worker address, for example `https://recipe-proxy.yourname.workers.dev`.
5. In the app, open **Menu → Settings and backup → Link import helper server**, and enter
   `https://recipe-proxy.yourname.workers.dev/?url={url}` on the first line. Save.

The helper only accepts requests from the app's own address, so others cannot use it.
