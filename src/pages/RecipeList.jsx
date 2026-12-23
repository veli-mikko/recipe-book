import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useI18n } from '../i18n.jsx';
import { useRecipes } from '../lib/useRecipes.js';
import { StoredImage } from '../components/images.jsx';
import { relativeDay } from '../lib/time.js';
import { setTourPending, tourPending } from '../tourText.js';
import { startTour, stopTour } from '../lib/tour.js';
import MovedHere from '../components/MovedHere.jsx';
import { isNewAddress } from '../lib/move.js';
import ClipboardOffer from '../components/ClipboardOffer.jsx';
import { DriveNotice, useDriveNotice } from '../components/DrivePanel.jsx';
import BackupReminder, { useBackupReminderDue } from '../components/BackupReminder.jsx';

// The list arrives in A to Z order; the sort is stable, so recipes opened at the same time
// (or never) stay A to Z among themselves.
const SORTS = {
  title: null,
  // Recently opened first; never-opened recipes last.
  recent: (a, b) => (b.lastOpenedAt ?? 0) - (a.lastOpenedAt ?? 0),
  // Longest since opened first, for rotating recipes; never-opened recipes come first.
  oldest: (a, b) => (a.lastOpenedAt ?? 0) - (b.lastOpenedAt ?? 0),
};

function matches(r, q) {
  if (!q) return true;
  const hay = [
    r.title,
    r.description,
    ...(r.tags ?? []),
    ...(r.ingredients ?? []).map((i) => i.name),
    ...(r.variations ?? []).flatMap((v) => [v.name, ...(v.add ?? []).map((i) => i.name)]),
  ]
    .join(' ')
    .toLowerCase();
  return q.toLowerCase().split(/\s+/).every((w) => hay.includes(w));
}

export default function RecipeList({ moveNotice = false }) {
  const { t, lang } = useI18n();
  const recipes = useRecipes();
  const [query, setQuery] = useState(() => sessionStorage.getItem('q') ?? '');
  const [tag, setTag] = useState(() => sessionStorage.getItem('tag') ?? '');
  const [favOnly, setFavOnly] = useState(() => sessionStorage.getItem('fav') === '1');
  const [sort, setSort] = useState(() => {
    const saved = localStorage.getItem('sort');
    return Object.hasOwn(SORTS, saved ?? '') ? saved : 'title';
  });

  // Spotlight tour: starts once for a new user after the welcome page, or when chosen
  // from the menu. Waits until the recipes have loaded so the list is in place.
  const location = useLocation();
  const navigate = useNavigate();
  const wantTour = location.state?.tour;
  const loaded = recipes !== null;
  const tourTimer = useRef();
  useEffect(() => {
    if (!loaded || !(wantTour || tourPending())) return;
    // Clear the request so the phone's Back button does not start the tour again.
    if (wantTour) navigate('/', { replace: true, state: null });
    clearTimeout(tourTimer.current);
    // The flag is cleared only when the tour really starts: the list can be drawn for a
    // moment on the way to another page (for example "Go to backup" on the welcome page).
    tourTimer.current = setTimeout(() => {
      setTourPending(false);
      startTour(lang);
    }, 350);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, wantTour, location.key]);
  // Leaving the list (for example by tapping a recipe) ends the tour.
  useEffect(() => () => {
    clearTimeout(tourTimer.current);
    stopTour();
  }, []);

  const backupDue = useBackupReminderDue(recipes?.length);
  const driveNotice = useDriveNotice();

  const remember = (k, v) => sessionStorage.setItem(k, v);
  const allTags = useMemo(
    () => [...new Set((recipes ?? []).flatMap((r) => r.tags ?? []))].sort((a, b) => a.localeCompare(b)),
    [recipes],
  );
  const shown = (recipes ?? []).filter(
    (r) => matches(r, query) && (!tag || r.tags?.includes(tag)) && (!favOnly || r.favourite),
  );
  if (SORTS[sort]) shown.sort(SORTS[sort]);

  return (
    <>
      {/* One bar at a time: the notice about the new address (drawn in App) comes first, then
          the Google Drive sync if it has something to tell, then a due backup reminder, then the "Paste link" bar. */}
      <ClipboardOffer hold={!!wantTour || backupDue || moveNotice || !!driveNotice} />
      {!moveNotice && driveNotice && <DriveNotice notice={driveNotice} />}
      {!moveNotice && !driveNotice && <BackupReminder recipeCount={recipes?.length} hold={!!wantTour} />}
      <div data-tour="search">
      <input
        type="search"
        className="search"
        placeholder={t('search')}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          remember('q', e.target.value);
        }}
      />
      <div className="chips">
        <button
          className={`chip ${!tag && !favOnly ? 'active' : ''}`}
          onClick={() => {
            setTag('');
            setFavOnly(false);
            remember('tag', '');
            remember('fav', '');
          }}
        >
          {t('all')}
        </button>
        <button
          className={`chip ${favOnly ? 'active' : ''}`}
          onClick={() => {
            setFavOnly(!favOnly);
            remember('fav', favOnly ? '' : '1');
          }}
        >
          ★ {t('favourites')}
        </button>
        {allTags.map((tg) => (
          <button
            key={tg}
            className={`chip ${tag === tg ? 'active' : ''}`}
            onClick={() => {
              const next = tag === tg ? '' : tg;
              setTag(next);
              remember('tag', next);
            }}
          >
            #{tg}
          </button>
        ))}
      </div>
      </div>

      {recipes?.length > 1 && (
        <label className="sort-row" data-tour="sort">
          <span>{t('sortBy')}</span>
          <select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              localStorage.setItem('sort', e.target.value);
            }}
          >
            <option value="title">{t('sortTitle')}</option>
            <option value="recent">{t('sortRecent')}</option>
            <option value="oldest">{t('sortOldest')}</option>
          </select>
        </label>
      )}

      {recipes && recipes.length === 0 && <p className="empty">{t('noRecipes')}</p>}
      {recipes && recipes.length === 0 && isNewAddress() && <MovedHere />}
      {recipes && recipes.length > 0 && shown.length === 0 && <p className="empty">{t('noMatches')}</p>}

      <ul className="cards">
        {shown.map((r, i) => {
          const thumb = r.dishPhotoId ?? r.variations?.find((v) => v.dishPhotoId)?.dishPhotoId ?? r.screenshotIds?.[0];
          return (
            <li key={r.id}>
              <Link to={`/r/${r.id}`} className="card" data-tour={i === 0 ? 'recipe' : undefined}>
                {thumb ? <StoredImage id={thumb} className="card-img" /> : <div className="card-img card-img-empty">🍽️</div>}
                <div className="card-body">
                  <div className="card-title">
                    {r.favourite && <span className="star">★ </span>}
                    {r.title || t('untitled')}
                  </div>
                  {r.variations?.length > 0 && (
                    <div className="card-sub">
                      {t('variationsCount', r.variations.length)}: {r.variations.map((v) => v.name).join(', ')}
                    </div>
                  )}
                  {r.tags?.length > 0 && <div className="card-tags">{r.tags.map((x) => `#${x}`).join(' ')}</div>}
                  <div className="card-sub">
                    🕒 {r.lastOpenedAt ? t('lastOpened', relativeDay(r.lastOpenedAt, lang)) : t('notOpenedYet')}
                  </div>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>

      <Link to="/new" className="fab" data-tour="add" aria-label={t('addRecipe')}>+</Link>
    </>
  );
}
