import { genreListQuerySchema } from '@cinema/shared';
import { genrePageOptions } from '../lib/adminCatalogApi';
import { GenresErrorBoundary, GenresFallback } from './AdminGenresRoute';

function createGenresLoader(queryClient) {
  return async ({ request }) => {
    const params = new URL(request.url).searchParams;
    const page = genreListQuerySchema.shape.page.catch(1).parse(params.get('page'));
    const pageSize = genreListQuerySchema.shape.pageSize.catch(10).parse(params.get('pageSize'));

    const genres = await queryClient.ensureQueryData(genrePageOptions(page, pageSize));
    return { page, pageSize, genres };
  };
}

export function createAdminGenresRoute(queryClient) {
  return {
    path: 'genres',
    loader: createGenresLoader(queryClient),
    HydrateFallback: GenresFallback,
    ErrorBoundary: GenresErrorBoundary,
    lazy: {
      Component: async () => (await import('../pages/admin/AdminGenresPage')).default,
    },
  };
}
