import { useLocation, useNavigate } from 'react-router-dom';
import { LANGS, useI18n } from '../i18n.jsx';
import { markWelcomeSeen, welcomeText } from '../welcomeText.js';
import { setTourPending } from '../tourText.js';
import { isNewAddress } from '../lib/move.js';
import MovedHere from '../components/MovedHere.jsx';
import './welcome.css';

// Shown automatically the first time the app is opened (firstRun), and later from the menu.
export default function Welcome({ firstRun = false, onDone }) {
  const { lang, setLang } = useI18n();
  const w = welcomeText[lang] ?? welcomeText.en;
  const navigate = useNavigate();
  const { pathname } = useLocation();

  // On first run, "Got it" stays where the user was going (e.g. a recipe link shared
  // to the app), so nothing is lost. replace: true keeps the phone's Back button tidy.
  const finish = (to, state) => {
    markWelcomeSeen();
    // A new user gets the quick spotlight tour the next time the recipe list is shown.
    if (firstRun) setTourPending(true);
    onDone?.();
    if (to) navigate(to, { replace: !state || pathname === to, state });
  };

  return (
    <div className="welcome">
      <div className="segmented welcome-lang" role="group" aria-label="Kieli / Language">
        {LANGS.map((l) => (
          <button key={l.code} className={lang === l.code ? 'active' : ''} aria-pressed={lang === l.code} onClick={() => setLang(l.code)}>
            {l.label}
          </button>
        ))}
      </div>
      <h1>{w.title}</h1>
      <p className="welcome-intro">{w.intro}</p>
      {firstRun && isNewAddress() && <MovedHere onRestore={() => finish('/settings', { focus: 'backup' })} />}

      <section className="panel welcome-point">
        <span className="welcome-icon" aria-hidden="true">📚</span>
        <div>
          <h2>{w.ownTitle}</h2>
          <p>{w.ownText}</p>
        </div>
      </section>
      <section className="panel welcome-point">
        <span className="welcome-icon" aria-hidden="true">📱</span>
        <div>
          <h2>{w.deviceTitle}</h2>
          <p>{isNewAddress() ? w.deviceText : w.deviceTextOld}</p>
          <p><a href={lang === 'en' ? './tietosuoja#en' : './tietosuoja'}>{w.privacy}</a></p>
        </div>
      </section>
      <section className="panel welcome-point welcome-backup">
        <span className="welcome-icon" aria-hidden="true">💾</span>
        <div>
          <h2>{w.backupTitle}</h2>
          <p>{w.backupText}</p>
        </div>
      </section>

      <div className="welcome-actions">
        <button className="btn btn-primary" onClick={() => finish(firstRun && pathname !== '/welcome' ? null : '/')}>
          {firstRun ? w.start : w.back}
        </button>
        <button className="btn" onClick={() => finish('/settings', { focus: 'backup' })}>
          💾 {w.toBackup}
        </button>
      </div>
      {firstRun && <p className="hint welcome-later">{w.later}</p>}
    </div>
  );
}
