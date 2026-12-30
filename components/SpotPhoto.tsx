import React, { useState } from 'react';
import { resolveImageUrl } from '../src/utils/imageUrl';

interface SpotPhotoProps {
  src?: string | null;
  alt: string;
  className: string;
}

/**
 * スポットの写真。写真がないときや読み込めないときは、同じ大きさの絵記号に替える。
 * 写真は1枚ごとに Google の無料枠を使うので、画面に近づくまで読み込まない。
 */
export const SpotPhoto: React.FC<SpotPhotoProps> = ({ src, alt, className }) => {
  const url = resolveImageUrl(src);
  const [failedUrl, setFailedUrl] = useState('');

  if (!url || failedUrl === url) {
    return (
      <div className={`${className} flex items-center justify-center bg-stone-200 text-stone-400`}>
        <span aria-hidden="true" className="material-symbols-outlined">image</span>
      </div>
    );
  }
  return <img src={url} alt={alt} loading="lazy" className={className} onError={() => setFailedUrl(url)} />;
};
