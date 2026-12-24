import { importSPKI, jwtVerify } from 'jose';

/**
 * Xác thực Service Token ký Ed25519 (chỉ chấp nhận EdDSA, kiểm tra aud, scope, exp <= 60s).
 */
export function buildServiceTokenVerifier({ getPublicKeyPem, requiredScope = 'mail:send' }) {
  return async (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        error: { code: 'UNAUTHORIZED', message: 'Thiếu service token' },
      });
    }

    const pem = getPublicKeyPem()?.replace(/\\n/g, '\n')?.trim();
    if (!pem || pem.includes('REPLACE_WITH_ED25519')) {
      return res.status(503).json({
        error: {
          code: 'SERVICE_KEY_NOT_CONFIGURED',
          message: 'Chưa cấu hình SERVICE_TOKEN_PUBLIC_KEY_PEM',
        },
      });
    }

    try {
      const publicKey = await importSPKI(pem, 'EdDSA');
      const token = authHeader.slice(7).trim();
      const { payload } = await jwtVerify(token, publicKey, {
        algorithms: ['EdDSA'],
        issuer: 'cinema-core-api',
        audience: 'notification-service',
        maxTokenAge: '60s',
        requiredClaims: ['exp'],
      });

      const scopes = String(payload.scope || '').split(/\s+/).filter(Boolean);
      if (!scopes.includes(requiredScope)) {
        return res.status(403).json({
          error: { code: 'INSUFFICIENT_SCOPE', message: 'Service token thiếu scope yêu cầu' },
        });
      }

      req.serviceCaller = { sub: payload.sub, scopes };
      return next();
    } catch {
      return res.status(401).json({
        error: { code: 'INVALID_SERVICE_TOKEN', message: 'Service token không hợp lệ hoặc hết hạn' },
      });
    }
  };
}
