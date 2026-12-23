import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import { I18nProvider } from './i18n.jsx';
import App from './App.jsx';
import { cleanupOrphanImages } from './lib/db.js';
import { startSync } from './lib/sync.js';
import './fonts.css';
import './styles.css';

// A link shared to the app from another app (Android "Share" menu) arrives as ?share_url=…
const params = new URLSearchParams(location.search);
const shared = params.get('share_url') || params.get('share_text') || '';
const sharedUrl = shared.match(/https?:\/\/\S+/)?.[0];
if (location.search) history.replaceState(null, '', location.pathname + (sharedUrl ? `#/import?url=${encodeURIComponent(sharedUrl)}` : location.hash));

// Ask the browser to keep our data even when storage runs low.
navigator.storage?.persist?.().catch(() => {});
cleanupOrphanImages().catch(() => {});
startSync().catch((e) => console.warn(e));

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <I18nProvider>
      <HashRouter>
        <App />
      </HashRouter>
    </I18nProvider>
  </StrictMode>,
);
