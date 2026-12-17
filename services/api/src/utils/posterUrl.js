import { isSupportedPosterUrl } from '@cinema/shared';
import { env } from '../config/env.js';

export function getCloudinaryCloudName(cloudinaryUrl = env.CLOUDINARY_URL) {
  if (!cloudinaryUrl) return null;
  try {
    const parsed = new URL(cloudinaryUrl);
    return parsed.protocol === 'cloudinary:' ? parsed.hostname || null : null;
  } catch {
    return null;
  }
}

export function isAllowedPosterUrl(posterUrl, cloudinaryCloudName = getCloudinaryCloudName()) {
  if (typeof posterUrl !== 'string') return posterUrl === null;
  if (posterUrl.startsWith('/images/movies/')) return isSupportedPosterUrl(posterUrl);
  if (!cloudinaryCloudName || !isSupportedPosterUrl(posterUrl)) return false;
  try {
    const parsed = new URL(posterUrl);
    return parsed.pathname.split('/').filter(Boolean)[0] === cloudinaryCloudName;
  } catch {
    return false;
  }
}
