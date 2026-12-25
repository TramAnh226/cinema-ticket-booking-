import { catalogIdParamsSchema, genreListQuerySchema } from '@cinema/shared';
import { data } from 'react-router';
import { genrePageOptions, mutateCatalog } from '../lib/adminCatalogApi';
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

function createGenresAction(queryClient) {
  return async ({ request }) => {
    const { method } = request;
    const { id, values } = await request.json();
    if (
      !['POST', 'PATCH', 'DELETE'].includes(method) ||
      (method !== 'POST' && !catalogIdParamsSchema.safeParse({ id }).success)
    ) {
      return data({ ok: false, error: { status: 400 } }, { status: 400 });
    }
    try {
      await mutateCatalog(queryClient, 'genres', {
        method,
        id: method === 'POST' ? undefined : id,
        values: method === 'DELETE' ? undefined : values,
      });
      return { ok: true };
    } catch (error) {
      return data({ ok: false, error }, { status: error.status || 500 });
    }
  };
}

export function createAdminGenresRoute(queryClient) {
  return {
    path: 'genres',
    loader: createGenresLoader(queryClient),
    action: createGenresAction(queryClient),
    HydrateFallback: GenresFallback,
    ErrorBoundary: GenresErrorBoundary,
    lazy: {
      Component: async () => (await import('../pages/admin/AdminGenresPage')).default,
    },
  };
}
