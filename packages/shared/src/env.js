/**
 * Tạo loader biến môi trường dùng chung cho các dịch vụ Express:
 * - Ở development/test: tự nạp giá trị dev mặc định nếu biến nhạy cảm chưa được khai báo.
 * - Ở production: bắt buộc truyền giá trị thật qua biến môi trường và từ chối giá trị dev mặc định.
 */
function extractUrlPassword(rawUrl) {
  if (typeof rawUrl !== 'string' || !/^postgres(?:ql)?:\/\//i.test(rawUrl)) {
    return null;
  }
  try {
    const rawPassword = new URL(rawUrl).password;
    if (!rawPassword) return null;
    try {
      return decodeURIComponent(rawPassword);
    } catch {
      return rawPassword;
    }
  } catch {
    return null;
  }
}

export function createEnvLoader({ serviceName, schema, devDefaults = {} }) {
  const secretKeys = Object.keys(devDefaults);

  return function loadEnv(rawEnv = process.env) {
    const nodeEnv = rawEnv.NODE_ENV || 'development';
    const isProduction = nodeEnv === 'production';

    const hydratedEnv = { ...rawEnv };
    if (!isProduction) {
      for (const [key, fallback] of Object.entries(devDefaults)) {
        if (hydratedEnv[key] === undefined || hydratedEnv[key] === '') {
          hydratedEnv[key] = fallback;
        }
      }
    } else {
      for (const key of secretKeys) {
        if (hydratedEnv[key] === '') {
          delete hydratedEnv[key];
        }
      }
    }

    const parsed = schema.safeParse(hydratedEnv);
    if (!parsed.success) {
      console.error(`Invalid environment variables for ${serviceName}:`, parsed.error.flatten());
      throw new Error(`Environment validation failed for ${serviceName}`);
    }

    if (isProduction) {
      const reusedDefaults = secretKeys.filter((key) => {
        if (parsed.data[key] === devDefaults[key]) {
          return true;
        }
        const devPassword = extractUrlPassword(devDefaults[key]);
        const actualPassword = extractUrlPassword(parsed.data[key]);
        return Boolean(devPassword && actualPassword && actualPassword === devPassword);
      });
      if (reusedDefaults.length > 0) {
        console.error(
          `Production environment cannot use development defaults for ${serviceName}:`,
          reusedDefaults,
        );
        throw new Error(`Insecure production environment configuration for ${serviceName}`);
      }
    }

    return parsed.data;
  };
}
