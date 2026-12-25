import { useRevalidator, useRouteError } from 'react-router';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { genreError } from '@/lib/adminCatalogApi';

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
  const { revalidate, state } = useRevalidator();
  return (
    <div className="space-y-3 p-6 text-center">
      <p role="alert">{genreError(error)}</p>
      <Button variant="outline" disabled={state === 'loading'} onClick={() => revalidate()}>
        {state === 'loading' ? 'Đang tải…' : 'Thử lại'}
      </Button>
    </div>
  );
}
