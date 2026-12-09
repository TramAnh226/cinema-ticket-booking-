import { useState } from 'react';
import { Film } from 'lucide-react';
import { cn } from '@/lib/utils';

export function MoviePoster({ posterUrl, title, priority = false, className }) {
  const [failedUrl, setFailedUrl] = useState(null);
  const validUrl =
    typeof posterUrl === 'string' &&
    /^\/images\/movies\/[a-z0-9-]+\.(?:svg|webp|jpg|jpeg|png)$/.test(posterUrl);
  const frameClass = cn('aspect-[2/3] w-full rounded-lg bg-muted', className);

  if (!validUrl || failedUrl === posterUrl) {
    return (
      <div
        role="img"
        aria-label={`Chưa có ảnh áp phích cho ${title}`}
        className={cn(
          frameClass,
          'flex flex-col items-center justify-center gap-3 p-4 text-center text-muted-foreground',
        )}
      >
        <Film className="size-10" aria-hidden="true" />
        <span className="text-sm">Chưa có ảnh áp phích</span>
      </div>
    );
  }
  return (
    <img
      src={posterUrl}
      alt={`Áp phích phim ${title}`}
      width={400}
      height={600}
      loading={priority ? 'eager' : 'lazy'}
      decoding={priority ? 'auto' : 'async'}
      fetchPriority={priority ? 'high' : 'auto'}
      onError={() => setFailedUrl(posterUrl)}
      className={cn(frameClass, 'object-cover')}
    />
  );
}
