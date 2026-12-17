import { useEffect, useState } from 'react';
import { useI18n } from '../i18n.jsx';
import { downloadBackup, restoreBackup } from '../lib/backup.js';
import { DEFAULT_PROXIES, getProxies, setProxies } from '../lib/importRecipe.js';
import { formatBytes } from '../lib/images.js';
import { FileButton } from '../components/images.jsx';

export default function Settings() {
  const { t } = useI18n();
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [estimate, setEstimate] = useState(null);
  const [persisted, setPersisted] = useState(null);
  const [proxyText, setProxyText] = useState(() => getProxies().join('\n'));
  const [proxySaved, setProxySaved] = useState(false);

  const refreshStorage = () => {
    navigator.storage?.estimate?.().then(setEstimate).catch(() => {});
    navigator.storage?.persisted?.().then(setPersisted).catch(() => {});
  };
  useEffect(refreshStorage, []);

  return (
    <div className="form">
      <h1>{t('settings')}</h1>

      <section className="panel">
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

      <section className="panel">
        <h2>{t('linkHelper')}</h2>
        <p className="hint">{t('linkHelperHint')}</p>
        <textarea
          rows={4}
          value={proxyText}
          spellCheck={false}
          onChange={(e) => {
            setProxyText(e.target.value);
            setProxySaved(false);
          }}
        />
        <div className="row">
          <button
            className="btn"
            onClick={() => {
              setProxies(proxyText.split('\n').map((s) => s.trim()).filter((s) => s.includes('{url}')));
              setProxyText(getProxies().join('\n'));
              setProxySaved(true);
            }}
          >
            {proxySaved ? `✓ ${t('saved')}` : t('save')}
          </button>
          <button
            className="btn btn-ghost"
            onClick={() => {
              setProxies([]);
              setProxyText(DEFAULT_PROXIES.join('\n'));
              setProxySaved(true);
            }}
          >
            {t('resetDefaults')}
          </button>
        </div>
      </section>
    </div>
  );
}
