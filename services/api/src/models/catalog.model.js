import { db } from '../db/knex.js';
import { escapeMovieSearch, movieSearchExpression } from '../db/movie-search.js';
import { isLocalPosterUrl } from '@cinema/shared';

const movieColumns = {
  title: 'title',
  originalTitle: 'original_title',
  slug: 'slug',
  description: 'description',
  durationMinutes: 'duration_minutes',
  director: 'director',
  castMembers: 'cast_members',
  country: 'country',
  language: 'language',
  ageRating: 'age_rating',
  releaseDate: 'release_date',
  posterUrl: 'poster_url',
  trailerUrl: 'trailer_url',
  status: 'status',
};
function movieWriteRow(input) {
  return Object.fromEntries(
    Object.entries(movieColumns)
      .filter(([field]) => Object.hasOwn(input, field))
      .map(([field, column]) => [column, input[field]]),
  );
}

function validatePosterUrl(input) {
  if (
    Object.hasOwn(input, 'posterUrl') &&
    input.posterUrl !== null &&
    !isLocalPosterUrl(input.posterUrl)
  ) {
    throw Object.assign(new Error('Đường dẫn poster không thuộc allowlist'), {
      code: 'INVALID_POSTER_URL',
    });
  }
}

async function requireGenres(trx, ids) {
  const rows = await trx('genres').select('id').whereIn('id', ids).orderBy('id').forKeyShare();
  if (rows.length !== ids.length) {
    throw Object.assign(new Error('Thể loại không tồn tại'), { code: 'INVALID_GENRES' });
  }
}

function toMovieDto(movie, genres) {
  return {
    id: movie.id,
    title: movie.title,
    originalTitle: movie.original_title,
    slug: movie.slug,
    description: movie.description,
    durationMinutes: movie.duration_minutes,
    director: movie.director,
    castMembers: movie.cast_members,
    country: movie.country,
    language: movie.language,
    ageRating: movie.age_rating,
    releaseDate: movie.release_date,
    posterUrl: movie.poster_url,
    trailerUrl: movie.trailer_url,
    status: movie.status,
    genres,
  };
}

function applyMovieFilters(query, { q, status, genreId, ageRating }, connection) {
  if (!status) query.whereNot('status', 'ended');
  else if (status !== 'all') query.where('status', status);
  if (ageRating) query.where('age_rating', ageRating);
  if (genreId) {
    query.whereExists(connection('movie_genres').select('movie_id')
      .whereColumn('movie_genres.movie_id', 'movies.id').where('genre_id', genreId));
  }
  if (q) {
    const pattern = `%${escapeMovieSearch(q)}%`;
    query.where((nested) => {
      nested.whereRaw(`${movieSearchExpression('title')} LIKE ? ESCAPE '!'`, [pattern])
        .orWhereRaw(`${movieSearchExpression('original_title')} LIKE ? ESCAPE '!'`, [pattern]);
    });
  }
}

function applyMovieSort(query, sort) {
  switch (sort) {
    case 'title_asc': return query.orderBy('title', 'asc').orderBy('id');
    case 'title_desc': return query.orderBy('title', 'desc').orderBy('id');
    case 'release_asc': return query.orderByRaw('movies.release_date ASC NULLS LAST, movies.id ASC');
    default: return query.orderByRaw('movies.release_date DESC NULLS LAST, movies.id ASC');
  }
}

export function createCatalogModel(connection = db) {
  const selectMovies = () =>
    connection('movies').select(
      'id',
      'title',
      'original_title',
      'slug',
      'description',
      'duration_minutes',
      'director',
      'cast_members',
      'country',
      'language',
      'age_rating',
      'poster_url',
      'trailer_url',
      'status',
      connection.raw("to_char(release_date, 'YYYY-MM-DD') as release_date"),
    );

  async function attachGenres(movies) {
    if (!movies.length) return [];
    const links = await connection('movie_genres as mg')
      .join('genres as g', 'g.id', 'mg.genre_id')
      .select('mg.movie_id', 'g.id', 'g.name', 'g.slug')
      .whereIn(
        'mg.movie_id',
        movies.map((movie) => movie.id),
      )
      .orderBy('g.name')
      .orderBy('g.id');
    const grouped = new Map();
    for (const { movie_id, ...genre } of links) {
      if (!grouped.has(movie_id)) grouped.set(movie_id, []);
      grouped.get(movie_id).push(genre);
    }
    return movies.map((movie) => toMovieDto(movie, grouped.get(movie.id) ?? []));
  }

  return {
    async createGenre(input) {
      return (await connection('genres').insert(input).returning(['id', 'name', 'slug']))[0];
    },
    async updateGenre(id, input) {
      return (
        await connection('genres')
          .where({ id })
          .update({ ...input, updated_at: connection.fn.now() })
          .returning(['id', 'name', 'slug'])
      )[0];
    },
    deleteGenre(id) {
      return connection('genres').where({ id }).delete();
    },
    async createMovie(input) {
      validatePosterUrl(input);
      return connection.transaction(async (trx) => {
        await requireGenres(trx, input.genreIds);
        const [movie] = await trx('movies').insert(movieWriteRow(input)).returning('id');
        await trx('movie_genres').insert(
          input.genreIds.map((genreId) => ({ movie_id: movie.id, genre_id: genreId })),
        );
        return createCatalogModel(trx).findMovieById(movie.id);
      });
    },
    async updateMovie(id, input) {
      validatePosterUrl(input);
      return connection.transaction(async (trx) => {
        const existing = await trx('movies').where({ id }).forUpdate().first();
        if (!existing) return undefined;
        if (existing.poster_public_id && Object.hasOwn(input, 'posterUrl')) {
          throw Object.assign(new Error('Dùng API poster để đổi ảnh'), { code: 'MANAGED_POSTER' });
        }
        const changes = movieWriteRow(input);
        const merged = { ...existing, ...changes };
        if (merged.status === 'now_showing' && merged.age_rating === null) {
          throw Object.assign(new Error('Phim đang chiếu cần phân loại tuổi'), {
            code: 'INVALID_MOVIE_STATE',
          });
        }
        if (existing.status !== 'ended' && merged.status === 'ended') {
          const activeShowtime = await trx('showtimes')
            .select('id')
            .where({ movie_id: id })
            .andWhere((query) =>
              query
                .where((scheduled) =>
                  scheduled
                    .whereIn('status', ['scheduled', 'on_sale'])
                    .where('starts_at', '>', trx.fn.now()),
                )
                .orWhere((started) =>
                  started.where('status', 'started'),
                ),
            )
            .first();
          if (activeShowtime) {
            throw Object.assign(
              new Error('Không thể kết thúc phim khi còn suất chiếu đang hoạt động'),
              { code: 'MOVIE_HAS_ACTIVE_SHOWTIMES' },
            );
          }
        }
        if (input.genreIds) await requireGenres(trx, input.genreIds);
        await trx('movies')
          .where({ id })
          .update({ ...changes, updated_at: trx.fn.now() });
        if (input.genreIds) {
          await trx('movie_genres').where({ movie_id: id }).delete();
          await trx('movie_genres').insert(
            input.genreIds.map((genreId) => ({ movie_id: id, genre_id: genreId })),
          );
        }
        return createCatalogModel(trx).findMovieById(id);
      });
    },
    async setPoster(id, poster) {
      return connection.transaction(async (trx) => {
        const current = await trx('movies').where({ id }).forUpdate().first('poster_public_id');
        if (!current) return undefined;
        await trx('movies')
          .where({ id })
          .update({
            poster_url: poster?.url ?? null,
            poster_public_id: poster?.publicId ?? null,
            updated_at: trx.fn.now(),
          });
        return {
          previousId: current.poster_public_id,
          movie: poster ? await createCatalogModel(trx).findMovieById(id) : null,
        };
      });
    },
    async deleteMovie(id) {
      const [deleted] = await connection('movies')
        .where({ id })
        .delete()
        .returning('poster_public_id');
      return deleted;
    },
    async listGenres({ page, pageSize }) {
      const [rows, totalRow] = await Promise.all([
        connection('genres')
          .select('id', 'name', 'slug')
          .orderBy('name')
          .orderBy('id')
          .limit(pageSize)
          .offset((page - 1) * pageSize),
        connection('genres').count('* as total').first(),
      ]);
      return { data: rows, total: Number(totalRow.total) };
    },
    findGenreById(id) {
      return connection('genres').select('id', 'name', 'slug').where({ id }).first();
    },
    async listMovies({ page, pageSize, sort, ...filters }) {
      const filter = (query) => applyMovieFilters(query, filters, connection);
      const [rows, totalRow] = await Promise.all([
        selectMovies()
          .modify(filter)
          .modify((query) => applyMovieSort(query, sort))
          .limit(pageSize)
          .offset((page - 1) * pageSize),
        connection('movies').modify(filter).count('* as total').first(),
      ]);
      return { data: await attachGenres(rows), total: Number(totalRow.total) };
    },
    async suggestMovies({ limit, ...filters }) {
      const rows = await connection('movies')
        .select('id', 'title', 'original_title', 'slug', 'poster_url', 'status',
          connection.raw("to_char(release_date, 'YYYY-MM-DD') as release_date"))
        .modify((query) => applyMovieFilters(query, filters, connection))
        .orderByRaw(`CASE WHEN ${movieSearchExpression('title')} LIKE ? ESCAPE '!' THEN 0 ELSE 1 END`, [
          `${escapeMovieSearch(filters.q)}%`,
        ])
        .orderBy('title')
        .orderBy('id')
        .limit(limit);
      return rows.map((movie) => ({
        id: movie.id,
        title: movie.title,
        originalTitle: movie.original_title,
        slug: movie.slug,
        posterUrl: movie.poster_url,
        releaseDate: movie.release_date,
        status: movie.status,
      }));
    },
    async findMovieById(id) {
      return (await attachGenres(await selectMovies().where({ id })))[0];
    },
    async findMovieBySlug(slug) {
      return (await attachGenres(await selectMovies().where({ slug })))[0];
    },
  };
}
