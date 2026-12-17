import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useI18n } from '../i18n.jsx';
import { emptyRecipe, putImage } from '../lib/db.js';
import { fetchViaProxies, getHelper, importFromUrl } from '../lib/importRecipe.js';
import { shrinkPhoto } from '../lib/images.js';
import { normaliseUrl } from '../lib/url.js';

export default function ImportLink() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [url, setUrl] = useState(params.get('url') ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const started = useRef(false);

  const run = async (target = url) => {
    const u = normaliseUrl(target);
    if (!u) return;
    setBusy(true);
    setError('');
    let data;
    try {
      data = await importFromUrl(u);
    } catch {
      setBusy(false);
      setError(getHelper() ? t('importFailedFetch') : t('noHelper'));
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
      {!getHelper() && (
        <div className="notice">
          {t('noHelper')}{' '}
          <Link to="/settings" state={{ focus: 'link-helper' }}>{t('openSettings')}</Link>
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
        autoFocus
      />
      <div className="row">
        <button className="btn btn-primary" disabled={busy || !url.trim()}>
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
      {getHelper() && <p className="privacy-note">🔒 {t('importPrivacy')}</p>}
    </form>
  );
}
