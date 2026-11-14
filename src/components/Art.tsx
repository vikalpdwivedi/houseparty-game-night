import { useEffect, useState } from 'react';

/** Decorative image that disappears (or shows `fallback`) if the file is missing, so gameplay never depends on art. */
export function Art({ src, alt = '', className, fallback = null, eager = false }: { src: string; alt?: string; className?: string; fallback?: React.ReactNode; eager?: boolean }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (failed) return <>{fallback}</>;
  return <img className={className} src={src} alt={alt} aria-hidden={alt ? undefined : true} loading={eager ? 'eager' : 'lazy'} decoding="async" draggable={false} onError={() => setFailed(true)} />;
}
