import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useI18n } from '../i18n.jsx';
import { deleteRecipe, getRecipe, onChange, saveRecipe } from '../lib/db.js';
import { ingredientsFor, stepsFor } from '../lib/variations.js';
import { normaliseUrl, safeHttpUrl } from '../lib/url.js';
import { Lightbox, StoredImage } from '../components/images.jsx';
import ShoppingListDialog from '../components/ShoppingListDialog.jsx';

export default function RecipeView() {
  const { t } = useI18n();
  const { id } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [recipe, setRecipe] = useState(undefined);
  const [zoomId, setZoomId] = useState(null);
  const [shopping, setShopping] = useState(false);

  useEffect(() => {
    const load = () => getRecipe(id).then((r) => setRecipe(r ?? null));
    load();
    return onChange(load);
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
          onClick={() => saveRecipe({ ...recipe, favourite: !recipe.favourite })}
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
            if (confirm(t('confirmDelete'))) {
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
