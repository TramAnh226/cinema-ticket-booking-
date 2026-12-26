import { genrePageOptions } from '../lib/genrePageOptions';
import { GenresErrorBoundary, GenresFallback } from './AdminGenresRoute';

function chunkLoadFailed(cause) {
  // Retrying the loader alone cannot recover a failed module import.
  throw Object.assign(new Error('Không tải được trang thể loại.', { cause }), {
    code: 'GENRES_CHUNK_ERROR',
  });
}

function createGenresLoader(queryClient) {
  const defaults = { page: 1, pageSize: 10 };

  return async ({ request }) => {
    const params = new URL(request.url).searchParams;
    let pagination = defaults;

    // The menu URL has no pagination input, so its GET can start immediately.
    if (params.has('page') || params.has('pageSize')) {
      const { readGenrePagination } = await import('./adminGenresPagination').catch(
        chunkLoadFailed,
      );
      pagination = readGenrePagination(params, defaults);
    }

    const { page, pageSize } = pagination;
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
      action: async () => {
        const { createGenresAction } = await import('./adminGenresAction').catch(chunkLoadFailed);
        return createGenresAction(queryClient);
      },
      Component: async () =>
        (await import('../pages/admin/AdminGenresPage').catch(chunkLoadFailed)).default,
    },
  };
}
