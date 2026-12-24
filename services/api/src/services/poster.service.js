import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { POSTER_MAX_BYTES, POSTER_CLOUD_NAME, posterUrlSchema } from '@cinema/shared';
import { env } from '../config/env.js';
import { AppError } from '../middlewares/errorHandler.js';

function invalidImage() {
  const message = 'Ảnh phải là JPEG, PNG hoặc WebP hợp lệ, tối đa 16 triệu điểm ảnh.';
  return new AppError(422, 'INVALID_POSTER', message, { fieldErrors: { image: [message] } });
}

async function decodePoster({ image, mimeType }) {
  const bytes = Buffer.from(image, 'base64');
  if (bytes.length > POSTER_MAX_BYTES) {
    throw new AppError(413, 'PAYLOAD_TOO_LARGE', 'Ảnh vượt quá 350 KiB');
  }
  // Reject other formats (including SVG) before invoking a decoder.
  const signatures = {
    'image/jpeg': bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
    'image/png': bytes[0] === 0x89 && bytes.toString('latin1', 1, 4) === 'PNG',
    'image/webp':
      bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP',
  };
  if (!signatures[mimeType]) throw invalidImage();
  try {
    const input = sharp(bytes, { limitInputPixels: 16_000_000, failOn: 'warning' });
    const { format, pages } = await input.metadata();
    if (mimeType !== 'image/' + format || pages > 1) throw invalidImage();
    return await input.autoOrient().webp().toBuffer();
  } catch {
    throw invalidImage();
  }
}

export function createPosterStorage(url = env.CLOUDINARY_URL) {
  if (!url) return null;
  const { username, password } = new URL(url);
  const options = {
    cloud_name: POSTER_CLOUD_NAME,
    api_key: username,
    api_secret: password,
    timeout: 15000,
    resource_type: 'image',
  };
  return {
    async upload(buffer, publicId) {
      const { v2 } = await import('cloudinary');
      const result = await new Promise((resolve, reject) => {
        const stream = v2.uploader.upload_stream(
          { ...options, public_id: publicId, overwrite: false },
          (error, data) => (error ? reject(error) : resolve(data)),
        );
        stream.on('error', reject);
        stream.end(buffer);
      });
      return result.secure_url;
    },
    async remove(publicId) {
      const { v2 } = await import('cloudinary');
      const result = await v2.uploader.destroy(publicId, { ...options, invalidate: true });
      if (!['ok', 'not found'].includes(result.result)) throw new Error('Poster cleanup failed');
    },
  };
}

// Cloudinary cannot participate in a PostgreSQL transaction. Never undo a committed
// change if removing the obsolete asset fails. Log only its server-generated ID.
export async function discardPoster(storage, publicId, log) {
  if (!publicId) return;
  if (!storage) {
    log?.warn({ publicId }, 'Thiếu cấu hình để dọn poster trên Cloudinary');
    return;
  }
  try {
    await storage.remove(publicId);
  } catch {
    log?.warn({ publicId }, 'Không thể dọn poster trên Cloudinary');
  }
}

export async function replacePoster(model, storage, id, body, log) {
  if (!storage) throw new AppError(503, 'POSTER_NOT_CONFIGURED', 'Chưa cấu hình Cloudinary');
  if (!(await model.findMovieById(id))) return undefined;
  const buffer = await decodePoster(body);
  const publicId = 'cinema/posters/' + randomUUID();
  let url;
  try {
    url = await storage.upload(buffer, publicId);
    if (!posterUrlSchema.safeParse(url).success || !url.endsWith('/' + publicId + '.webp')) {
      throw new Error('Invalid upload response');
    }
  } catch {
    // Even a timeout may have left the new UUID on the provider.
    await discardPoster(storage, publicId, log);
    throw new AppError(502, 'POSTER_UPLOAD_FAILED', 'Không thể tải ảnh lên Cloudinary');
  }

  let result;
  try {
    result = await model.setPoster(id, { url, publicId });
  } finally {
    // The movie may have been deleted during upload, or the transaction rolled back.
    if (!result) await discardPoster(storage, publicId, log);
  }
  await discardPoster(storage, result?.previousId, log);
  return result?.movie;
}
