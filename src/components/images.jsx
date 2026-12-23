import { useEffect, useRef, useState } from 'react';
import { getImage, onChange, putImage } from '../lib/db.js';
import { shrinkPhoto, shrinkScreenshot } from '../lib/images.js';
import { useI18n } from '../i18n.jsx';

export function useImageUrl(id) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    if (!id) return setUrl(null);
    let objectUrl;
    let alive = true;
    const load = () =>
      getImage(id).then((img) => {
        if (!alive || !img || objectUrl) return;
        objectUrl = URL.createObjectURL(img.blob);
        setUrl(objectUrl);
      });
    load();
    // A picture that is still on its way from Google Drive appears when it arrives.
    const stop = onChange(() => !objectUrl && load());
    return () => {
      alive = false;
      stop();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id]);
  return url;
}

export function StoredImage({ id, alt = '', className, onClick }) {
  const url = useImageUrl(id);
  if (!url) return <div className={`img-placeholder ${className ?? ''}`} />;
  return <img src={url} alt={alt} className={className} onClick={onClick} loading="lazy" />;
}

export function Lightbox({ id, onClose, closeLabel = 'Close' }) {
  const closeRef = useRef();
  const url = useImageUrl(id);
  const [zoomed, setZoomed] = useState(false);
  useEffect(() => {
    const previous = document.activeElement;
    closeRef.current?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      previous?.focus?.();
    };
  }, [onClose]);
  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={closeLabel}>
      <button ref={closeRef} className="lightbox-close" onClick={onClose} aria-label={closeLabel}>✕</button>
      <div className={`lightbox-body ${zoomed ? 'zoomed' : ''}`}>
        {url && <img src={url} alt="" onClick={() => setZoomed((z) => !z)} />}
      </div>
    </div>
  );
}

/** A hidden file input opened by a button. Calls onFiles with the picked files. */
export function FileButton({ children, accept = 'image/*', multiple, onFiles, className = 'btn', capture }) {
  const ref = useRef();
  return (
    <>
      <button type="button" className={className} onClick={() => ref.current.click()}>
        {children}
      </button>
      <input
        ref={ref}
        type="file"
        accept={accept}
        multiple={multiple}
        capture={capture}
        hidden
        onChange={(e) => {
          const files = [...e.target.files];
          e.target.value = '';
          if (files.length) onFiles(files);
        }}
      />
    </>
  );
}

export async function storeScreenshots(files) {
  const ids = [];
  for (const f of files) ids.push(await putImage(await shrinkScreenshot(f)));
  return ids;
}

export async function storePhoto(file) {
  return putImage(await shrinkPhoto(file));
}

export function PhotoField({ value, onChange }) {
  const { t } = useI18n();
  return (
    <div className="photo-field">
      {value && <StoredImage id={value} className="photo-preview" />}
      <div className="row">
        <FileButton onFiles={async ([f]) => onChange(await storePhoto(f))}>
          📷 {value ? t('changePhoto') : t('addPhoto')}
        </FileButton>
        {value && (
          <button type="button" className="btn btn-ghost" onClick={() => onChange(null)}>
            {t('remove')}
          </button>
        )}
      </div>
    </div>
  );
}

export function ScreenshotsField({ value, onChange }) {
  const { t } = useI18n();
  return (
    <div>
      {value.length > 0 && (
        <div className="shots">
          {value.map((id) => (
            <div key={id} className="shot">
              <StoredImage id={id} />
              <button
                type="button"
                className="shot-remove"
                aria-label={t('remove')}
                onClick={() => onChange(value.filter((x) => x !== id))}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
      <FileButton multiple onFiles={async (files) => onChange([...value, ...(await storeScreenshots(files))])}>
        🖼️ {t('addScreenshots')}
      </FileButton>
    </div>
  );
}
