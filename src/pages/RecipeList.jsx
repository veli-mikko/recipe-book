import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../i18n.jsx';
import { useRecipes } from '../lib/useRecipes.js';
import { StoredImage } from '../components/images.jsx';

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

export default function RecipeList() {
  const { t } = useI18n();
  const recipes = useRecipes();
  const [query, setQuery] = useState(() => sessionStorage.getItem('q') ?? '');
  const [tag, setTag] = useState(() => sessionStorage.getItem('tag') ?? '');
  const [favOnly, setFavOnly] = useState(() => sessionStorage.getItem('fav') === '1');

  const remember = (k, v) => sessionStorage.setItem(k, v);
  const allTags = useMemo(
    () => [...new Set((recipes ?? []).flatMap((r) => r.tags ?? []))].sort((a, b) => a.localeCompare(b)),
    [recipes],
  );
  const shown = (recipes ?? []).filter(
    (r) => matches(r, query) && (!tag || r.tags?.includes(tag)) && (!favOnly || r.favourite),
  );

  return (
    <>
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

      {recipes && recipes.length === 0 && <p className="empty">{t('noRecipes')}</p>}
      {recipes && recipes.length > 0 && shown.length === 0 && <p className="empty">{t('noMatches')}</p>}

      <ul className="cards">
        {shown.map((r) => {
          const thumb = r.dishPhotoId ?? r.variations?.find((v) => v.dishPhotoId)?.dishPhotoId ?? r.screenshotIds?.[0];
          return (
            <li key={r.id}>
              <Link to={`/r/${r.id}`} className="card">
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
                </div>
              </Link>
            </li>
          );
        })}
      </ul>

      <Link to="/new" className="fab" aria-label={t('addRecipe')}>+</Link>
    </>
  );
}
