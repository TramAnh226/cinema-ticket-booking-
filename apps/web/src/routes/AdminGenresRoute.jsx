import { useRevalidator, useRouteError } from 'react-router';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { genreError } from '@/lib/genreError';

export function GenresFallback() {
  return (
    <div role="status" className="space-y-4 p-5">
      <span className="sr-only">Đang tải thể loại…</span>
      {[1, 2, 3].map((n) => (
        <Skeleton key={n} className="h-9 w-full" />
      ))}
    </div>
  );
}

export function GenresErrorBoundary() {
  const error = useRouteError();
  const chunkFailed = error.code === 'GENRES_CHUNK_ERROR';
  const { revalidate, state } = useRevalidator();
  return (
    <div className="space-y-3 p-6 text-center">
      <p role="alert">{chunkFailed ? error.message : genreError(error)}</p>
      <Button
        variant="outline"
        disabled={state === 'loading'}
        onClick={() => (chunkFailed ? window.location.reload() : revalidate())}
      >
        {chunkFailed ? 'Tải lại trang' : state === 'loading' ? 'Đang tải…' : 'Thử lại'}
      </Button>
    </div>
  );
}
