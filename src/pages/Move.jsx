import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../i18n.jsx';
import { downloadBackup } from '../lib/backup.js';
import { NEW_URL, deadlinePassed } from '../lib/move.js';
import { useRecipes } from '../lib/useRecipes.js';
import { moveText } from '../moveText.js';

/** Step-by-step help for taking the recipes from the old address to the new one. */
export default function Move() {
  const { t, lang } = useI18n();
  const w = moveText[lang] ?? moveText.en;
  const recipes = useRecipes();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(null); // null = not tried, false = cancelled or unsure
  const [copied, setCopied] = useState(false);
  const empty = recipes?.length === 0;

  const save = async () => {
    setBusy(true);
    setSaved(null);
    try {
      setSaved(await downloadBackup());
    } catch {
      setSaved(false);
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(NEW_URL);
      setCopied(true);
    } catch {
      /* the address is also written out in the text above */
    }
  };
  const addressButtons = (
    <div className="row">
      <a className="btn btn-primary" href={NEW_URL} target="_blank" rel="noreferrer">{w.open}</a>
      <button type="button" className="btn" onClick={copy}>{copied ? `✓ ${w.copied}` : w.copy}</button>
    </div>
  );

  return (
    <div className="form">
      <h1>{w.title}</h1>
      <p>{w.intro}</p>
      {recipes && !empty && <p className="notice"><strong>{deadlinePassed() ? w.deadlineLate : w.deadline}</strong></p>}
      {recipes && <p>{empty ? w.empty : w.count(recipes.length)}</p>}
      {empty ? (
        addressButtons
      ) : (
        <>
          <section className="panel">
            <h2>{w.s1}</h2>
            <p>{w.s1Text}</p>
            <div className="row">
              <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>💾 {t('exportBackup')}</button>
            </div>
            {saved === true && <p className="notice" role="status">✓ {w.saved}</p>}
            {saved === false && <p className="notice notice-error" role="status">{w.notSaved}</p>}
          </section>
          <section className="panel">
            <h2>{w.s2}</h2>
            <p>{w.s2Text}</p>
            {addressButtons}
          </section>
          <section className="panel">
            <h2>{w.s3}</h2>
            <p>{w.s3Text}</p>
          </section>
          <section className="panel">
            <h2>{w.s4}</h2>
            <p>{w.s4Text}</p>
          </section>
        </>
      )}
      <div className="row">
        <Link to="/" className="btn">{w.back}</Link>
      </div>
    </div>
  );
}
