import { useState } from 'react';
import { useI18n } from '../i18n.jsx';
import { newId } from '../lib/id.js';
import { parseIngredientLines } from '../lib/ingredients.js';

export default function IngredientEditor({ value, onChange }) {
  const { t } = useI18n();
  const [pasting, setPasting] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [openNotes, setOpenNotes] = useState(() => new Set(value.filter((i) => i.note).map((i) => i.id)));

  const update = (id, patch) => onChange(value.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  const remove = (id) => onChange(value.filter((i) => i.id !== id));
  const move = (idx, dir) => {
    const next = [...value];
    const j = idx + dir;
    if (j < 0 || j >= next.length) return;
    [next[idx], next[j]] = [next[j], next[idx]];
    onChange(next);
  };
  const toggleNote = (id) =>
    setOpenNotes((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });

  return (
    <div className="ing-editor">
      {value.map((ing, idx) => (
        <div key={ing.id} className="ing-row">
          <div className="ing-main">
            <input
              className="ing-amount"
              placeholder={t('amount')}
              value={ing.amount}
              onChange={(e) => update(ing.id, { amount: e.target.value })}
            />
            <input
              className="ing-name"
              placeholder={t('ingredient')}
              value={ing.name}
              onChange={(e) => update(ing.id, { name: e.target.value })}
            />
          </div>
          {openNotes.has(ing.id) && (
            <input
              className="ing-note"
              placeholder={`${t('substitution')}: ${t('substitutionPlaceholder')}`}
              value={ing.note}
              onChange={(e) => update(ing.id, { note: e.target.value })}
            />
          )}
          <div className="ing-actions">
            <button type="button" className="icon-btn" title={t('substitution')} onClick={() => toggleNote(ing.id)}>
              ⇄ <span className="small">{t('substitution')}</span>
            </button>
            <span className="spacer" />
            <button type="button" className="icon-btn" aria-label={t('moveUp')} onClick={() => move(idx, -1)}>↑</button>
            <button type="button" className="icon-btn" aria-label={t('moveDown')} onClick={() => move(idx, 1)}>↓</button>
            <button type="button" className="icon-btn danger" aria-label={t('remove')} onClick={() => remove(ing.id)}>✕</button>
          </div>
        </div>
      ))}

      {pasting ? (
        <div className="paste-box">
          <p className="hint">{t('pasteListHint')}</p>
          <textarea rows={6} value={pasteText} onChange={(e) => setPasteText(e.target.value)} autoFocus />
          <div className="row">
            <button
              type="button"
              className="btn"
              onClick={() => {
                const items = parseIngredientLines(pasteText);
                setOpenNotes((s) => new Set([...s, ...items.filter((i) => i.note).map((i) => i.id)]));
                onChange([...value, ...items]);
                setPasteText('');
                setPasting(false);
              }}
            >
              {t('addLines')}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setPasting(false)}>
              {t('cancel')}
            </button>
          </div>
        </div>
      ) : (
        <div className="row">
          <button
            type="button"
            className="btn"
            onClick={() => onChange([...value, { id: newId(), amount: '', name: '', note: '' }])}
          >
            + {t('addIngredient')}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setPasting(true)}>
            📋 {t('pasteList')}
          </button>
        </div>
      )}
    </div>
  );
}
