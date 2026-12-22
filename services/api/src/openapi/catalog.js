import { z } from 'zod';
import {
  posterUploadSchema,
  catalogIdParamsSchema,
  catalogSlugParamsSchema,
  genreListQuerySchema,
  movieListQuerySchema,
  movieSuggestQuerySchema,
  movieSuggestionSchema,
  genreResponseSchema,
  movieResponseSchema,
  catalogPaginationSchema,
  createGenreSchema,
  updateGenreSchema,
  createMovieSchema,
  updateMovieSchema,
} from '@cinema/shared';

export function registerCatalogPaths(registry) {
  const genre = registry.register('CatalogGenre', genreResponseSchema);
  const movie = registry.register('CatalogMovie', movieResponseSchema);
  const pagination = registry.register('CatalogPagination', catalogPaginationSchema);
  const suggestion = registry.register('CatalogMovieSuggestion', movieSuggestionSchema);
  const paths = [
    [
      '/genres',
      'listGenres',
      'Danh sách thể loại có phân trang',
      { query: genreListQuerySchema },
      z.object({ data: z.array(genre), pagination }),
      false,
    ],
    [
      '/genres/{id}',
      'getGenre',
      'Chi tiết thể loại theo ID',
      { params: catalogIdParamsSchema },
      z.object({ data: genre }),
      true,
    ],
    [
      '/movies',
      'listMovies',
      'Tìm và lọc phim có phân trang; mặc định không gồm phim ngừng chiếu',
      { query: movieListQuerySchema },
      z.object({ data: z.array(movie), pagination }),
      false,
    ],
    [
      '/movies/suggest',
      'suggestMovies',
      'Gợi ý tên phim theo từ khóa, tối đa 10 kết quả',
      { query: movieSuggestQuerySchema },
      z.object({ data: z.array(suggestion) }),
      false,
    ],
    [
      '/movies/{id}',
      'getMovie',
      'Chi tiết phim theo ID, gồm các thể loại',
      { params: catalogIdParamsSchema },
      z.object({ data: movie }),
      true,
    ],
    [
      '/movies/by-slug/{slug}',
      'getMovieBySlug',
      'Chi tiết phim theo slug cho trang phim và SSR',
      { params: catalogSlugParamsSchema },
      z.object({ data: movie }),
      true,
    ],
  ];
  for (const [path, operationId, summary, request, schema, hasNotFound] of paths) {
    registry.registerPath({
      method: 'get',
      path: `/api/v1${path}`,
      operationId,
      summary,
      tags: ['Catalog'],
      security: [],
      request,
      responses: {
        200: { description: 'Thành công', content: { 'application/json': { schema } } },
        400: { description: 'Tham số không hợp lệ' },
        ...(hasNotFound ? { 404: { description: 'Không tìm thấy tài nguyên' } } : {}),
        429: { description: 'Vượt giới hạn yêu cầu' },
        500: { description: 'Lỗi hệ thống; không trả chi tiết SQL' },
      },
    });
  }
  for (const method of ['put', 'delete']) {
    const upload = method === 'put';
    registry.registerPath({
      method,
      path: '/api/v1/movies/{id}/poster',
      operationId: upload ? 'putMoviePoster' : 'deleteMoviePoster',
      tags: ['Catalog'],
      security: [{ bearerAuth: [] }],
      summary: upload ? 'Tải lên hoặc thay poster phim' : 'Gỡ poster phim',
      description: 'Chỉ Admin. Tối đa 20 thao tác/phút cho mỗi Admin. Cần cấu hình Cloudinary.',
      request: {
        params: catalogIdParamsSchema,
        ...(upload
          ? {
              body: {
                required: true,
                description:
                  'JSON tối đa 512 KiB. Ảnh tĩnh JPEG, PNG hoặc WebP tối đa 350 KiB, 16 triệu điểm ảnh.',
                content: { 'application/json': { schema: posterUploadSchema } },
              },
            }
          : {}),
      },
      responses: {
        ...(upload
          ? {
              200: {
                description: 'Đã cập nhật poster',
                content: { 'application/json': { schema: z.object({ data: movie }) } },
              },
              413: { description: 'JSON hoặc ảnh vượt giới hạn dung lượng' },
              422: { description: 'Ảnh hoặc dữ liệu đầu vào không hợp lệ' },
              502: { description: 'Tải lên Cloudinary thất bại' },
            }
          : { 204: { description: 'Đã gỡ poster hoặc phim chưa có poster' } }),
        400: { description: 'ID hoặc JSON không hợp lệ' },
        401: { description: 'Chưa xác thực' },
        403: { description: 'Chỉ Admin được quản lý poster' },
        404: { description: 'Không tìm thấy phim' },
        429: { description: 'Vượt giới hạn yêu cầu' },
        500: { description: 'Lỗi hệ thống' },
        503: { description: 'Chưa cấu hình Cloudinary' },
      },
    });
  }
  for (const [resource, label, responseSchema, createSchema, updateSchema] of [
    ['genres', 'thể loại', genre, createGenreSchema, updateGenreSchema],
    ['movies', 'phim', movie, createMovieSchema, updateMovieSchema],
  ]) {
    for (const method of ['post', 'patch', 'delete']) {
      const isCreate = method === 'post';
      const isDelete = method === 'delete';
      const request = {
        ...(!isCreate ? { params: catalogIdParamsSchema } : {}),
        ...(!isDelete
          ? {
              body: {
                required: true,
                content: { 'application/json': { schema: isCreate ? createSchema : updateSchema } },
              },
            }
          : {}),
      };
      registry.registerPath({
        method,
        path: `/api/v1/${resource}${isCreate ? '' : '/{id}'}`,
        operationId: `${method}${resource === 'movies' ? 'Movie' : 'Genre'}`,
        tags: ['Catalog'],
        security: [{ bearerAuth: [] }],
        summary: `${isCreate ? 'Tạo' : isDelete ? 'Xóa' : 'Cập nhật'} ${label} — chỉ Admin`,
        request,
        responses: {
          [isCreate ? 201 : isDelete ? 204 : 200]: {
            description: 'Thành công',
            ...(isCreate
              ? {
                  headers: {
                    Location: {
                      description: 'Đường dẫn tài nguyên vừa tạo',
                      schema: { type: 'string' },
                    },
                  },
                }
              : {}),
            ...(!isDelete
              ? { content: { 'application/json': { schema: z.object({ data: responseSchema }) } } }
              : {}),
          },
          400: { description: 'Tham số hoặc dữ liệu không hợp lệ' },
          401: { description: 'Chưa xác thực hoặc token không hợp lệ' },
          403: { description: 'Chỉ Admin được thay đổi danh mục' },
          ...(!isCreate ? { 404: { description: 'Không tìm thấy tài nguyên' } } : {}),
          409: { description: resource === 'movies' && method === 'patch'
            ? 'Slug trùng, phim còn suất chiếu hoạt động hoặc cần thay ảnh Cloudinary qua API poster'
            : 'Slug trùng hoặc tài nguyên đang được tham chiếu' },
          ...(!isDelete ? { 422: { description: 'Dữ liệu đầu vào sai schema hoặc vi phạm quy tắc nghiệp vụ phim/thể loại' } } : {}),
          429: { description: 'Vượt giới hạn yêu cầu' },
          500: { description: 'Lỗi hệ thống, không trả chi tiết SQL' },
        },
      });
    }
  }
}
