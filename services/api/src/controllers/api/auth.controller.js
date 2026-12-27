import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import { ROLES } from '@cinema/shared';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { AppError } from '../../middlewares/errorHandler.js';
import { createKnexAuthModel, toSafeUserDto } from '../../models/auth.model.js';
import { defaultNotificationClient } from '../../services/notification.client.js';
import {
  generateHexToken,
  generateOpaqueToken,
  hashToken,
  signAccessToken,
} from '../../services/token.service.js';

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

function buildResetUrl(rawToken) {
  const clientBase = env.allowedOrigins[0] || 'http://localhost:5173';
  return `${clientBase}/reset-password?token=${encodeURIComponent(rawToken)}`;
}

async function issuePasswordResetTokenWithRetry(authModel, userId, maxAttempts = 2) {
  let lastErr = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const rawToken = generateHexToken(32);
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + env.PASSWORD_RESET_TTL_MINUTES * 60 * 1000);
    try {
      await authModel.createPasswordResetToken({
        id: crypto.randomUUID(),
        userId,
        tokenHash,
        expiresAt,
      });
      return rawToken;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

export function createAuthController({
  authModel = createKnexAuthModel(),
  notificationClient = defaultNotificationClient,
} = {}) {
  async function processForgotPasswordAsync({ email, requestId }) {
    try {
      const user = await authModel.findUserByEmail(email);
      if (!user || !user.is_active) {
        return;
      }

      const rawToken = await issuePasswordResetTokenWithRetry(authModel, user.id);
      const resetPayload = {
        to: user.email,
        fullName: user.full_name,
        resetUrl: buildResetUrl(rawToken),
        requestId,
      };

      if (typeof notificationClient?.enqueuePasswordResetEmail === 'function') {
        const queued = notificationClient.enqueuePasswordResetEmail(resetPayload);
        await Promise.resolve(queued?.promise);
      } else if (typeof notificationClient?.sendPasswordResetEmail === 'function') {
        await notificationClient.sendPasswordResetEmail(resetPayload);
      }
    } catch (err) {
      logger.error(
        {
          requestId,
          err: err?.message,
        },
        'Lỗi xử lý yêu cầu đặt lại mật khẩu bất đồng bộ',
      );
    }
  }
  return {
    async register(req, res, next) {
      try {
        const { fullName, email, phone, password } = req.validatedBody;
        const existing = await authModel.findUserByEmail(email);
        if (existing) {
          return next(new AppError(409, 'EMAIL_EXISTS', 'Email đã được đăng ký'));
        }

        const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
        const rawVerifyToken = generateHexToken(32);
        const verifyTokenHash = hashToken(rawVerifyToken);
        const verifyExpiresAt = new Date(Date.now() + EMAIL_VERIFY_TTL_MS);

        const created = await authModel.createUser({
          fullName,
          email,
          phone,
          passwordHash,
          role: ROLES.CUSTOMER,
          verifyTokenHash,
          verifyExpiresAt,
        });

        const mailPayload = {
          to: created.email,
          fullName: created.full_name,
          verifyUrl: buildVerifyUrl(rawVerifyToken),
          requestId: req.id,
        };
        if (typeof notificationClient.enqueueVerificationEmail === 'function') {
          notificationClient.enqueueVerificationEmail(mailPayload);
        } else {
          void Promise.resolve(notificationClient.sendVerificationEmail(mailPayload)).catch(
            (err) => {
              logger.error(
                { requestId: req.id, err: err?.message },
                'Gửi email xác thực thất bại',
              );
            },
          );
        }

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

    async verifyEmail(req, res, next) {
      try {
        const { token } = req.validatedBody;
        const tokenHash = hashToken(token);
        const user = await authModel.findUserByVerifyTokenHash(tokenHash);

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

        await authModel.markEmailVerified(user.id);
        return res.status(200).json({
          message: 'Xác thực email thành công. Bạn có thể đăng nhập ngay bây giờ.',
        });
      } catch (err) {
        return next(err);
      }
    },

    async resendVerification(req, res, next) {
      try {
        const { email } = req.validatedBody;
        const user = await authModel.findUserByEmail(email);

        if (user && user.is_active && !user.email_verified_at) {
          const rawVerifyToken = generateHexToken(32);
          const verifyTokenHash = hashToken(rawVerifyToken);
          const verifyExpiresAt = new Date(Date.now() + EMAIL_VERIFY_TTL_MS);

          await authModel.updateVerifyToken(user.id, { verifyTokenHash, verifyExpiresAt });
          const mailPayload = {
            to: user.email,
            fullName: user.full_name,
            verifyUrl: buildVerifyUrl(rawVerifyToken),
            requestId: req.id,
          };
          if (typeof notificationClient.enqueueVerificationEmail === 'function') {
            notificationClient.enqueueVerificationEmail(mailPayload);
          } else {
            void Promise.resolve(notificationClient.sendVerificationEmail(mailPayload)).catch(
              (err) => {
                logger.error(
                  { requestId: req.id, err: err?.message },
                  'Gửi lại email xác thực thất bại',
                );
              },
            );
          }
        }

        return res.status(200).json({
          message: 'Nếu email tồn tại và chưa xác thực, hệ thống đã gửi lại liên kết xác thực.',
        });
      } catch (err) {
        return next(err);
      }
    },

    async login(req, res, next) {
      try {
        const { email, password } = req.validatedBody;
        const user = await authModel.findUserByEmail(email);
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
            new AppError(403, 'EMAIL_NOT_VERIFIED', 'Vui lòng xác thực email trước khi đăng nhập'),
          );
        }

        const cinemaIds = await authModel.getUserCinemaIds(user.id);
        const accessToken = await signAccessToken({
          userId: user.id,
          role: user.role,
          cinemaIds,
          tokenVersion: Number(user.token_version ?? 0),
        });

        const rawRefreshToken = generateOpaqueToken(48);
        const familyId = crypto.randomUUID();
        const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);

        await authModel.createRefreshToken({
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

    async refresh(req, res, next) {
      try {
        const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
        if (!rawRefreshToken) {
          return next(new AppError(401, 'MISSING_REFRESH_TOKEN', 'Thiếu refresh token'));
        }

        const tokenHash = hashToken(rawRefreshToken);
        const tokenRow = await authModel.findRefreshTokenByHash(tokenHash);
        if (!tokenRow) {
          res.clearCookie(REFRESH_COOKIE_NAME, getRefreshCookieClearOptions());
          return next(new AppError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token không hợp lệ'));
        }

        if (tokenRow.revoked_at) {
          await authModel.revokeTokenFamily(tokenRow.family_id);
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
          await authModel.revokeTokenById(tokenRow.id);
          res.clearCookie(REFRESH_COOKIE_NAME, getRefreshCookieClearOptions());
          return next(new AppError(401, 'REFRESH_TOKEN_EXPIRED', 'Phiên đăng nhập đã hết hạn'));
        }

        const user = await authModel.findUserById(tokenRow.user_id);
        if (!user || !user.is_active) {
          await authModel.revokeTokenFamily(tokenRow.family_id);
          res.clearCookie(REFRESH_COOKIE_NAME, getRefreshCookieClearOptions());
          return next(new AppError(401, 'UNAUTHORIZED', 'Tài khoản không hợp lệ hoặc đã bị khóa'));
        }

        const newRawRefreshToken = generateOpaqueToken(48);
        const newExpiresAt = new Date(
          Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
        );
        const rotated = await authModel.rotateRefreshToken({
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
          await authModel.revokeTokenFamily(tokenRow.family_id);
          res.clearCookie(REFRESH_COOKIE_NAME, getRefreshCookieClearOptions());
          return next(
            new AppError(
              401,
              'REFRESH_TOKEN_REUSED',
              'Phát hiện sử dụng lại refresh token, toàn bộ phiên đã bị thu hồi',
            ),
          );
        }

        const cinemaIds = await authModel.getUserCinemaIds(user.id);
        const accessToken = await signAccessToken({
          userId: user.id,
          role: user.role,
          cinemaIds,
          tokenVersion: Number(user.token_version ?? 0),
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

    async logout(req, res, next) {
      try {
        const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
        if (rawRefreshToken) {
          const tokenRow = await authModel.findRefreshTokenByHash(hashToken(rawRefreshToken));
          if (tokenRow) {
            await authModel.revokeTokenFamily(tokenRow.family_id);
          }
        }

        res.clearCookie(REFRESH_COOKIE_NAME, getRefreshCookieClearOptions());
        return res.status(200).json({ message: 'Đăng xuất thành công' });
      } catch (err) {
        return next(err);
      }
    },

    async me(req, res, next) {
      try {
        const user = await authModel.findUserById(req.user.id);
        if (!user || !user.is_active) {
          return next(new AppError(401, 'UNAUTHORIZED', 'Phiên đăng nhập không hợp lệ'));
        }
        const cinemaIds = await authModel.getUserCinemaIds(user.id);
        return res.status(200).json({ user: toSafeUserDto(user, cinemaIds) });
      } catch (err) {
        return next(err);
      }
    },

    async updateMe(req, res, next) {
      try {
        const { fullName, phone } = req.validatedBody;
        const updated = await authModel.updateProfile(req.user.id, { fullName, phone });
        if (!updated || !updated.is_active) {
          return next(new AppError(401, 'UNAUTHORIZED', 'Phiên đăng nhập không hợp lệ'));
        }
        const cinemaIds = await authModel.getUserCinemaIds(updated.id);
        return res.status(200).json({ user: toSafeUserDto(updated, cinemaIds) });
      } catch (err) {
        return next(err);
      }
    },

    async forgotPassword(req, res, next) {
      try {
        const { email } = req.validatedBody;
        const requestId = req.id;

        res.status(200).json({
          message: 'Nếu email tồn tại trong hệ thống, hướng dẫn đặt lại mật khẩu đã được gửi.',
        });

        // Đẩy toàn bộ DB lookup, tạo token và enqueue email sang lượt event loop kế tiếp
        // để phản hồi cho email tồn tại và không tồn tại có latency đồng nhất.
        setImmediate(() => {
          void processForgotPasswordAsync({ email, requestId });
        });

        return undefined;
      } catch (err) {
        return next(err);
      }
    },

    async resetPassword(req, res, next) {
      try {
        const { token, newPassword } = req.validatedBody;
        const tokenHash = hashToken(token);
        const tokenRow = await authModel.findPasswordResetTokenByHash(tokenHash);

        if (
          !tokenRow ||
          tokenRow.used_at ||
          !tokenRow.expires_at ||
          new Date(tokenRow.expires_at).getTime() <= Date.now()
        ) {
          return next(
            new AppError(
              400,
              'INVALID_RESET_TOKEN',
              'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn',
            ),
          );
        }

        const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
        const completed = await authModel.completePasswordReset({
          tokenId: tokenRow.id,
          userId: tokenRow.user_id,
          passwordHash,
        });

        if (!completed) {
          return next(
            new AppError(
              400,
              'INVALID_RESET_TOKEN',
              'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn',
            ),
          );
        }

        res.clearCookie(REFRESH_COOKIE_NAME, getRefreshCookieClearOptions());
        return res.status(200).json({
          message: 'Đặt lại mật khẩu thành công. Vui lòng đăng nhập lại bằng mật khẩu mới.',
        });
      } catch (err) {
        return next(err);
      }
    },

    async changePassword(req, res, next) {
      try {
        const { currentPassword, newPassword } = req.validatedBody;
        const user = await authModel.findUserById(req.user.id);
        if (!user || !user.is_active) {
          return next(new AppError(401, 'UNAUTHORIZED', 'Phiên đăng nhập không hợp lệ'));
        }

        const passwordMatch = await bcrypt.compare(currentPassword, user.password_hash);
        if (!passwordMatch) {
          return next(new AppError(401, 'INVALID_CREDENTIALS', 'Mật khẩu hiện tại không đúng'));
        }

        const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
        await authModel.changePasswordAndRevokeAll({
          userId: user.id,
          passwordHash,
        });

        res.clearCookie(REFRESH_COOKIE_NAME, getRefreshCookieClearOptions());
        return res.status(200).json({
          message: 'Đổi mật khẩu thành công. Vui lòng đăng nhập lại.',
        });
      } catch (err) {
        return next(err);
      }
    },
  };
}
