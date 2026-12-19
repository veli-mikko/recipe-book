import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useI18n } from '../i18n.jsx';
import { emptyRecipe, listRecipes, putImage } from '../lib/db.js';
import { fetchViaProxies, importFromUrl } from '../lib/importRecipe.js';
import { shrinkPhoto } from '../lib/images.js';
import { normaliseUrl } from '../lib/url.js';
import { canReadClipboard, linkFromText, markLinkSeen, readClipboardText, recipeWithLink } from '../lib/clipboard.js';

export default function ImportLink() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [url, setUrl] = useState(params.get('url') ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [pasteMsg, setPasteMsg] = useState('');
  const [existing, setExisting] = useState(null);
  const started = useRef(false);

  // "Paste and import": reads the copied link and starts the import straight away.
  const pasting = useRef(false);
  const pasteAndImport = async () => {
    // A second quick tap does nothing while the first one is still working.
    if (busy || pasting.current) return;
    pasting.current = true;
    try {
      await doPaste();
    } finally {
      pasting.current = false;
    }
  };
  const doPaste = async () => {
    let text;
    try {
      // Must be the first thing after the tap, or iPhone refuses.
      text = await readClipboardText();
    } catch {
      setPasteMsg(t('clipDenied'));
      return;
    }
    const u = linkFromText(text);
    setError('');
    setExisting(null);
    if (!u) {
      setPasteMsg(t('clipNoLink'));
      return;
    }
    setPasteMsg('');
    setUrl(u);
    markLinkSeen(u);
    setBusy(true);
    let found = null;
    try {
      found = recipeWithLink(await listRecipes(), u);
    } catch {
      /* if the list cannot be read, just import */
    }
    setBusy(false);
    if (found) setExisting(found);
    else run(u);
  };

  const run = async (target = url) => {
    const u = normaliseUrl(target);
    if (!u) return;
    setBusy(true);
    setError('');
    setPasteMsg('');
    setExisting(null);
    let data;
    try {
      data = await importFromUrl(u);
    } catch {
      setBusy(false);
      setError(t('importFailedFetch'));
      return;
    }
    let dishPhotoId = null;
    if (data.imageUrl) {
      try {
        dishPhotoId = await putImage(await shrinkPhoto(await fetchViaProxies(data.imageUrl, true)));
      } catch {
        /* picture is optional */
      }
    }
    const draft = {
      ...emptyRecipe(),
      title: data.title,
      description: data.description,
      servings: data.servings,
      time: data.time,
      tags: data.tags,
      ingredients: data.ingredients,
      steps: data.steps,
      sourceUrl: u,
      dishPhotoId,
    };
    navigate('/edit/new', { state: { draft, notice: data.found ? '' : t('importNoRecipe') }, replace: true });
  };

  // A link shared from another app starts the import automatically.
  useEffect(() => {
    if (params.get('url') && !started.current) {
      started.current = true;
      run(params.get('url'));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        run();
      }}
    >
      <h1>{t('importTitle')}</h1>
      <p className="hint">{t('importHint')}</p>
      {canReadClipboard() && (
        <button type="button" className="btn btn-primary paste-btn" disabled={busy} onClick={pasteAndImport}>
          📋 {t('pasteAndImport')}
        </button>
      )}
      {pasteMsg && <p className="notice">{pasteMsg}</p>}
      {existing && (
        <div className="notice">
          <p>{t('clipExisting', existing.title || t('untitled'))}</p>
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={() => navigate(`/r/${existing.id}`)}>
              {t('clipOpen')}
            </button>
            <button type="button" className="btn" onClick={() => run(url)}>
              {t('clipImportAgain')}
            </button>
          </div>
        </div>
      )}
      <input
        type="text"
        inputMode="url"
        autoCapitalize="off"
        autoCorrect="off"
        placeholder={t('urlPlaceholder')}
        value={url}
        onChange={(e) => setUrl(e.target.value)}
      />
      <div className="row">
        <button className={canReadClipboard() ? 'btn' : 'btn btn-primary'} disabled={busy || !url.trim()}>
          {busy ? t('fetching') : t('fetch')}
        </button>
      </div>
      {error && (
        <>
          <p className="error">{error}</p>
          <button
            type="button"
            className="btn"
            onClick={() => navigate('/edit/new', { state: { draft: { ...emptyRecipe(), sourceUrl: normaliseUrl(url) } } })}
          >
            {t('saveLinkOnly')}
          </button>
        </>
      )}
      <p className="privacy-note">🔒 {t('importPrivacy')}</p>
      {canReadClipboard() && <p className="privacy-note">📋 {t('clipPrivacy')}</p>}
    </form>
  );
}
