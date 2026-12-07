import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import { Router } from 'express';
import {
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  ROLES,
  verifyEmailSchema,
} from '@cinema/shared';
import { env } from '../config/env.js';
import { authenticate } from '../middlewares/auth.js';
import { AppError } from '../middlewares/errorHandler.js';
import {
  createSensitiveAuthRateLimiter,
  noStorePersonalData,
  verifyCookieOrigin,
} from '../middlewares/security.js';
import { validateBody } from '../middlewares/validate.js';
import { createKnexAuthRepository, toSafeUserDto } from '../repositories/auth.repository.js';
import { defaultNotificationClient } from '../services/notification.client.js';
import {
  generateHexToken,
  generateOpaqueToken,
  hashToken,
  signAccessToken,
} from '../services/token.service.js';

export const REFRESH_COOKIE_NAME = 'cinema_refresh_token';
const EMAIL_VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const BCRYPT_ROUNDS = 10;
const DUMMY_PASSWORD_HASH = '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

function getRefreshCookieOptions() {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: 'strict',
    path: '/api/v1/auth',
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  };
}

function getRefreshCookieClearOptions() {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: 'strict',
    path: '/api/v1/auth',
  };
}

function buildVerifyUrl(rawToken) {
  const clientBase = env.allowedOrigins[0] || 'http://localhost:5173';
  return `${clientBase}/verify-email?token=${encodeURIComponent(rawToken)}`;
}

export function createAuthRouter({
  authRepo = createKnexAuthRepository(),
  notificationClient = defaultNotificationClient,
  authRateLimitMax,
} = {}) {
  const router = Router();
  const authRateLimiter = createSensitiveAuthRateLimiter({ max: authRateLimitMax });

  router.post(
    '/register',
    authRateLimiter,
    noStorePersonalData,
    validateBody(registerSchema),
    async (req, res, next) => {
      try {
        const { fullName, email, phone, password } = req.validatedBody;
        const existing = await authRepo.findUserByEmail(email);
        if (existing) {
          return next(new AppError(409, 'EMAIL_EXISTS', 'Email đã được đăng ký'));
        }

        const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
        const rawVerifyToken = generateHexToken(32);
        const verifyTokenHash = hashToken(rawVerifyToken);
        const verifyExpiresAt = new Date(Date.now() + EMAIL_VERIFY_TTL_MS);

        const created = await authRepo.createUser({
          fullName,
          email,
          phone,
          passwordHash,
          role: ROLES.CUSTOMER,
          verifyTokenHash,
          verifyExpiresAt,
        });

        await notificationClient.sendVerificationEmail({
          to: created.email,
          fullName: created.full_name,
          verifyUrl: buildVerifyUrl(rawVerifyToken),
          requestId: req.id,
        });

        return res.status(201).json({
          message: 'Đăng ký thành công. Vui lòng kiểm tra email để xác thực tài khoản.',
          user: toSafeUserDto(created, []),
        });
      } catch (err) {
        if (err?.code === '23505') {
          return next(new AppError(409, 'EMAIL_EXISTS', 'Email đã được đăng ký'));
        }
        return next(err);
      }
    },
  );

  router.post(
    '/verify-email',
    authRateLimiter,
    noStorePersonalData,
    validateBody(verifyEmailSchema),
    async (req, res, next) => {
      try {
        const { token } = req.validatedBody;
        const tokenHash = hashToken(token);
        const user = await authRepo.findUserByVerifyTokenHash(tokenHash);

        if (
          !user ||
          !user.email_verify_expires_at ||
          new Date(user.email_verify_expires_at).getTime() <= Date.now()
        ) {
          return next(
            new AppError(
              400,
              'INVALID_VERIFICATION_TOKEN',
              'Liên kết xác thực không hợp lệ hoặc đã hết hạn',
            ),
          );
        }

        await authRepo.markEmailVerified(user.id);
        return res.status(200).json({
          message: 'Xác thực email thành công. Bạn có thể đăng nhập ngay bây giờ.',
        });
      } catch (err) {
        return next(err);
      }
    },
  );

  router.post(
    '/resend-verification',
    authRateLimiter,
    noStorePersonalData,
    validateBody(resendVerificationSchema),
    async (req, res, next) => {
      try {
        const { email } = req.validatedBody;
        const user = await authRepo.findUserByEmail(email);

        if (user && user.is_active && !user.email_verified_at) {
          const rawVerifyToken = generateHexToken(32);
          const verifyTokenHash = hashToken(rawVerifyToken);
          const verifyExpiresAt = new Date(Date.now() + EMAIL_VERIFY_TTL_MS);

          await authRepo.updateVerifyToken(user.id, { verifyTokenHash, verifyExpiresAt });
          await notificationClient.sendVerificationEmail({
            to: user.email,
            fullName: user.full_name,
            verifyUrl: buildVerifyUrl(rawVerifyToken),
            requestId: req.id,
          });
        }

        return res.status(200).json({
          message: 'Nếu email tồn tại và chưa xác thực, hệ thống đã gửi lại liên kết xác thực.',
        });
      } catch (err) {
        return next(err);
      }
    },
  );

  router.post(
    '/login',
    authRateLimiter,
    noStorePersonalData,
    validateBody(loginSchema),
    async (req, res, next) => {
      try {
        const { email, password } = req.validatedBody;
        const user = await authRepo.findUserByEmail(email);
        const passwordMatch = await bcrypt.compare(
          password,
          user?.password_hash || DUMMY_PASSWORD_HASH,
        );

        if (!user || !passwordMatch) {
          return next(new AppError(401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng'));
        }

        if (!user.is_active) {
          return next(new AppError(403, 'ACCOUNT_LOCKED', 'Tài khoản đã bị khóa'));
        }

        if (!user.email_verified_at) {
          return next(
            new AppError(
              403,
              'EMAIL_NOT_VERIFIED',
              'Vui lòng xác thực email trước khi đăng nhập',
            ),
          );
        }

        const cinemaIds = await authRepo.getUserCinemaIds(user.id);
        const accessToken = await signAccessToken({
          userId: user.id,
          role: user.role,
          cinemaIds,
        });

        const rawRefreshToken = generateOpaqueToken(48);
        const familyId = crypto.randomUUID();
        const expiresAt = new Date(
          Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
        );

        await authRepo.createRefreshToken({
          id: crypto.randomUUID(),
          userId: user.id,
          tokenHash: hashToken(rawRefreshToken),
          familyId,
          expiresAt,
        });

        res.cookie(REFRESH_COOKIE_NAME, rawRefreshToken, getRefreshCookieOptions());
        return res.status(200).json({
          accessToken,
          user: toSafeUserDto(user, cinemaIds),
        });
      } catch (err) {
        return next(err);
      }
    },
  );

  router.post(
    '/refresh',
    verifyCookieOrigin,
    authRateLimiter,
    noStorePersonalData,
    async (req, res, next) => {
      try {
        const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
        if (!rawRefreshToken) {
          return next(new AppError(401, 'MISSING_REFRESH_TOKEN', 'Thiếu refresh token'));
        }

        const tokenHash = hashToken(rawRefreshToken);
        const tokenRow = await authRepo.findRefreshTokenByHash(tokenHash);
        if (!tokenRow) {
          res.clearCookie(REFRESH_COOKIE_NAME, getRefreshCookieClearOptions());
          return next(new AppError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token không hợp lệ'));
        }

        if (tokenRow.revoked_at) {
          await authRepo.revokeTokenFamily(tokenRow.family_id);
          res.clearCookie(REFRESH_COOKIE_NAME, getRefreshCookieClearOptions());
          return next(
            new AppError(
              401,
              'REFRESH_TOKEN_REUSED',
              'Phát hiện sử dụng lại refresh token, toàn bộ phiên đã bị thu hồi',
            ),
          );
        }

        if (new Date(tokenRow.expires_at).getTime() <= Date.now()) {
          await authRepo.revokeTokenById(tokenRow.id);
          res.clearCookie(REFRESH_COOKIE_NAME, getRefreshCookieClearOptions());
          return next(new AppError(401, 'REFRESH_TOKEN_EXPIRED', 'Phiên đăng nhập đã hết hạn'));
        }

        const user = await authRepo.findUserById(tokenRow.user_id);
        if (!user || !user.is_active) {
          await authRepo.revokeTokenFamily(tokenRow.family_id);
          res.clearCookie(REFRESH_COOKIE_NAME, getRefreshCookieClearOptions());
          return next(new AppError(401, 'UNAUTHORIZED', 'Tài khoản không hợp lệ hoặc đã bị khóa'));
        }

        const newRawRefreshToken = generateOpaqueToken(48);
        const newExpiresAt = new Date(
          Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
        );
        const rotated = await authRepo.rotateRefreshToken({
          oldTokenId: tokenRow.id,
          newToken: {
            id: crypto.randomUUID(),
            userId: user.id,
            tokenHash: hashToken(newRawRefreshToken),
            familyId: tokenRow.family_id,
            expiresAt: newExpiresAt,
          },
        });

        if (!rotated) {
          await authRepo.revokeTokenFamily(tokenRow.family_id);
          res.clearCookie(REFRESH_COOKIE_NAME, getRefreshCookieClearOptions());
          return next(
            new AppError(
              401,
              'REFRESH_TOKEN_REUSED',
              'Phát hiện sử dụng lại refresh token, toàn bộ phiên đã bị thu hồi',
            ),
          );
        }

        const cinemaIds = await authRepo.getUserCinemaIds(user.id);
        const accessToken = await signAccessToken({
          userId: user.id,
          role: user.role,
          cinemaIds,
        });

        res.cookie(REFRESH_COOKIE_NAME, newRawRefreshToken, getRefreshCookieOptions());
        return res.status(200).json({
          accessToken,
          user: toSafeUserDto(user, cinemaIds),
        });
      } catch (err) {
        return next(err);
      }
    },
  );

  router.post('/logout', verifyCookieOrigin, noStorePersonalData, async (req, res, next) => {
    try {
      const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
      if (rawRefreshToken) {
        const tokenRow = await authRepo.findRefreshTokenByHash(hashToken(rawRefreshToken));
        if (tokenRow) {
          await authRepo.revokeTokenFamily(tokenRow.family_id);
        }
      }

      res.clearCookie(REFRESH_COOKIE_NAME, getRefreshCookieClearOptions());
      return res.status(200).json({ message: 'Đăng xuất thành công' });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/me', authenticate, noStorePersonalData, async (req, res, next) => {
    try {
      const user = await authRepo.findUserById(req.user.id);
      if (!user || !user.is_active) {
        return next(new AppError(401, 'UNAUTHORIZED', 'Phiên đăng nhập không hợp lệ'));
      }
      const cinemaIds = await authRepo.getUserCinemaIds(user.id);
      return res.status(200).json({ user: toSafeUserDto(user, cinemaIds) });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
