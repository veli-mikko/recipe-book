import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useI18n } from '../i18n.jsx';
import { downloadBackup, restoreBackup } from '../lib/backup.js';
import { DEFAULT_HELPER, getHelper, setHelper } from '../lib/importRecipe.js';
import { formatBytes } from '../lib/images.js';
import { FileButton } from '../components/images.jsx';

export default function Settings() {
  const { t } = useI18n();
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [estimate, setEstimate] = useState(null);
  const [persisted, setPersisted] = useState(null);
  // The built-in helper address is never shown on screen; the field shows only an address the user typed.
  const shownHelper = (tpl) => (tpl === DEFAULT_HELPER ? '' : tpl.replace('/?url={url}', ''));
  const [helper, setHelperText] = useState(() => shownHelper(getHelper()));
  const [customHelper, setCustomHelper] = useState(() => getHelper() !== DEFAULT_HELPER);
  const [helperOpen, setHelperOpen] = useState(customHelper);
  const [proxySaved, setProxySaved] = useState(false);

  const refreshStorage = () => {
    navigator.storage?.estimate?.().then(setEstimate).catch(() => {});
    navigator.storage?.persisted?.().then(setPersisted).catch(() => {});
  };
  useEffect(refreshStorage, []);
  const { state } = useLocation();
  useEffect(() => {
    if (state?.focus) document.getElementById(state.focus)?.scrollIntoView({ block: 'start' });
  }, [state]);

  return (
    <div className="form">
      <h1>{t('settings')}</h1>

      <section className="panel" id="backup">
        <h2>{t('backup')}</h2>
        <p className="hint">{t('backupHint')}</p>
        <div className="row">
          <button
            className="btn btn-primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await downloadBackup();
              } finally {
                setBusy(false);
              }
            }}
          >
            💾 {t('exportBackup')}
          </button>
          <FileButton
            accept="application/json,.json"
            onFiles={async ([file]) => {
              setMsg('');
              try {
                const n = await restoreBackup(file);
                setMsg(t('importDone', n));
                refreshStorage();
              } catch {
                setMsg(t('importError'));
              }
            }}
          >
            📂 {t('importBackup')}
          </FileButton>
        </div>
        {msg && <p className="notice">{msg}</p>}
      </section>

      <section className="panel">
        <h2>{t('storage')}</h2>
        {estimate && <p>{t('storageUsed', formatBytes(estimate.usage), formatBytes(estimate.quota))}</p>}
        {persisted !== null && <p className="hint">{persisted ? t('persisted') : t('notPersisted')}</p>}
      </section>

      <section className="panel">
        <h2>{t('installTitle')}</h2>
        <p className="hint">{t('installHint')}</p>
      </section>

      <section className="panel" id="link-helper">
        <h2>{t('linkHelper')}</h2>
        <p className="hint">
          {t('linkHelperHint')}
          {!customHelper && ` ${t('helperDefaultHint')}`}
        </p>
        <p className="helper-status">{customHelper ? t('helperInUseCustom') : t('helperInUseDefault')}</p>
        {!helperOpen ? (
          <div className="row">
            <button className="btn btn-ghost" onClick={() => setHelperOpen(true)}>
              {t('helperChange')}
            </button>
          </div>
        ) : (
          <>
            <p className="hint">{t('helperCustomHint')}</p>
            <input
              type="text"
              inputMode="url"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              aria-label={t('helperChange')}
              placeholder="https://example.workers.dev"
              value={helper}
              onChange={(e) => {
                setHelperText(e.target.value);
                setProxySaved(false);
              }}
            />
            <div className="row">
              <button
                className="btn"
                onClick={() => {
                  const tpl = setHelper(helper);
                  setHelperText(shownHelper(tpl));
                  setCustomHelper(tpl !== DEFAULT_HELPER);
                  setProxySaved(true);
                }}
              >
                {proxySaved ? `✓ ${t('saved')}` : t('save')}
              </button>
              <a className="btn btn-ghost" href="https://github.com/veli-mikko/recipe-book/blob/main/proxy/README.md" target="_blank" rel="noreferrer">
                {t('helperGuide')}
              </a>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
