import { Link } from 'react-router-dom';
import { useI18n } from '../i18n.jsx';
import { deadlinePassed } from '../lib/move.js';
import { moveText } from '../moveText.js';

/** Bar shown at the old address: the app has moved, move your recipes by the deadline. */
export default function MoveNotice({ onLater }) {
  const { lang } = useI18n();
  const w = moveText[lang] ?? moveText.en;
  return (
    <div className="clip-offer move-offer" role="status">
      <div className="clip-offer-text">
        <span aria-hidden="true">📦 </span>
        {deadlinePassed() ? w.barLate : w.bar}
      </div>
      <div className="clip-offer-actions">
        <Link to="/move" className="btn btn-primary">{w.how}</Link>
        <button type="button" className="btn btn-ghost" onClick={onLater}>{w.later}</button>
      </div>
    </div>
  );
}
