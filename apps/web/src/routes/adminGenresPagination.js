import { genreListQuerySchema } from '@cinema/shared';

export function readGenrePagination(params, defaults) {
  const { page, pageSize } = genreListQuerySchema.shape;
  return {
    page: page.catch(defaults.page).parse(params.get('page')),
    pageSize: pageSize.catch(defaults.pageSize).parse(params.get('pageSize')),
  };
}
