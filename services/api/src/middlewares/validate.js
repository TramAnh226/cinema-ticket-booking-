import { AppError } from './errorHandler.js';

export function validateParams(schema) {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req.params);
    if (!parsed.success) {
      return next(
        new AppError(
          400,
          'VALIDATION_ERROR',
          'Tham số đường dẫn không hợp lệ',
          parsed.error.flatten(),
        ),
      );
    }
    req.validatedParams = parsed.data;
    return next();
  };
}

export function validateBody(schema) {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return next(
        new AppError(
          400,
          'VALIDATION_ERROR',
          'Dữ liệu đầu vào không hợp lệ',
          parsed.error.flatten(),
        ),
      );
    }
    req.validatedBody = parsed.data;
    return next();
  };
}

export function validateQuery(schema) {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req.query);
    if (!parsed.success) {
      return next(
        new AppError(
          400,
          'VALIDATION_ERROR',
          'Tham số truy vấn không hợp lệ',
          parsed.error.flatten(),
        ),
      );
    }
    req.validatedQuery = parsed.data;
    return next();
  };
}
