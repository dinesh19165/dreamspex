import { useEffect, useState, type ReactNode } from 'react';
import { X, ZoomIn } from 'lucide-react';
import { resolveCmsMediaUrl } from '../../config/api';

type LensImageThumbnailProps = {
  imageUrl: string | null | undefined;
  alt: string;
  className: string;
  fallback: ReactNode;
};

export default function LensImageThumbnail({ imageUrl, alt, className, fallback }: LensImageThumbnailProps) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const src = imageUrl ? resolveCmsMediaUrl(imageUrl) ?? imageUrl : '';

  useEffect(() => {
    setImageFailed(false);
  }, [src]);

  useEffect(() => {
    if (!previewOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPreviewOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [previewOpen]);

  if (!src || imageFailed) {
    return <div className={`grid place-items-center overflow-hidden ${className}`} role="img" aria-label={`${alt} image placeholder`}>
      {fallback}
    </div>;
  }

  return <>
    <button type="button" className={`group relative block overflow-hidden ${className}`}
      aria-label={`Preview ${alt} image`} onClick={() => setPreviewOpen(true)}>
      <img src={src} alt={alt} className="h-full w-full object-cover" loading="lazy"
        onError={() => setImageFailed(true)} />
      <span className="absolute inset-0 grid place-items-center bg-black/0 text-white opacity-0 transition group-hover:bg-black/30 group-hover:opacity-100 group-focus-visible:bg-black/30 group-focus-visible:opacity-100">
        <ZoomIn className="h-5 w-5" />
      </span>
    </button>
    {previewOpen ? <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 p-4"
      role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPreviewOpen(false); }}>
      <section role="dialog" aria-modal="true" aria-label={`${alt} image preview`}
        className="relative max-h-[92vh] max-w-[92vw] rounded-2xl bg-[var(--bg-card)] p-3 shadow-2xl">
        <button type="button" aria-label="Close image preview" onClick={() => setPreviewOpen(false)}
          className="absolute -right-3 -top-3 z-10 rounded-full bg-[var(--bg-card)] p-2 text-[var(--text-primary)] shadow-lg">
          <X className="h-5 w-5" />
        </button>
        <img src={src} alt={alt} className="max-h-[calc(92vh-1.5rem)] max-w-[88vw] rounded-xl object-contain" />
      </section>
    </div> : null}
  </>;
}
