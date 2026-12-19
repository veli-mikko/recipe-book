import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useI18n } from '../i18n.jsx';
import { listRecipes } from '../lib/db.js';
import {
  clipboardPermission,
  linkFromText,
  linkSeen,
  markLinkSeen,
  readClipboardText,
  recipeWithLink,
} from '../lib/clipboard.js';
import { tourActive } from '../lib/tour.js';
import { tourPending } from '../tourText.js';

// A "visit" starts when the app is opened or the user comes back to it from another app.
// The "Paste link" bar is offered once per visit: it goes away when closed, used, or when the
// user moves on to another page, and comes back the next time the app is opened.
let visit = 1;
let handledVisit = 0;
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') visit += 1;
  });
}

function shortLink(url) {
  try {
    const u = new URL(url);
    const s = u.hostname.replace(/^www\./, '') + (u.pathname === '/' ? '' : u.pathname);
    return s.length > 48 ? `${s.slice(0, 47)}…` : s;
  } catch {
    return url;
  }
}

/**
 * Bar at the top of the recipe list that offers a copied recipe link for import.
 * Where the browser allows reading the clipboard without a tap (Chrome on Android, after the
 * user has once allowed it), a new copied link is offered automatically. Elsewhere (iPhone)
 * a "Paste link" button is shown instead, because those phones need a tap before every paste.
 */
export default function ClipboardOffer({ hold = false }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [offer, setOffer] = useState(null);
  const shown = useRef(false);
  shown.current = !!offer;
  const holdRef = useRef(hold);
  holdRef.current = hold;

  useEffect(() => {
    let alive = true;
    const check = async () => {
      if (holdRef.current || tourActive() || tourPending()) return;
      const perm = await clipboardPermission();
      if (!alive) return;
      if (perm === 'granted') {
        try {
          const url = linkFromText(await readClipboardText(), { strict: true });
          if (!url || linkSeen(url) || recipeWithLink(await listRecipes(), url)) return;
          if (alive && !holdRef.current && !tourActive()) {
            // Offered once only: it does not come back when the list is opened again.
            markLinkSeen(url);
            setOffer({ kind: 'found', url });
          }
        } catch {
          /* the browser said no this time; nothing to show */
        }
        return;
      }
      // 'denied': the user has said no, so do not keep asking. 'unavailable': cannot paste here.
      if (perm === 'denied' || perm === 'unavailable') return;
      if (handledVisit !== visit && !tourActive()) setOffer({ kind: 'paste' });
    };
    check();
    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
      // Moving to another page ends the offer for this visit.
      if (shown.current) handledVisit = visit;
    };
  }, []);

  // A tour started from the menu while the list is already open hides the bar.
  useEffect(() => {
    if (hold) setOffer(null);
  }, [hold]);

  if (!offer) return null;

  const close = () => {
    if (offer.url) markLinkSeen(offer.url);
    handledVisit = visit;
    setOffer(null);
  };
  const importLink = (url) => {
    markLinkSeen(url);
    handledVisit = visit;
    navigate(`/import?url=${encodeURIComponent(url)}`);
  };
  const paste = async () => {
    let text;
    try {
      // Must be the first thing after the tap, or iPhone refuses.
      text = await readClipboardText();
    } catch {
      setOffer({ kind: 'message', text: t('clipDeniedList') });
      return;
    }
    const url = linkFromText(text);
    if (!url) {
      setOffer({ kind: 'message', text: t('clipNoLink') });
      return;
    }
    const existing = recipeWithLink(await listRecipes(), url);
    if (existing) setOffer({ kind: 'found', url, existing });
    else importLink(url);
  };

  return (
    <div className="clip-offer" role="status">
      <div className="clip-offer-text">
        <span aria-hidden="true">📋 </span>
        {offer.kind === 'paste' && t('clipOffer')}
        {offer.kind === 'message' && offer.text}
        {offer.kind === 'found' && !offer.existing && (
          <>
            {t('clipFound')} <strong className="clip-link">{shortLink(offer.url)}</strong>
          </>
        )}
        {offer.kind === 'found' && offer.existing && t('clipExisting', offer.existing.title || t('untitled'))}
      </div>
      <div className="clip-offer-actions">
        {offer.kind === 'paste' && (
          <button type="button" className="btn btn-primary" onClick={paste}>{t('clipPasteBtn')}</button>
        )}
        {offer.kind === 'found' && !offer.existing && (
          <button type="button" className="btn btn-primary" onClick={() => importLink(offer.url)}>{t('clipImport')}</button>
        )}
        {offer.kind === 'found' && offer.existing && (
          <>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                markLinkSeen(offer.url);
                handledVisit = visit;
                navigate(`/r/${offer.existing.id}`);
              }}
            >
              {t('clipOpen')}
            </button>
            <button type="button" className="btn" onClick={() => importLink(offer.url)}>{t('clipImportAgain')}</button>
          </>
        )}
        <button type="button" className="icon-btn" aria-label={t('close')} onClick={close}>✕</button>
      </div>
    </div>
  );
}
