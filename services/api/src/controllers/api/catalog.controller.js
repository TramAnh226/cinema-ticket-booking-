import { AppError } from '../../middlewares/errorHandler.js';
import { discardPoster, replacePoster } from '../../services/poster.service.js';

async function writeCatalog(action) {
  try {
    return await action();
  } catch (error) {
    if (error.code === '23505') throw new AppError(409, 'SLUG_EXISTS', 'Slug đã tồn tại');
    if (error.code === '23503')
      throw new AppError(
        409,
        'RESOURCE_IN_USE',
        'Dữ liệu đang được tham chiếu, không thể thực hiện thao tác',
      );
    if (error.code === 'MANAGED_POSTER')
      throw new AppError(409, 'MANAGED_POSTER', 'Dùng API poster để thay hoặc xóa ảnh');
    if (error.code === 'INVALID_GENRES')
      throw new AppError(422, 'INVALID_GENRES', 'Có thể loại không tồn tại', {
        formErrors: [],
        fieldErrors: { genreIds: ['Có thể loại không tồn tại'] },
      });
    if (error.code === 'INVALID_MOVIE_STATE')
      throw new AppError(422, 'INVALID_MOVIE_STATE', 'Phim đang chiếu cần phân loại tuổi', {
        formErrors: [],
        fieldErrors: { ageRating: ['Phim đang chiếu cần phân loại tuổi'] },
      });
    if (error.code === 'INVALID_POSTER_URL')
      throw new AppError(422, 'INVALID_POSTER_URL', 'Poster phải thuộc host ảnh được cho phép');
    if (error.code === 'MOVIE_HAS_ACTIVE_SHOWTIMES')
      throw new AppError(409, 'MOVIE_HAS_ACTIVE_SHOWTIMES', error.message);
    if (['23514', '22001', '22003', '22007', '22008', '22021'].includes(error.code)) {
      throw new AppError(422, 'INVALID_CATALOG_DATA', 'Dữ liệu danh mục không hợp lệ');
    }
    throw error;
  }
}

function listResponse(result, { page, pageSize }) {
  return {
    data: result.data,
    pagination: {
      page,
      pageSize,
      total: result.total,
      totalPages: Math.ceil(result.total / pageSize),
    },
  };
}

export function createCatalogController(model, storage) {
  return {
    async createGenre(req, res) {
      const genre = await writeCatalog(() => model.createGenre(req.validatedBody));
      res.location(`/api/v1/genres/${genre.id}`).status(201).json({ data: genre });
    },
    async updateGenre(req, res) {
      const genre = await writeCatalog(() =>
        model.updateGenre(req.validatedParams.id, req.validatedBody),
      );
      if (!genre) throw new AppError(404, 'GENRE_NOT_FOUND', 'Không tìm thấy thể loại');
      res.json({ data: genre });
    },
    async deleteGenre(req, res) {
      const deleted = await writeCatalog(() => model.deleteGenre(req.validatedParams.id));
      if (!deleted) throw new AppError(404, 'GENRE_NOT_FOUND', 'Không tìm thấy thể loại');
      res.status(204).end();
    },
    async createMovie(req, res) {
      const movie = await writeCatalog(() => model.createMovie(req.validatedBody));
      res.location(`/api/v1/movies/${movie.id}`).status(201).json({ data: movie });
    },
    async updateMovie(req, res) {
      const movie = await writeCatalog(() =>
        model.updateMovie(req.validatedParams.id, req.validatedBody),
      );
      if (!movie) throw new AppError(404, 'MOVIE_NOT_FOUND', 'Không tìm thấy phim');
      res.json({ data: movie });
    },
    async putPoster(req, res) {
      const movie = await replacePoster(
        model,
        storage,
        req.validatedParams.id,
        req.validatedBody,
        req.log,
      );
      if (!movie) throw new AppError(404, 'MOVIE_NOT_FOUND', 'Không tìm thấy phim');
      res.json({ data: movie });
    },
    async deletePoster(req, res) {
      if (!storage) throw new AppError(503, 'POSTER_NOT_CONFIGURED', 'Chưa cấu hình Cloudinary');
      const result = await model.setPoster(req.validatedParams.id, null);
      if (!result) throw new AppError(404, 'MOVIE_NOT_FOUND', 'Không tìm thấy phim');
      await discardPoster(storage, result.previousId, req.log);
      res.status(204).end();
    },
    async deleteMovie(req, res) {
      const deleted = await writeCatalog(() => model.deleteMovie(req.validatedParams.id));
      if (!deleted) throw new AppError(404, 'MOVIE_NOT_FOUND', 'Không tìm thấy phim');
      await discardPoster(storage, deleted.poster_public_id, req.log);
      res.status(204).end();
    },
    async listGenres(req, res) {
      res.json(listResponse(await model.listGenres(req.validatedQuery), req.validatedQuery));
    },
    async getGenre(req, res) {
      const genre = await model.findGenreById(req.validatedParams.id);
      if (!genre) throw new AppError(404, 'GENRE_NOT_FOUND', 'Không tìm thấy thể loại');
      res.json({ data: genre });
    },
    async listMovies(req, res) {
      res.json(listResponse(await model.listMovies(req.validatedQuery), req.validatedQuery));
    },
    async suggestMovies(req, res) {
      res.json({ data: await model.suggestMovies(req.validatedQuery) });
    },
    async getMovie(req, res) {
      const movie = await model.findMovieById(req.validatedParams.id);
      if (!movie) throw new AppError(404, 'MOVIE_NOT_FOUND', 'Không tìm thấy phim');
      res.json({ data: movie });
    },
    async getMovieBySlug(req, res) {
      const movie = await model.findMovieBySlug(req.validatedParams.slug);
      if (!movie) throw new AppError(404, 'MOVIE_NOT_FOUND', 'Không tìm thấy phim');
      res.json({ data: movie });
    },
  };
}
