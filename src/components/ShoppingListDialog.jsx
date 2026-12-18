import { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../i18n.jsx';
import { ingredientToText } from '../lib/ingredients.js';
import { shareOrCopy, shoppableIngredients, shoppingListText } from '../lib/shoppingList.js';

/** Tick the ingredients to buy, then share them as a bullet list. Nothing is stored. */
export default function ShoppingListDialog({ heading, ingredients, onClose }) {
  const { t } = useI18n();
  const items = useMemo(() => shoppableIngredients(ingredients), [ingredients]);
  const [picked, setPicked] = useState(() => new Set(items.map((i) => i.id)));
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const titleRef = useRef();

  useEffect(() => {
    const previous = document.activeElement;
    titleRef.current?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      previous?.focus?.();
    };
  }, [onClose]);

  const chosen = items.filter((i) => picked.has(i.id));
  const text = shoppingListText(heading, chosen);
  const setAll = (ids) => {
    setStatus('');
    setPicked(new Set(ids));
  };
  const toggle = (id) => {
    setStatus('');
    setPicked((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  };

  async function share() {
    setBusy(true);
    const result = await shareOrCopy(text);
    setBusy(false);
    if (result === 'shared') onClose();
    else setStatus(result === 'cancelled' ? '' : result);
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="shop-title" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2 id="shop-title" ref={titleRef} tabIndex={-1}>🛒 {t('shoppingList')}</h2>
          <button className="menu-btn" onClick={onClose} aria-label={t('close')}>✕</button>
        </div>
        <p className="hint">{t('shoppingHint')}</p>
        <div className="row">
          <button type="button" className="btn btn-ghost btn-small" onClick={() => setAll(items.map((i) => i.id))}>
            {t('selectAll')}
          </button>
          <button type="button" className="btn btn-ghost btn-small" onClick={() => setAll([])}>
            {t('selectNone')}
          </button>
        </div>
        <ul className="shop-items">
          {items.map((i) => (
            <li key={i.id}>
              <label>
                <input type="checkbox" checked={picked.has(i.id)} onChange={() => toggle(i.id)} />
                <span>
                  {ingredientToText(i)}
                  {i.note && <span className="sub"> ({i.note})</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
        <div role="status" aria-live="polite">
          {status === 'copied' && <p className="notice">✓ {t('shoppingCopied')}</p>}
          {status === 'failed' && <p className="notice notice-error">{t('shoppingCopyFailed')}</p>}
        </div>
        {status === 'failed' && (
          <>
            <textarea readOnly rows={Math.min(10, chosen.length + 2)} value={text} onFocus={(e) => e.target.select()} />
          </>
        )}
        <div className="row modal-actions">
          <button type="button" className="btn btn-primary" disabled={!chosen.length || busy} onClick={share}>
            📤 {t('shareList', chosen.length)}
          </button>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('cancel')}</button>
        </div>
        <p className="hint">{t('shoppingPrivacy')}</p>
      </div>
    </div>
  );
}
