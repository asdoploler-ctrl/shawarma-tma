import { useState } from 'react';

export function ImageWithPlaceholder({ src, alt }: { src: string | null; alt: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="dish-image">
      {src && !failed
        ? <img src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} />
        : <div className="dish-image-placeholder" aria-label="Фото отсутствует">🌯</div>}
    </div>
  );
}
