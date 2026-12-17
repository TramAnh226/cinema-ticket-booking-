import { AppError } from './errorHandler.js';

/**
 * Chuẩn hóa lỗi Zod về { formErrors, fieldErrors } với khóa phẳng (vd: "guest.email", "combos.0.quantity").
 */
export function formatValidationDetails(zodError) {
  const formErrors = [];
  const fieldErrors = {};

  for (const issue of zodError?.issues || []) {
    if (!issue.path || issue.path.length === 0) {
      formErrors.push(issue.message);
      continue;
    }

    const key = issue.path.map((segment) => String(segment)).join('.');
    if (!fieldErrors[key]) {
      fieldErrors[key] = [];
    }
    fieldErrors[key].push(issue.message);
  }

  return { formErrors, fieldErrors };
}

export function validateParams(schema) {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req.params);
    if (!parsed.success) {
      return next(
        new AppError(
          400,
          'VALIDATION_ERROR',
          'Tham số đường dẫn không hợp lệ',
          formatValidationDetails(parsed.error),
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
          422,
          'VALIDATION_ERROR',
          'Dữ liệu đầu vào không hợp lệ',
          formatValidationDetails(parsed.error),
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
          formatValidationDetails(parsed.error),
        ),
      );
    }
    req.validatedQuery = parsed.data;
    return next();
  };
}
