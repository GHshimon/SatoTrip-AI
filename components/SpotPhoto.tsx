import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { DETAIL_PHOTO_COUNT, getSpotPhotos, isGooglePhoto, SpotPhotoData } from '../src/api/spotPhotos';

/*
 * スポットの写真。Google の写真には次の決まりがある（Places API policies / Maps Platform 規約）。
 * - 撮影者の名前と「Google Maps」の表記を、写真と同じ枠に出す
 * - 小さい写真は撮影者を省けるが、撮影者つきの大きい写真を開けるようにする
 * - Google 以外の地図と一緒に、または近くに出さない → hideGooglePhoto
 */

/** 「Google Maps」の表記。文字、大文字小文字、色は決まっていて変えられない */
export const GoogleMapsMark: React.FC = () => (
  <span translate="no" className="whitespace-nowrap text-xs font-normal tracking-normal" style={{ fontFamily: 'Roboto, sans-serif', color: '#5E5E5E' }}>Google Maps</span>
);

const Authors: React.FC<{ photo: SpotPhotoData; withAvatar?: boolean }> = ({ photo, withAvatar }) => (
  <>
    {photo.authors.map(author => (
      <span key={author.name} className="inline-flex items-center gap-1 min-w-0">
        {withAvatar && author.avatar && <img src={author.avatar} alt="" referrerPolicy="no-referrer" className="w-6 h-6 rounded-full" />}
        {author.url
          ? <a href={author.url} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()} className="underline break-words">{author.name}</a>
          : <span className="break-words">{author.name}</span>}
      </span>
    ))}
  </>
);

const Placeholder: React.FC<{ className: string }> = ({ className }) => (
  <div className={`${className} flex items-center justify-center bg-stone-200 text-stone-400`}>
    <span aria-hidden="true" className="material-symbols-outlined">image</span>
  </div>
);

/** 画面に近づいたら写真を1枚読み込む。読み込めないときは photo が null のまま */
function useFirstPhoto(src: string | null | undefined, hideGooglePhoto?: boolean) {
  const google = isGooglePhoto(src);
  const wanted = google && !hideGooglePhoto ? src : null;
  const frameRef = useRef<HTMLDivElement>(null);
  const [result, setResult] = useState<{ src: string; photo: SpotPhotoData | null } | null>(null);
  const [failedUrl, setFailedUrl] = useState('');

  useEffect(() => {
    const frame = frameRef.current;
    // 一覧と地図を行き来しただけで、同じ写真を取り直さない（1枚ごとに無料枠を使う）
    if (!wanted || !frame || (result?.src === wanted && result.photo)) return;
    let cancelled = false;
    const load = () => {
      getSpotPhotos(wanted, 1)
        .then(photos => { if (!cancelled) setResult({ src: wanted, photo: photos[0] ?? null }); })
        .catch(() => { if (!cancelled) setResult({ src: wanted, photo: null }); });
    };
    if (!('IntersectionObserver' in window)) {
      load();
      return () => { cancelled = true; };
    }
    const observer = new IntersectionObserver(entries => {
      if (cancelled || !entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      load();
    }, { rootMargin: '200px' });
    observer.observe(frame);
    return () => { cancelled = true; observer.disconnect(); };
  }, [wanted]);

  const photo: SpotPhotoData | null = google
    ? (wanted && result?.src === wanted ? result.photo : null)
    : (src ? { url: src, authors: [] } : null);
  return {
    frameRef,
    isGoogle: google,
    photo: photo && photo.url !== failedUrl ? photo : null,
    onError: () => setFailedUrl(photo?.url ?? ''),
  };
}

interface SpotPhotoProps {
  src?: string | null;
  alt: string;
  /** 写真の枠。大きさと縦横比を決める */
  frameClassName: string;
  className?: string;
  /** スポットの名前。渡すと、写真を最大5枚見られるボタンが付く */
  galleryName?: string;
  /** Google 以外の地図がある画面では true。useHidePhotosNearMap を参照 */
  hideGooglePhoto?: boolean;
  /** 写真の上に重ねるボタンなど */
  children?: React.ReactNode;
  /** 写真がないときに出すもの（種類の図など） */
  fallback?: React.ReactNode;
}

/** カードの写真。枠のすぐ下に撮影者と Google Maps の表記を出す */
export const SpotPhoto: React.FC<SpotPhotoProps> = ({ src, alt, frameClassName, className = '', galleryName, hideGooglePhoto, children, fallback }) => {
  const { frameRef, photo, isGoogle, onError } = useFirstPhoto(src, hideGooglePhoto);
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <div ref={frameRef} className={frameClassName}>
        {photo
          ? <img src={photo.url} alt={alt} loading="lazy" referrerPolicy="no-referrer" className={`w-full h-full object-cover ${className}`} onError={onError} />
          : fallback ?? <Placeholder className="w-full h-full" />}
        {children}
      </div>
      {photo && isGoogle && (
        <div className="flex flex-wrap items-center gap-x-2 px-4 py-1 bg-white text-xs text-stone-600">
          {photo.authors.length > 0 && <span className="min-w-0">撮影: <Authors photo={photo} /></span>}
          <GoogleMapsMark />
          {galleryName && (
            <button type="button" aria-haspopup="dialog" aria-label={`${galleryName}の写真をもっと見る`}
              className="ml-auto min-h-[2.75rem] px-2 font-bold text-stone-800 underline"
              onClick={e => { e.stopPropagation(); setIsOpen(true); }}>写真をもっと見る</button>
          )}
        </div>
      )}
      {isOpen && src && galleryName && <SpotPhotosDialog src={src} name={galleryName} onClose={() => setIsOpen(false)} />}
    </>
  );
};

interface SpotThumbProps {
  src?: string | null;
  name: string;
  className: string;
  /** Google 以外の地図がある画面では true。useHidePhotosNearMap を参照 */
  hideGooglePhoto?: boolean;
  /** 写真がないときに出すもの（種類の図など） */
  fallback?: React.ReactNode;
}

/** 行の先頭などの小さい写真。Google の写真は、押すと撮影者つきの大きい写真が開く */
export const SpotThumb: React.FC<SpotThumbProps> = ({ src, name, className, hideGooglePhoto, fallback }) => {
  const { frameRef, photo, isGoogle, onError } = useFirstPhoto(src, hideGooglePhoto);
  const [isOpen, setIsOpen] = useState(false);
  const image = photo && <img src={photo.url} alt="" loading="lazy" referrerPolicy="no-referrer" className="w-full h-full object-cover" onError={onError} />;
  return (
    <>
      <div ref={frameRef} className={`${className} overflow-hidden flex-shrink-0`}>
        {!image ? fallback ?? <Placeholder className="w-full h-full" />
          : !isGoogle ? image
          : <button type="button" aria-haspopup="dialog" aria-label={`${name}の写真を見る`} className="block w-full h-full"
              onClick={e => { e.stopPropagation(); setIsOpen(true); }}>{image}</button>}
      </div>
      {isOpen && src && <SpotPhotosDialog src={src} name={name} onClose={() => setIsOpen(false)} />}
    </>
  );
};

/** 開いたときにだけ、写真を最大5枚読み込む */
const SpotPhotosDialog: React.FC<{ src: string; name: string; onClose: () => void }> = ({ src, name, onClose }) => {
  const [photos, setPhotos] = useState<SpotPhotoData[] | null>(null);
  const [error, setError] = useState('');
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    let cancelled = false;
    getSpotPhotos(src, DETAIL_PHOTO_COUNT)
      .then(loaded => { if (!cancelled) setPhotos(loaded); })
      .catch(e => { if (!cancelled) setError(e?.detail || '写真を読み込めませんでした'); });
    return () => { cancelled = true; };
  }, [src]);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') onCloseRef.current(); };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      opener?.focus?.();
    };
  }, []);

  // 画面の外側に描いても React のクリックは親のカードへ届くため、ここで止める
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4"
      onClick={e => { e.stopPropagation(); if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={`${name}の写真`} className="w-full max-w-2xl max-h-full overflow-y-auto rounded-xl bg-white text-stone-900">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-4 bg-white px-4 py-2">
          <h2 className="font-bold">{name}の写真</h2>
          <button ref={closeRef} type="button" onClick={onClose} className="min-h-[2.75rem] px-3 font-bold underline">閉じる</button>
        </div>
        <div className="space-y-6 px-4 pb-4">
          {error ? <p role="alert">{error}</p> : !photos ? <p role="status">写真を読み込み中...</p> : photos.map((photo, i) => (
            <figure key={photo.url}>
              <img src={photo.url} alt={`${name}の写真 ${i + 1}枚目`} referrerPolicy="no-referrer" className="w-full rounded-lg bg-stone-200" />
              <figcaption className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-stone-600">
                {photo.authors.length > 0 && <span className="inline-flex flex-wrap items-center gap-1">撮影: <Authors photo={photo} withAvatar /></span>}
                <GoogleMapsMark />
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
};
