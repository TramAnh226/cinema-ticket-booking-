import { describe, expect, it } from 'vitest';
import {
  ROLES,
  adminAssignCinemasSchema,
  adminCreateUserSchema,
  adminUpdateUserSchema,
  adminUserIdParamsSchema,
  adminUsersQuerySchema,
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  passwordSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  updateProfileSchema,
  verifyEmailSchema,
  vietnamPhoneSchema,
} from '../src/index.js';

const UUID_1 = '11111111-1111-4111-8111-111111111111';
const UUID_2 = '22222222-2222-4222-8222-222222222222';

describe('Auth & User Zod schemas unit tests', () => {
  it('validates and trims Vietnam phone numbers', () => {
    expect(vietnamPhoneSchema.parse(' 0901234567 ')).toBe('0901234567');
    expect(vietnamPhoneSchema.parse('+84901234567')).toBe('+84901234567');
    expect(vietnamPhoneSchema.parse('+841234567890')).toBe('+841234567890');

    for (const bad of ['84901234567', '09012345', '090123456789', '09012abc67', '']) {
      expect(vietnamPhoneSchema.safeParse(bad).success).toBe(false);
    }
  });

  it('enforces password complexity and length boundaries', () => {
    expect(passwordSchema.parse('ValidPass1')).toBe('ValidPass1');
    expect(passwordSchema.parse(`A1${'a'.repeat(70)}`)).toHaveLength(72);

    const overLimit = passwordSchema.safeParse(`A1${'a'.repeat(71)}`);
    expect(overLimit.error.issues[0].message).toBe('Mật khẩu tối đa 72 ký tự');

    for (const bad of ['Short1A', 'lowercase1', 'NO_DIGITS_HERE']) {
      expect(passwordSchema.safeParse(bad).success).toBe(false);
    }
  });

  it('normalizes registerSchema email and trims fullName', () => {
    expect(
      registerSchema.parse({
        fullName: '  Nguyễn Trâm Anh  ',
        email: '  TRAMANH@EXAMPLE.COM ',
        phone: '0901234567',
        password: 'Password1',
      }),
    ).toEqual({
      fullName: 'Nguyễn Trâm Anh',
      email: 'tramanh@example.com',
      phone: '0901234567',
      password: 'Password1',
    });

    expect(
      registerSchema.safeParse({
        fullName: 'A',
        email: 'tramanh@example.com',
        phone: '0901234567',
        password: 'Password1',
      }).success,
    ).toBe(false);
  });

  it('validates loginSchema and lowercases email', () => {
    expect(
      loginSchema.parse({ email: ' USER@EXAMPLE.COM ', password: 'any' }),
    ).toEqual({ email: 'user@example.com', password: 'any' });

    expect(loginSchema.safeParse({ email: 'bad', password: 'x' }).success).toBe(false);
    expect(loginSchema.safeParse({ email: 'a@b.com', password: '' }).success).toBe(false);
  });

  it('validates email verification and password reset schemas', () => {
    expect(verifyEmailSchema.parse({ token: ` ${'a'.repeat(16)} ` })).toEqual({
      token: 'a'.repeat(16),
    });
    expect(verifyEmailSchema.safeParse({ token: 'a'.repeat(15) }).success).toBe(false);

    expect(resendVerificationSchema.parse({ email: ' TEST@EXAMPLE.COM ' })).toEqual({
      email: 'test@example.com',
    });
    expect(forgotPasswordSchema.parse({ email: ' FORGOT@EXAMPLE.COM ' })).toEqual({
      email: 'forgot@example.com',
    });

    expect(
      resetPasswordSchema.parse({ token: 'b'.repeat(32), newPassword: 'NewPassword1' }),
    ).toEqual({ token: 'b'.repeat(32), newPassword: 'NewPassword1' });
    expect(
      resetPasswordSchema.safeParse({ token: 'short', newPassword: 'NewPassword1' }).success,
    ).toBe(false);
  });

  it('rejects changePasswordSchema when newPassword equals currentPassword', () => {
    const same = changePasswordSchema.safeParse({
      currentPassword: 'Password1',
      newPassword: 'Password1',
    });
    expect(same.success).toBe(false);
    expect(same.error.issues[0].path).toEqual(['newPassword']);

    expect(
      changePasswordSchema.parse({
        currentPassword: 'Password1',
        newPassword: 'Password2',
      }),
    ).toEqual({
      currentPassword: 'Password1',
      newPassword: 'Password2',
    });
  });

  it('normalizes empty phone strings to null in updateProfileSchema', () => {
    expect(updateProfileSchema.parse({ fullName: '  Minh Anh ', phone: '   ' })).toEqual({
      fullName: 'Minh Anh',
      phone: null,
    });
    expect(updateProfileSchema.parse({ fullName: 'Minh Anh', phone: null })).toEqual({
      fullName: 'Minh Anh',
      phone: null,
    });
    expect(updateProfileSchema.parse({ fullName: 'Minh Anh', phone: '0912345678' })).toEqual({
      fullName: 'Minh Anh',
      phone: '0912345678',
    });
  });

  it('validates admin user params and query pagination/filters', () => {
    expect(adminUserIdParamsSchema.parse({ id: UUID_1 })).toEqual({ id: UUID_1 });
    expect(adminUserIdParamsSchema.safeParse({ id: 'bad-id' }).success).toBe(false);

    expect(adminUsersQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
    expect(
      adminUsersQuerySchema.parse({
        page: '2',
        pageSize: '50',
        q: ' admin ',
        role: ROLES.MANAGER,
        isActive: 'false',
      }),
    ).toEqual({
      page: 2,
      pageSize: 50,
      q: 'admin',
      role: ROLES.MANAGER,
      isActive: false,
    });

    expect(adminUsersQuerySchema.safeParse({ role: ROLES.GUEST }).success).toBe(false);
    expect(adminUsersQuerySchema.safeParse({ pageSize: '101' }).success).toBe(false);
  });

  it('applies defaults and prevents duplicate cinemaIds in adminCreateUserSchema', () => {
    expect(
      adminCreateUserSchema.parse({
        fullName: 'Nhân viên A',
        email: 'STAFF@CINEVN.LOCAL',
        password: 'StaffPassword1',
      }),
    ).toEqual({
      fullName: 'Nhân viên A',
      email: 'staff@cinevn.local',
      password: 'StaffPassword1',
      role: ROLES.STAFF,
      isActive: true,
      emailVerified: true,
      cinemaIds: [],
    });

    expect(
      adminCreateUserSchema.safeParse({
        fullName: 'Nhân viên A',
        email: 'staff@cinevn.local',
        password: 'StaffPassword1',
        cinemaIds: [UUID_1, UUID_1],
      }).success,
    ).toBe(false);
  });

  it('requires at least one field in adminUpdateUserSchema and unique UUIDs in adminAssignCinemasSchema', () => {
    expect(adminUpdateUserSchema.safeParse({}).success).toBe(false);
    expect(adminUpdateUserSchema.parse({ isActive: false })).toEqual({ isActive: false });

    expect(adminAssignCinemasSchema.parse({ cinemaIds: [] })).toEqual({ cinemaIds: [] });
    expect(adminAssignCinemasSchema.parse({ cinemaIds: [UUID_1, UUID_2] })).toEqual({
      cinemaIds: [UUID_1, UUID_2],
    });
    expect(adminAssignCinemasSchema.safeParse({ cinemaIds: [UUID_1, UUID_1] }).success).toBe(false);
    expect(adminAssignCinemasSchema.safeParse({ cinemaIds: ['not-uuid'] }).success).toBe(false);
  });
});
