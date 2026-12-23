import express from 'express';

const MOVIE_POSTER_PATH_RE = /^\/api\/v1\/movies\/[^/]+\/poster\/?$/i;
const PAYMENT_WEBHOOK_PATH_RE = /^\/api\/v1\/webhooks\/payment\/?$/;

/**
 * Middleware parse JSON với giới hạn kích thước tùy chỉnh cho từng route.
 */
export function jsonBody(limit = '100kb') {
  return express.json({ limit });
}

/**
 * Parser JSON mặc định (100 KB), tự bỏ qua route webhook (express.raw)
 * và route upload poster (gắn parser 512 KB sau bước xác thực).
 */
export function defaultJsonBody() {
  const defaultParser = jsonBody('100kb');

  return (req, res, next) => {
    const path = req.path || '';
    if (PAYMENT_WEBHOOK_PATH_RE.test(path)) {
      return next();
    }
    if (req.method === 'PUT' && MOVIE_POSTER_PATH_RE.test(path)) {
      return next();
    }
    return defaultParser(req, res, next);
  };
}
