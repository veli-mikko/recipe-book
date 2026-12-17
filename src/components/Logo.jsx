/** The app's logo (a cooking pot with heart-shaped steam), drawn small for the title bar.
 *  Colours come from the page's CSS so it also works in dark mode. */
export default function Logo() {
  return (
    <svg className="logo" viewBox="72 176 368 240" aria-hidden="true" focusable="false">
      <path className="logo-heart" d="M256 200c-14-26-56-24-56 8 0 26 40 46 56 62 16-16 56-36 56-62 0-32-42-34-56-8z" />
      <rect className="logo-dark" x="110" y="282" width="292" height="26" rx="13" />
      <path className="logo-pot" d="M128 308h256v52a44 44 0 0 1-44 44H172a44 44 0 0 1-44-44z" />
      <rect className="logo-dark" x="80" y="318" width="54" height="22" rx="11" />
      <rect className="logo-dark" x="378" y="318" width="54" height="22" rx="11" />
    </svg>
  );
}
