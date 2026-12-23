import crypto from 'node:crypto';
import { env } from '../../config/env.js';
import { createKnexGuestSessionModel } from '../../models/guestSession.model.js';
import { generateOpaqueToken, hashToken } from '../../services/token.service.js';

export function createGuestSessionController({
  guestSessionModel = createKnexGuestSessionModel(),
  ttlSeconds = env.GUEST_TOKEN_TTL_SECONDS,
} = {}) {
  return {
    async createGuestSession(_req, res, next) {
      try {
        const guestToken = generateOpaqueToken(32);
        const tokenHash = hashToken(guestToken);
        const expiresAt = new Date(Date.now() + ttlSeconds * 1000);

        await guestSessionModel.createGuestSession({
          id: crypto.randomUUID(),
          tokenHash,
          expiresAt,
        });

        res.setHeader('Cache-Control', 'no-store');
        return res.status(201).json({
          data: {
            guestToken,
            expiresAt: expiresAt.toISOString(),
          },
        });
      } catch (err) {
        return next(err);
      }
    },
  };
}
