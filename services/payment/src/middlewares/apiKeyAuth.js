import crypto from 'node:crypto';
import { env } from '../config/env.js';

/**
 * So sánh API Key an toàn thời gian (chống timing attack).
 */
export function verifyApiKey(req, res, next) {
  const provided = req.headers['x-api-key'];
  if (typeof provided !== 'string' || !provided) {
    return res.status(401).json({
      error: { code: 'UNAUTHORIZED', message: 'Thiếu API key hợp lệ' },
    });
  }

  const expectedBuf = Buffer.from(env.PAYMENT_API_KEY, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');

  if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
    return res.status(401).json({
      error: { code: 'INVALID_API_KEY', message: 'API key không hợp lệ' },
    });
  }
  return next();
}
