export class AppError extends Error {
  constructor(statusCode, code, message, details = undefined) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: 'Tài nguyên không tồn tại',
      requestId: req.id,
    },
  });
}

export function errorHandler(err, req, res, _next) {
  if (
    err?.type === 'entity.parse.failed' ||
    (err instanceof SyntaxError && err?.status === 400 && 'body' in err)
  ) {
    return res.status(400).json({
      error: {
        code: 'MALFORMED_JSON',
        message: 'Dữ liệu JSON không đúng cú pháp',
        requestId: req.id,
      },
    });
  }

  if (err?.type === 'entity.too.large') {
    return res.status(413).json({
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Dữ liệu gửi lên vượt quá giới hạn cho phép',
        requestId: req.id,
      },
    });
  }

  if (err?.message === 'Origin not allowed by CORS') {
    return res.status(403).json({
      error: {
        code: 'CORS_FORBIDDEN',
        message: 'Origin không được phép truy cập',
        requestId: req.id,
      },
    });
  }

  const statusCode = err instanceof AppError ? err.statusCode : 500;
  const code = err instanceof AppError ? err.code : 'INTERNAL_SERVER_ERROR';
  const message =
    statusCode >= 500 ? 'Đã xảy ra lỗi hệ thống, vui lòng thử lại sau' : err.message;

  if (statusCode >= 500) {
    req.log?.error({ err, requestId: req.id }, 'Unhandled server error');
  }

  return res.status(statusCode).json({
    error: {
      code,
      message,
      ...(err instanceof AppError && err.details ? { details: err.details } : {}),
      requestId: req.id,
    },
  });
}
