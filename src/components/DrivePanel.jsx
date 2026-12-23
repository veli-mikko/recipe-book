import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useI18n } from '../i18n.jsx';
import { driveText } from '../driveText.js';
import { loginStarted, signOut, switchAccount, sync, useSync } from '../lib/sync.js';

/** `authuser` opens the folder with the right account when the browser has several Google accounts. */
const folderUrl = (id, email) => `https://drive.google.com/drive/folders/${encodeURIComponent(id)}?authuser=${encodeURIComponent(email)}`;

/** Settings section: connect Google Drive, see how the sync is doing, sign out. */
export default function DrivePanel() {
  const { lang } = useI18n();
  const w = driveText[lang] ?? driveText.en;
  const s = useSync();
  const [params] = useSearchParams();
  const [failed, setFailed] = useState(false);
  const loginError = Object.hasOwn(w.login, params.get('google') ?? '') && w.login[params.get('google')];
  const signedIn = ['syncing', 'ok', 'offline', 'error'].includes(s.phase) && s.email;
  const when = s.lastSync && new Date(s.lastSync).toLocaleString(lang === 'fi' ? 'fi-FI' : 'en-GB', { dateStyle: 'short', timeStyle: 'short' });
  const leave = () => {
    setFailed(false);
    signOut().catch(() => setFailed(true));
  };
  const signOutButton = <button type="button" className="btn" onClick={leave}>{w.signOut}</button>;
  const login = (label) => (
    <div className="row">
      <a className="btn btn-primary" href="/api/auth/login" onClick={loginStarted}>{label}</a>
    </div>
  );

  return (
    <section className="panel drive-panel" id="drive">
      <h2>{w.title}</h2>
      {s.phase === 'mismatch' ? (
        <>
          <p>{w.mismatch(s.email, s.previous)}</p>
          <div className="row">
            <button type="button" className="btn" onClick={() => switchAccount()}>{w.useAccount(s.email)}</button>
            {signOutButton}
          </div>
        </>
      ) : s.phase === 'expired' ? (
        <>
          <p>{w.expired}</p>
          {login(w.again)}
        </>
      ) : signedIn ? (
        <>
          <p role="status" className={s.phase === 'error' ? 'error' : undefined}>
            {s.phase === 'syncing' && (s.picturesLeft ? w.picturesLeft(s.picturesLeft) : w.syncing)}
            {s.phase === 'ok' && `✓ ${w.ok}`}
            {s.phase === 'offline' && w.offline}
            {s.phase === 'error' && w.errors[s.error]}
          </p>
          <p className="hint">{w.account(s.email, when)}</p>
          {s.folderId && (
            <>
              <p><a href={folderUrl(s.folderId, s.email)} target="_blank" rel="noreferrer">{w.open}</a></p>
              <p className="hint">{w.openHint}</p>
            </>
          )}
          <div className="row">
            <button type="button" className="btn" disabled={s.phase === 'syncing'} onClick={() => sync()}>{w.now}</button>
            {signOutButton}
          </div>
        </>
      ) : (
        <>
          <p>{w.intro}</p>
          {s.phase === 'error' && <p className="error" role="alert">{w.errors[s.error]}</p>}
          {s.phase === 'offline' && <p className="notice">{w.offline}</p>}
          {login(w.connect)}
        </>
      )}
      <p className="hint">{w.rules}</p>
      <p className="hint"><a href="./tietosuoja">{w.privacy}</a></p>
      {(failed || (loginError && !signedIn)) && <p className="error" role="alert">{failed ? w.signOutFailed : loginError}</p>}
    </section>
  );
}

/** True when the user has to do something before recipes sync again. */
export const useDriveNeedsUser = () => ['expired', 'mismatch'].includes(useSync().phase);

/** Bar at the top of the recipe list. */
export function DriveNotice() {
  const { lang } = useI18n();
  const w = driveText[lang] ?? driveText.en;
  const { phase } = useSync();
  return (
    <div className="clip-offer drive-offer" role="status">
      <div className="clip-offer-text">
        <span aria-hidden="true">☁️ </span>
        {phase === 'mismatch' ? w.barMismatch : w.barExpired}
      </div>
      <div className="clip-offer-actions">
        <Link to="/settings" state={{ focus: 'drive' }} className="btn btn-primary">{w.barButton}</Link>
      </div>
    </div>
  );
}
