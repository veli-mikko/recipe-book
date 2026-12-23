import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useI18n } from '../i18n.jsx';
import { emptyRecipe, getRecipe, onChange, saveEdited } from '../lib/db.js';
import { newId } from '../lib/id.js';
import { normaliseUrl, safeHttpUrl } from '../lib/url.js';
import IngredientEditor from '../components/IngredientEditor.jsx';
import { PhotoField, ScreenshotsField } from '../components/images.jsx';

/** A bare link is tidied up (https:// added); any other text, with or without a link in it, is kept as typed. */
function tidySource(text) {
  const t = text.trim();
  const url = safeHttpUrl(normaliseUrl(t));
  return url && !/\s/.test(t) ? url : t;
}

function Field({ label, hint, children }) {
  return (
    <label className="field">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

function VariationEditor({ variation, baseIngredients, onChange, onRemove }) {
  const { t } = useI18n();
  const set = (patch) => onChange({ ...variation, ...patch });
  const removed = new Set(variation.removeIds ?? []);
  return (
    <div className="variation-box">
      <Field label={t('variationName')}>
        <input value={variation.name} placeholder={t('variationNamePlaceholder')} onChange={(e) => set({ name: e.target.value })} />
      </Field>

      <div className="field">
        <span className="label">{t('extraIngredients')}</span>
        <IngredientEditor value={variation.add} onChange={(add) => set({ add })} />
      </div>

      {baseIngredients.filter((i) => i.name).length > 0 && (
        <div className="field">
          <span className="label">{t('leaveOut')}</span>
          <div className="checklist">
            {baseIngredients
              .filter((i) => i.name)
              .map((i) => (
                <label key={i.id} className="check">
                  <input
                    type="checkbox"
                    checked={removed.has(i.id)}
                    onChange={(e) => {
                      const s = new Set(removed);
                      e.target.checked ? s.add(i.id) : s.delete(i.id);
                      set({ removeIds: [...s] });
                    }}
                  />
                  <span>{[i.amount, i.name].filter(Boolean).join(' ')}</span>
                </label>
              ))}
          </div>
        </div>
      )}

      <Field label={t('extraSteps')} hint={t('stepsHint')}>
        <textarea rows={3} value={variation.steps} onChange={(e) => set({ steps: e.target.value })} />
      </Field>
      <Field label={t('notes')}>
        <textarea rows={2} value={variation.notes} onChange={(e) => set({ notes: e.target.value })} />
      </Field>
      <div className="field">
        <span className="label">{t('dishPhoto')}</span>
        <PhotoField value={variation.dishPhotoId} onChange={(dishPhotoId) => set({ dishPhotoId })} />
      </div>
      <button type="button" className="btn btn-ghost danger" onClick={onRemove}>
        🗑 {t('removeVariation')}
      </button>
    </div>
  );
}

export default function RecipeEdit() {
  const { t } = useI18n();
  const { id } = useParams();
  const { state } = useLocation();
  const navigate = useNavigate();
  const isNew = id === 'new';
  const [recipe, setRecipe] = useState(() => (isNew ? (state?.draft ?? emptyRecipe()) : null));
  const [tagsText, setTagsText] = useState(() => (recipe?.tags ?? []).join(', '));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [openVars, setOpenVars] = useState(() => new Set());
  const setVarOpen = (vid, open) =>
    setOpenVars((s) => {
      if (s.has(vid) === open) return s;
      const n = new Set(s);
      open ? n.add(vid) : n.delete(vid);
      return n;
    });

  const initial = useRef(undefined);
  const base = useRef(null); // the recipe as it was when it was read for editing
  const dirtyRef = useRef(false);
  useEffect(() => {
    if (isNew) return undefined;
    let alive = true;
    const load = () =>
      getRecipe(id).then((r) => {
        // A sync may bring a newer version while the page is open. It is shown if nothing has been edited yet;
        // otherwise saveEdited joins the two versions.
        if (!alive || dirtyRef.current || (base.current && (!r || r.updatedAt === base.current.updatedAt))) return;
        base.current = r ?? null;
        initial.current = undefined;
        setRecipe(r ?? null);
        setTagsText((r?.tags ?? []).join(', '));
      });
    load();
    const stop = onChange(load);
    return () => {
      alive = false;
      stop();
    };
  }, [id, isNew]);

  // Remember the starting point, so we can warn before unsaved changes are thrown away.
  // A draft that came from a link or screenshots counts as unsaved from the start.
  const snapshot = recipe ? JSON.stringify([recipe, tagsText]) : null;
  if (initial.current === undefined && snapshot) initial.current = isNew && state?.draft ? null : snapshot;
  const dirty = !saving && snapshot !== null && snapshot !== initial.current;
  dirtyRef.current = dirty || saving;
  useEffect(() => {
    if (!dirty) return;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  if (!recipe) return <p className="empty">…</p>;
  const set = (patch) => setRecipe((r) => ({ ...r, ...patch }));

  const save = async (e) => {
    e.preventDefault();
    if (!recipe.title.trim()) {
      setError(t('titleRequired'));
      window.scrollTo(0, 0);
      return;
    }
    setSaving(true);
    const clean = (list) => list.filter((i) => i.name.trim() || i.amount.trim());
    const baseIds = new Set(recipe.ingredients.map((i) => i.id));
    const edited = {
      ...recipe,
      title: recipe.title.trim(),
      // A web link is tidied up; other text (e.g. "Grandma's cookbook p. 12") is kept as it is.
      sourceUrl: tidySource(recipe.sourceUrl),
      tags: base.current && tagsText === base.current.tags.join(', ') ? base.current.tags : [...new Set(tagsText.split(',').map((s) => s.trim().toLowerCase().replace(/^#/, '')).filter(Boolean))],
      ingredients: clean(recipe.ingredients),
      variations: recipe.variations
        .filter((v) => v.name.trim())
        .map((v) => ({ ...v, name: v.name.trim(), add: clean(v.add), removeIds: (v.removeIds ?? []).filter((x) => baseIds.has(x)) })),
    };
    const saved = await saveEdited(edited, base.current);
    navigate(`/r/${saved.id}`, { replace: true });
  };

  return (
    <form onSubmit={save} className="form">
      <h1>{isNew ? t('newRecipe') : t('editRecipe')}</h1>
      {error && <p className="error">{error}</p>}
      {state?.notice && <p className="notice">{state.notice}</p>}

      <Field label={t('title')}>
        <input value={recipe.title} placeholder={t('titlePlaceholder')} onChange={(e) => set({ title: e.target.value })} />
      </Field>
      <div className="two-col">
        <Field label={t('servings')}>
          <input inputMode="numeric" value={recipe.servings} onChange={(e) => set({ servings: e.target.value })} />
        </Field>
        <Field label={t('time')}>
          <input value={recipe.time} placeholder={t('timePlaceholder')} onChange={(e) => set({ time: e.target.value })} />
        </Field>
      </div>
      <Field label={t('tags')} hint={t('tagsHint')}>
        <input value={tagsText} onChange={(e) => setTagsText(e.target.value)} />
      </Field>
      <Field label={t('sourceUrl')} hint={t('sourceHint')}>
        <input type="text" inputMode="url" autoCapitalize="off" autoCorrect="off" value={recipe.sourceUrl} placeholder="https://…" onChange={(e) => set({ sourceUrl: e.target.value })} />
      </Field>
      <Field label={t('description')}>
        <textarea rows={2} value={recipe.description} onChange={(e) => set({ description: e.target.value })} />
      </Field>

      <section className="field">
        <span className="label">{t('dishPhoto')}</span>
        <PhotoField value={recipe.dishPhotoId} onChange={(dishPhotoId) => set({ dishPhotoId })} />
      </section>

      <section className="field">
        <span className="label">{t('screenshots')}</span>
        <ScreenshotsField value={recipe.screenshotIds} onChange={(screenshotIds) => set({ screenshotIds })} />
      </section>

      <section className="field">
        <span className="label">{t('ingredients')}</span>
        <IngredientEditor value={recipe.ingredients} onChange={(ingredients) => set({ ingredients })} />
      </section>

      <Field label={t('steps')} hint={t('stepsHint')}>
        <textarea rows={6} value={recipe.steps} onChange={(e) => set({ steps: e.target.value })} />
      </Field>
      <Field label={t('notes')}>
        <textarea rows={3} value={recipe.notes} onChange={(e) => set({ notes: e.target.value })} />
      </Field>

      <section className="field">
        <span className="label">{t('variations')}</span>
        <span className="hint">{t('variationsHint')}</span>
        {recipe.variations.map((v) => (
          <details
            key={v.id}
            className="variation"
            open={openVars.has(v.id)}
            onToggle={(e) => setVarOpen(v.id, e.currentTarget.open)}
          >
            <summary>{v.name || t('variationNamePlaceholder')}</summary>
            <VariationEditor
              variation={v}
              baseIngredients={recipe.ingredients}
              onChange={(nv) => set({ variations: recipe.variations.map((x) => (x.id === v.id ? nv : x)) })}
              onRemove={() => set({ variations: recipe.variations.filter((x) => x.id !== v.id) })}
            />
          </details>
        ))}
        <button
          type="button"
          className="btn"
          onClick={() => {
            const v = { id: newId(), name: '', add: [], removeIds: [], steps: '', notes: '', dishPhotoId: null };
            set({ variations: [...recipe.variations, v] });
            setVarOpen(v.id, true);
          }}
        >
          + {t('addVariation')}
        </button>
      </section>

      <div className="save-bar">
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => {
            if (dirty && !confirm(t('unsavedChanges'))) return;
            navigate(-1);
          }}
        >
          {t('cancel')}
        </button>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? t('saving') : t('save')}
        </button>
      </div>
    </form>
  );
}
