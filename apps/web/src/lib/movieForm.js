import { createMovieSchema, updateMovieSchema } from '@cinema/shared';
import { z } from 'zod';

const optionalFields = [
  'originalTitle',
  'description',
  'director',
  'castMembers',
  'country',
  'language',
  'ageRating',
  'releaseDate',
  'trailerUrl',
];

export function movieSlug(title) {
  return title
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replaceAll('đ', 'd')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export function movieDefaults(movie) {
  return {
    title: movie?.title ?? '',
    slug: movie?.slug ?? '',
    durationMinutes: movie?.durationMinutes ?? '',
    status: movie?.status ?? 'coming_soon',
    genreIds: movie?.genres.map((genre) => genre.id) ?? [],
    ...Object.fromEntries(optionalFields.map((key) => [key, movie?.[key] ?? ''])),
  };
}

function normalize(input) {
  const values = { ...input, durationMinutes: Number(input.durationMinutes) };
  for (const key of optionalFields) values[key] = input[key]?.trim() || null;
  return values;
}

// Validate the entire form first, including the status and age rating together.
export const movieFormSchema = z.preprocess(normalize, createMovieSchema);

export function movieChanges(initial, values) {
  const before = normalize(initial);
  const changes = {};
  for (const [key, value] of Object.entries(values)) {
    if (key === 'genreIds') {
      const ids = new Set(before.genreIds);
      if (value.length === ids.size && value.every((id) => ids.has(id))) continue;
    } else if (value === before[key]) continue;
    changes[key] = value;
  }
  return Object.keys(changes).length ? updateMovieSchema.parse(changes) : null;
}
