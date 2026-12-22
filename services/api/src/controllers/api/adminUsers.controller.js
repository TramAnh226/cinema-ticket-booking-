import bcrypt from 'bcrypt';
import { ROLES } from '@cinema/shared';
import { AppError } from '../../middlewares/errorHandler.js';
import { createKnexAdminUsersModel } from '../../models/adminUsers.model.js';

const BCRYPT_ROUNDS = 10;

export function createAdminUsersController({
  adminUsersModel = createKnexAdminUsersModel(),
} = {}) {
  return {
    async listUsers(req, res, next) {
      try {
        const { page, pageSize, q, role, isActive } = req.validatedQuery;
        const result = await adminUsersModel.listUsers({ page, pageSize, q, role, isActive });
        return res.status(200).json({
          data: result.data,
          pagination: {
            page,
            pageSize,
            total: result.total,
            totalPages: Math.ceil(result.total / pageSize),
          },
        });
      } catch (err) {
        return next(err);
      }
    },

    async getUser(req, res, next) {
      try {
        const user = await adminUsersModel.findUserById(req.validatedParams.id);
        if (!user) {
          return next(new AppError(404, 'USER_NOT_FOUND', 'Không tìm thấy người dùng'));
        }
        return res.status(200).json({ data: user });
      } catch (err) {
        return next(err);
      }
    },

    async createUser(req, res, next) {
      try {
        const { fullName, email, phone, password, role, isActive, emailVerified, cinemaIds } =
          req.validatedBody;
        const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

        const created = await adminUsersModel.createUser({
          fullName,
          email,
          phone,
          passwordHash,
          role,
          isActive,
          emailVerified,
          cinemaIds,
        });

        return res
          .location(`/api/v1/admin/users/${created.id}`)
          .status(201)
          .json({ data: created });
      } catch (err) {
        if (err?.code === '23505') {
          return next(new AppError(409, 'EMAIL_EXISTS', 'Email đã được đăng ký'));
        }
        if (err?.code === 'INVALID_CINEMAS') {
          return next(new AppError(422, 'INVALID_CINEMAS', 'Có cụm rạp không tồn tại'));
        }
        return next(err);
      }
    },

    async updateUser(req, res, next) {
      try {
        const { id } = req.validatedParams;
        const { fullName, phone, role, isActive } = req.validatedBody;

        if (id === req.user.id) {
          if (isActive === false || (role !== undefined && role !== ROLES.ADMIN)) {
            return next(
              new AppError(
                409,
                'SELF_ADMIN_MODIFICATION_FORBIDDEN',
                'Không thể tự khóa hoặc tự hạ quyền tài khoản quản trị đang đăng nhập',
              ),
            );
          }
        }

        const updated = await adminUsersModel.updateUser(id, {
          fullName,
          phone,
          role,
          isActive,
        });
        if (!updated) {
          return next(new AppError(404, 'USER_NOT_FOUND', 'Không tìm thấy người dùng'));
        }
        return res.status(200).json({ data: updated });
      } catch (err) {
        return next(err);
      }
    },

    async assignCinemas(req, res, next) {
      try {
        const { id } = req.validatedParams;
        const { cinemaIds } = req.validatedBody;

        const result = await adminUsersModel.assignCinemas(id, cinemaIds);
        if (result.status === 'not_found') {
          return next(new AppError(404, 'USER_NOT_FOUND', 'Không tìm thấy người dùng'));
        }
        if (result.status === 'invalid_role') {
          return next(
            new AppError(
              422,
              'INVALID_ROLE_FOR_CINEMA_ASSIGNMENT',
              'Chỉ tài khoản Staff hoặc Manager mới được gán cụm rạp',
            ),
          );
        }

        return res.status(200).json({ data: result.user });
      } catch (err) {
        if (err?.code === 'INVALID_CINEMAS') {
          return next(new AppError(422, 'INVALID_CINEMAS', 'Có cụm rạp không tồn tại'));
        }
        return next(err);
      }
    },
  };
}
