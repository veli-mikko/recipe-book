import { Link } from 'react-router-dom';
import { useI18n } from '../i18n.jsx';
import { moveText } from '../moveText.js';

/** At the new address, for people arriving from the old one: how to get the recipes here. */
export default function MovedHere({ onRestore }) {
  const { lang } = useI18n();
  const w = moveText[lang] ?? moveText.en;
  return (
    <section className="panel moved-here">
      <h2>📦 {w.arrivedTitle}</h2>
      <p>{w.arrivedText}</p>
      <div className="row">
        {onRestore ? (
          <button type="button" className="btn" onClick={onRestore}>{w.restore}</button>
        ) : (
          <Link to="/settings" state={{ focus: 'backup' }} className="btn">{w.restore}</Link>
        )}
      </div>
    </section>
  );
}
