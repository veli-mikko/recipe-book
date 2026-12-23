import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useI18n } from '../i18n.jsx';
import { driveText } from '../driveText.js';
import { saveRecipe } from '../lib/db.js';
import { newId } from '../lib/id.js';
import { listCopies, onCopiesChange, removeCopy } from '../lib/syncStore.js';
import { loginStarted, signOut, switchAccount, sync, useSync } from '../lib/sync.js';

/** `authuser` opens the folder with the right account when the browser has several Google accounts. */
const folderUrl = (id, email) => `https://drive.google.com/drive/folders/${encodeURIComponent(id)}?authuser=${encodeURIComponent(email)}`;

const DAY = 24 * 60 * 60 * 1000;
const dateTime = (ms, lang) => new Date(ms).toLocaleString(lang === 'fi' ? 'fi-FI' : 'en-GB', { dateStyle: 'short', timeStyle: 'short' });

function useCopies() {
  const [copies, setCopies] = useState([]);
  useEffect(() => {
    const load = () => listCopies().then(setCopies).catch(() => {});
    load();
    return onCopiesChange(load);
  }, []);
  return copies;
}

/** The versions that did not stay when a recipe had been changed in two places (syncStore.js). */
function SavedVersions() {
  const { t, lang } = useI18n();
  const w = driveText[lang] ?? driveText.en;
  const copies = useCopies();
  const { state } = useLocation();
  const box = useRef(null);
  const any = copies.length > 0;
  useEffect(() => {
    if (any && state?.focus === 'copies') box.current?.scrollIntoView({ block: 'start' });
  }, [any, state]);
  if (!any) return null;
  const restore = async ({ key, recipe }) => {
    await saveRecipe({ ...recipe, id: newId(), title: w.copyName(recipe.title || t('untitled')) });
    await removeCopy(key);
  };
  return (
    <div className="saved-versions" ref={box}>
      <h3>{w.copiesTitle}</h3>
      <p className="hint">{w.copiesText}</p>
      <ul className="copies">
        {copies.map((c) => (
          <li key={c.key}>
            <strong>{c.recipe.title || t('untitled')}</strong>
            <span className="hint">{w.copyChanged(dateTime(c.recipe.updatedAt, lang))}</span>
            <div className="row">
              <button type="button" className="btn" onClick={() => restore(c)}>{w.copyRestore}</button>
              <button type="button" className="btn btn-ghost danger" onClick={() => confirm(w.copyDeleteConfirm) && removeCopy(c.key)}>
                {w.copyDelete}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Settings section: connect Google Drive, see how the sync is doing, sign out. */
export default function DrivePanel() {
  const { lang } = useI18n();
  const w = driveText[lang] ?? driveText.en;
  const s = useSync();
  const [params] = useSearchParams();
  const [failed, setFailed] = useState(false);
  const loginError = Object.hasOwn(w.login, params.get('google') ?? '') && w.login[params.get('google')];
  const signedIn = ['syncing', 'ok', 'offline', 'error'].includes(s.phase) && s.email;
  const when = s.lastSync && dateTime(s.lastSync, lang);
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
            {s.phase === 'syncing' && w.syncing}
            {s.phase === 'ok' && `✓ ${w.ok}`}
            {s.phase === 'offline' && w.offline}
            {s.phase === 'error' && w.errors[s.error]}
          </p>
          {s.phase === 'syncing' && s.picturesLeft > 0 && <p className="hint">{w.picturesLeft(s.picturesLeft)}</p>}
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
      <p className="hint"><a href={lang === 'en' ? './tietosuoja#en' : './tietosuoja'}>{w.privacy}</a></p>
      {(failed || (loginError && !signedIn)) && <p className="error" role="alert">{failed ? w.signOutFailed : loginError}</p>}
      <SavedVersions />
    </section>
  );
}

const K_COPIES_SEEN = 'copiesSeenAt';

/** What the bar on the recipe list should say, or null: 'expired' | 'mismatch' | 'error' | 'copies'. */
export function useDriveNotice() {
  const s = useSync();
  const copies = useCopies();
  const [seen, setSeen] = useState(() => Number(localStorage.getItem(K_COPIES_SEEN)));
  const fresh = copies.filter((c) => c.savedAt > seen).length;
  const markSeen = () => {
    const now = Date.now();
    localStorage.setItem(K_COPIES_SEEN, String(now));
    setSeen(now);
  };
  if (s.phase === 'expired' || s.phase === 'mismatch') return { kind: s.phase };
  // A passing problem needs no attention; a lasting one does.
  if (s.phase === 'error' && Date.now() - (s.lastSync ?? s.connectedAt) > DAY) return { kind: 'error' };
  return fresh ? { kind: 'copies', count: fresh, markSeen } : null;
}

/** Bar at the top of the recipe list. */
export function DriveNotice({ notice: { kind, count, markSeen } }) {
  const { lang } = useI18n();
  const w = driveText[lang] ?? driveText.en;
  const text = { expired: w.barExpired, mismatch: w.barMismatch, error: w.barError, copies: w.barCopies(count) }[kind];
  return (
    <div className="clip-offer drive-offer" role="status">
      <div className="clip-offer-text">
        <span aria-hidden="true">☁️ </span>
        {text}
      </div>
      <div className="clip-offer-actions">
        <Link to="/settings" state={{ focus: kind === 'copies' ? 'copies' : 'drive' }} className="btn btn-primary" onClick={markSeen}>
          {kind === 'copies' ? w.barShow : w.barButton}
        </Link>
        {markSeen && <button type="button" className="btn btn-ghost" onClick={markSeen}>{w.barOk}</button>}
      </div>
    </div>
  );
}
