import { Link, useNavigate } from 'react-router-dom';
import { useI18n } from '../i18n.jsx';
import { FileButton, storeScreenshots } from '../components/images.jsx';
import { emptyRecipe } from '../lib/db.js';

export default function AddChooser() {
  const { t } = useI18n();
  const navigate = useNavigate();
  return (
    <>
      <h1>{t('howToAdd')}</h1>
      <div className="choices">
        <Link to="/edit/new" className="choice">
          <span className="choice-icon">✍️</span>
          <span>
            <strong>{t('typeManually')}</strong>
            <small>{t('typeManuallyHint')}</small>
          </span>
        </Link>
        <Link to="/import" className="choice">
          <span className="choice-icon">🔗</span>
          <span>
            <strong>{t('fromLink')}</strong>
            <small>{t('fromLinkHint')}</small>
          </span>
        </Link>
        <FileButton
          multiple
          className="choice"
          onFiles={async (files) => {
            const draft = { ...emptyRecipe(), screenshotIds: await storeScreenshots(files) };
            navigate('/edit/new', { state: { draft } });
          }}
        >
          <span className="choice-icon">🖼️</span>
          <span>
            <strong>{t('fromScreenshot')}</strong>
            <small>{t('fromScreenshotHint')}</small>
          </span>
        </FileButton>
      </div>
    </>
  );
}
