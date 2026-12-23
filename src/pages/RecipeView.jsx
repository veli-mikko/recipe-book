import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useI18n } from '../i18n.jsx';
import { deleteRecipe, getRecipe, markOpened, onChange, updateRecipe } from '../lib/db.js';
import { useSync } from '../lib/sync.js';
import { driveText } from '../driveText.js';
import { relativeDay } from '../lib/time.js';
import { ingredientsFor, stepsFor } from '../lib/variations.js';
import { normaliseUrl, safeHttpUrl } from '../lib/url.js';
import { Lightbox, StoredImage } from '../components/images.jsx';
import ShoppingListDialog from '../components/ShoppingListDialog.jsx';

// The recipe opened most recently in this app session, so that returning to it soon after
// (e.g. from the edit page) is not counted as a new opening.
const SAME_VISIT_MS = 30 * 60 * 1000;
let lastVisit = { id: null, at: 0, prev: null };

export default function RecipeView() {
  const { t, lang } = useI18n();
  const { id } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [recipe, setRecipe] = useState(undefined);
  const [zoomId, setZoomId] = useState(null);
  // When this recipe was opened before this visit (shown on the page).
  const [prevOpened, setPrevOpened] = useState(null);
  const [shopping, setShopping] = useState(false);
  const syncing = useSync().phase !== 'off';

  useEffect(() => {
    const load = () => getRecipe(id).then((r) => setRecipe(r ?? null));
    load();
    return onChange(load);
  }, [id]);

  // Record the opening once per visit. Switching variations, or coming back from the edit page
  // soon after, does not count as a new opening.
  useEffect(() => {
    const now = Date.now();
    if (lastVisit.id === id && now - lastVisit.at < SAME_VISIT_MS) {
      setPrevOpened(lastVisit.prev);
      return;
    }
    lastVisit = { id, at: now, prev: null };
    setPrevOpened(null);
    getRecipe(id)
      .then((r) => {
        if (!r || lastVisit.id !== id) return;
        lastVisit.prev = r.lastOpenedAt;
        setPrevOpened(r.lastOpenedAt);
        return markOpened(id, now);
      })
      .catch(() => {});
  }, [id]);

  if (recipe === undefined) return null;
  if (recipe === null)
    return (
      <p className="empty">
        {t('notFound')} <Link to="/">{t('back')}</Link>
      </p>
    );

  const variationId = params.get('v') ?? '';
  const variation = recipe.variations?.find((v) => v.id === variationId);
  const ingredients = ingredientsFor(recipe, variation?.id);
  const steps = stepsFor(recipe, variation?.id);
  const photo = variation?.dishPhotoId ?? recipe.dishPhotoId;

  return (
    <article className="recipe">
      {photo && (
        <button type="button" className="img-btn hero-btn" aria-label={t('enlarge')} onClick={() => setZoomId(photo)}>
          <StoredImage id={photo} className="hero" />
        </button>
      )}

      <div className="recipe-head">
        <h1>
          {recipe.title || t('untitled')}
          {variation && <span className="var-title"> · {variation.name}</span>}
        </h1>
        <button
          className={`fav-btn ${recipe.favourite ? 'on' : ''}`}
          aria-label={t('favourite')}
          aria-pressed={recipe.favourite}
          onClick={() => updateRecipe(recipe.id, { favourite: !recipe.favourite })}
        >
          {recipe.favourite ? '★' : '☆'}
        </button>
      </div>

      {(recipe.servings || recipe.time) && (
        <p className="meta">
          {recipe.servings && <span>🍽 {/^\d+(\s*[-–]\s*\d+)?$/.test(recipe.servings.trim()) ? t('servingsCount', recipe.servings) : recipe.servings}</span>}
          {recipe.time && <span>⏱ {recipe.time}</span>}
        </p>
      )}
      {recipe.tags?.length > 0 && (
        <div className="card-tags">{recipe.tags.map((x) => `#${x}`).join(' ')}</div>
      )}
      {prevOpened && <p className="hint">🕒 {t('previouslyOpened', relativeDay(prevOpened, lang))}</p>}
      {recipe.description && <p>{recipe.description}</p>}

      {recipe.variations?.length > 0 && (
        <div className="chips variations-switch">
          <button className={`chip ${!variation ? 'active' : ''}`} onClick={() => setParams({}, { replace: true })}>
            {t('base')}
          </button>
          {recipe.variations.map((v) => (
            <button
              key={v.id}
              className={`chip ${variation?.id === v.id ? 'active' : ''}`}
              onClick={() => setParams({ v: v.id }, { replace: true })}
            >
              {v.name}
            </button>
          ))}
        </div>
      )}

      {ingredients.length > 0 && (
        <section>
          <h2>{t('ingredients')}</h2>
          <ul className="ingredients">
            {ingredients.map((i) => (
              <li key={i.id + i.status} className={`ing-${i.status}`}>
                <span className="amt">{i.amount}</span>
                <span>
                  {i.name}
                  {i.status === 'added' && <em className="badge">+ {t('added')}</em>}
                  {i.status === 'removed' && <em className="badge">{t('leftOut')}</em>}
                  {i.note && <span className="sub">⇄ {i.note}</span>}
                </span>
              </li>
            ))}
          </ul>
          <button type="button" className="btn shop-btn" onClick={() => setShopping(true)}>
            🛒 {t('addToShoppingList')}
          </button>
        </section>
      )}

      {(steps.base.length > 0 || steps.extra.length > 0) && (
        <section>
          <h2>{t('steps')}</h2>
          <ol className="steps">
            {steps.base.map((s, i) => <li key={`b${i}`}>{s}</li>)}
            {steps.extra.map((s, i) => <li key={`e${i}`} className="step-extra">{s}</li>)}
          </ol>
        </section>
      )}

      {(recipe.notes || variation?.notes) && (
        <section>
          <h2>{t('notes')}</h2>
          {recipe.notes && <p className="pre">{recipe.notes}</p>}
          {variation?.notes && <p className="pre">{variation.notes}</p>}
        </section>
      )}

      {recipe.screenshotIds?.length > 0 && (
        <section>
          <h2>{t('screenshots')}</h2>
          <p className="hint">{t('tapToZoom')}</p>
          <div className="shots">
            {recipe.screenshotIds.map((sid) => (
              <button key={sid} type="button" className="shot img-btn" aria-label={t('enlarge')} onClick={() => setZoomId(sid)}>
                <StoredImage id={sid} />
              </button>
            ))}
          </div>
        </section>
      )}

      {safeHttpUrl(recipe.sourceUrl) ? (
        <p>
          <a href={safeHttpUrl(recipe.sourceUrl)} target="_blank" rel="noreferrer">🔗 {t('openSource')}</a>
        </p>
      ) : (
        recipe.sourceUrl && (
          <p className="hint">
            {t('sourceUrl')}: {recipe.sourceUrl}
            {safeHttpUrl(normaliseUrl(recipe.sourceUrl)) && (
              <>
                {' '}
                <a href={safeHttpUrl(normaliseUrl(recipe.sourceUrl))} target="_blank" rel="noreferrer">🔗 {t('openSource')}</a>
              </>
            )}
          </p>
        )
      )}

      <div className="row actions">
        <Link to={`/edit/${recipe.id}`} className="btn btn-primary">✏️ {t('edit')}</Link>
        <button
          className="btn btn-ghost danger"
          onClick={async () => {
            if (confirm(syncing ? (driveText[lang] ?? driveText.en).confirmDelete : t('confirmDelete'))) {
              await deleteRecipe(recipe.id);
              navigate('/', { replace: true });
            }
          }}
        >
          🗑 {t('delete')}
        </button>
      </div>

      {shopping && (
        <ShoppingListDialog
          heading={[recipe.title || t('untitled'), variation?.name].filter(Boolean).join(' · ')}
          ingredients={ingredients}
          onClose={() => setShopping(false)}
        />
      )}
      {zoomId && <Lightbox id={zoomId} closeLabel={t('close')} onClose={() => setZoomId(null)} />}
    </article>
  );
}
