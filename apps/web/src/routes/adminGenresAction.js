import { catalogIdParamsSchema } from '@cinema/shared';
import { data } from 'react-router';
import { mutateCatalog } from '../lib/adminCatalogApi';

export function createGenresAction(queryClient) {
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
