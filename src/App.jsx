import { useEffect, useRef, useState } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import { LANGS, useI18n } from './i18n.jsx';
import RecipeList from './pages/RecipeList.jsx';
import AddChooser from './pages/AddChooser.jsx';
import RecipeEdit from './pages/RecipeEdit.jsx';
import RecipeView from './pages/RecipeView.jsx';
import ImportLink from './pages/ImportLink.jsx';
import Settings from './pages/Settings.jsx';
import Welcome from './pages/Welcome.jsx';
import Move from './pages/Move.jsx';
import MoveNotice from './components/MoveNotice.jsx';
import { isOldAddress, useMoveNotice } from './lib/move.js';
import { moveText } from './moveText.js';
import { tourText } from './tourText.js';
import { markWelcomeSeen, welcomeSeen, welcomeText } from './welcomeText.js';
import Logo from './components/Logo.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';

export default function App() {
  const { t, lang, setLang } = useI18n();
  const [menuOpen, setMenuOpen] = useState(false);
  // First-time users see the welcome page before anything else.
  const [showWelcome, setShowWelcome] = useState(() => !welcomeSeen());
  const location = useLocation();
  const [moveNotice, moveLater] = useMoveNotice();
  // Any navigation closes the menu. If a first-time user picks a page from the menu,
  // treat the welcome page as read and show the chosen page.
  const firstKey = useRef(location.key);
  useEffect(() => {
    setMenuOpen(false);
    if (location.key !== firstKey.current) {
      markWelcomeSeen();
      setShowWelcome(false);
    }
  }, [location.key]);
  useEffect(() => {
    setMenuOpen(false);
    // A page that asks to show a particular section scrolls there itself.
    if (!location.state?.focus) window.scrollTo(0, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  return (
    <>
      <header className="topbar">
        <Link to="/" className="brand"><Logo />{t('appName')}</Link>
        <button className="menu-btn" data-tour="menu" aria-label={t('menu')} aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>☰</button>
      </header>

      {menuOpen && (
        <div className="sheet-backdrop" onClick={() => setMenuOpen(false)}>
          <nav className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head">
              <strong>{t('menu')}</strong>
              <button className="icon-btn" aria-label={t('close')} onClick={() => setMenuOpen(false)}>✕</button>
            </div>
            <Link to="/" className="sheet-link">📖 {t('recipes')}</Link>
            <Link to="/new" className="sheet-link">➕ {t('addRecipe')}</Link>
            <Link to="/import" className="sheet-link">🔗 {t('importLink')}</Link>
            <Link to="/settings" className="sheet-link">⚙️ {t('settings')}</Link>
            <Link to="/" state={{ tour: true }} className="sheet-link">🧭 {(tourText[lang] ?? tourText.en).menuLink}</Link>
            <Link to="/welcome" className="sheet-link">ℹ️ {(welcomeText[lang] ?? welcomeText.en).menuLink}</Link>
            {isOldAddress() && <Link to="/move" className="sheet-link">📦 {(moveText[lang] ?? moveText.en).title}</Link>}
            <div className="sheet-section">
              <div className="label">🌐 {t('language')}</div>
              <div className="segmented">
                {LANGS.map((l) => (
                  <button key={l.code} className={lang === l.code ? 'active' : ''} onClick={() => setLang(l.code)}>
                    {l.label}
                  </button>
                ))}
              </div>
            </div>
          </nav>
        </div>
      )}

      <main className="page">
        <ErrorBoundary resetKey={location.pathname} message={t('somethingWrong')} homeLabel={t('recipes')}>
        {moveNotice && (showWelcome || location.pathname === '/') && <MoveNotice onLater={moveLater} />}
        {showWelcome ? (
          <Welcome firstRun onDone={() => setShowWelcome(false)} />
        ) : (
        <Routes>
          <Route path="/" element={<RecipeList moveNotice={moveNotice} />} />
          <Route path="/new" element={<AddChooser />} />
          <Route path="/import" element={<ImportLink />} />
          <Route path="/edit/:id" element={<RecipeEdit />} />
          <Route path="/r/:id" element={<RecipeView />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/welcome" element={<Welcome />} />
          <Route path="/move" element={<Move />} />
          <Route path="*" element={<RecipeList />} />
        </Routes>
        )}
        </ErrorBoundary>
      </main>
    </>
  );
}
