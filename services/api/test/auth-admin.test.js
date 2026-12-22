import '../src/openapi/extendZod.js';
import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { ROLES } from '@cinema/shared';
import { createApp } from '../src/app.js';
import { logger } from '../src/config/logger.js';
import { toSafeUserDto } from '../src/models/auth.model.js';
import { signAccessToken } from '../src/services/token.service.js';

function createInMemoryStore() {
  const users = new Map();
  const refreshTokens = new Map();
  const resetTokens = new Map();
  const cinemaAssignments = new Map();

  const authModel = {
    async findUserByEmail(email) {
      for (const u of users.values()) if (u.email === email) return u;
      return null;
    },
    async findUserById(id) {
      return users.get(id) || null;
    },
    async getUserCinemaIds(userId) {
      return cinemaAssignments.get(userId) || [];
    },
    async createRefreshToken({ id, userId, tokenHash, familyId, expiresAt }) {
      const row = {
        id,
        user_id: userId,
        token_hash: tokenHash,
        family_id: familyId,
        expires_at: expiresAt,
        revoked_at: null,
        replaced_by: null,
      };
      refreshTokens.set(id, row);
      return row;
    },
    async findRefreshTokenByHash(tokenHash) {
      for (const row of refreshTokens.values()) if (row.token_hash === tokenHash) return row;
      return null;
    },
    async revokeTokenFamily(familyId) {
      for (const row of refreshTokens.values()) {
        if (row.family_id === familyId && !row.revoked_at) row.revoked_at = new Date();
      }
    },
    async revokeTokenById(id) {
      const row = refreshTokens.get(id);
      if (row && !row.revoked_at) row.revoked_at = new Date();
    },
    async updateProfile(userId, { fullName, phone }) {
      const u = users.get(userId);
      if (!u) return null;
      u.full_name = fullName;
      if (phone !== undefined) u.phone = phone;
      return u;
    },
    async createPasswordResetToken({ id, userId, tokenHash, expiresAt }) {
      const row = { id, user_id: userId, token_hash: tokenHash, expires_at: expiresAt, used_at: null };
      resetTokens.set(id, row);
      return row;
    },
    async findPasswordResetTokenByHash(tokenHash) {
      for (const row of resetTokens.values()) if (row.token_hash === tokenHash) return row;
      return null;
    },
    async completePasswordReset({ tokenId, userId, passwordHash }) {
      const tok = resetTokens.get(tokenId);
      if (!tok || tok.used_at || tok.expires_at.getTime() <= Date.now()) return false;
      tok.used_at = new Date();
      for (const rt of resetTokens.values()) {
        if (rt.user_id === userId && !rt.used_at) rt.used_at = new Date();
      }
      const u = users.get(userId);
      if (u) {
        u.password_hash = passwordHash;
        u.token_version = (u.token_version ?? 0) + 1;
      }
      for (const rt of refreshTokens.values()) {
        if (rt.user_id === userId && !rt.revoked_at) rt.revoked_at = new Date();
      }
      return true;
    },
    async changePasswordAndRevokeAll({ userId, passwordHash }) {
      const u = users.get(userId);
      if (!u) return false;
      u.password_hash = passwordHash;
      u.token_version = (u.token_version ?? 0) + 1;
      for (const rt of resetTokens.values()) {
        if (rt.user_id === userId && !rt.used_at) rt.used_at = new Date();
      }
      for (const rt of refreshTokens.values()) {
        if (rt.user_id === userId && !rt.revoked_at) rt.revoked_at = new Date();
      }
      return true;
    },
  };

  const adminUsersModel = {
    async listUsers({ page = 1, pageSize = 20, q, role, isActive }) {
      let list = Array.from(users.values());
      if (role) list = list.filter((u) => u.role === role);
      if (typeof isActive === 'boolean') list = list.filter((u) => Boolean(u.is_active) === isActive);
      if (q) {
        const needle = q.toLowerCase();
        list = list.filter(
          (u) => u.full_name.toLowerCase().includes(needle) || u.email.toLowerCase().includes(needle),
        );
      }
      const total = list.length;
      const sliced = list.slice((page - 1) * pageSize, page * pageSize);
      return {
        data: sliced.map((u) => toSafeUserDto(u, cinemaAssignments.get(u.id) || [])),
        total,
      };
    },
    async findUserById(id) {
      const u = users.get(id);
      return u ? toSafeUserDto(u, cinemaAssignments.get(id) || []) : null;
    },
    async createUser({ fullName, email, phone, passwordHash, role, isActive, emailVerified, cinemaIds }) {
      for (const u of users.values()) {
        if (u.email === email) throw Object.assign(new Error('dup'), { code: '23505' });
      }
      const id = crypto.randomUUID();
      const row = {
        id,
        full_name: fullName,
        email,
        phone,
        password_hash: passwordHash,
        role,
        is_active: isActive,
        email_verified_at: emailVerified ? new Date() : null,
      };
      users.set(id, row);
      const assigned = role === ROLES.STAFF || role === ROLES.MANAGER ? cinemaIds : [];
      cinemaAssignments.set(id, assigned);
      return toSafeUserDto(row, assigned);
    },
    async updateUser(id, { fullName, phone, role, isActive }) {
      const u = users.get(id);
      if (!u) return null;
      const prevRole = u.role;
      const prevActive = u.is_active;
      if (fullName !== undefined) u.full_name = fullName;
      if (phone !== undefined) u.phone = phone;
      if (role !== undefined) u.role = role;
      if (isActive !== undefined) u.is_active = isActive;
      if ((role !== undefined && role !== prevRole) || (isActive === false && prevActive !== false)) {
        for (const rt of refreshTokens.values()) {
          if (rt.user_id === id && !rt.revoked_at) rt.revoked_at = new Date();
        }
      }
      if (role !== undefined && role !== ROLES.STAFF && role !== ROLES.MANAGER) {
        cinemaAssignments.set(id, []);
      }
      return toSafeUserDto(u, cinemaAssignments.get(id) || []);
    },
    async assignCinemas(id, cinemaIds) {
      const u = users.get(id);
      if (!u) return { status: 'not_found' };
      if (u.role !== ROLES.STAFF && u.role !== ROLES.MANAGER) return { status: 'invalid_role', user: u };
      cinemaAssignments.set(id, cinemaIds);
      return { status: 'ok', user: toSafeUserDto(u, cinemaIds) };
    },
  };

  return { users, refreshTokens, authModel, adminUsersModel };
}

describe('@cinema/api Password Reset/Change, Profile & Admin Users', () => {
  it('completes forgot-password -> reset-password (revokes refresh tokens) and profile + change-password', async () => {
    const store = createInMemoryStore();
    const sentResetEmails = [];
    const notificationClient = {
      async sendVerificationEmail() {
        return { sent: true };
      },
      async sendPasswordResetEmail(payload) {
        sentResetEmails.push(payload);
        return { sent: true };
      },
    };

    const userId = crypto.randomUUID();
    store.users.set(userId, {
      id: userId,
      full_name: 'Nguyễn An',
      email: 'an@example.com',
      phone: '0901234567',
      password_hash: await bcrypt.hash('OldPass1', 10),
      role: ROLES.CUSTOMER,
      is_active: true,
      email_verified_at: new Date(),
    });

    const app = createApp({
      authModel: store.authModel,
      adminUsersModel: store.adminUsersModel,
      notificationClient,
    });

    // Login first to create a refresh token family + access token
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'an@example.com', password: 'OldPass1' });
    expect(loginRes.status).toBe(200);
    const initialAccessToken = loginRes.body.accessToken;
    const cookie1 = loginRes.headers['set-cookie'][0].split(';')[0];

    // Forgot password for unknown email -> still 200 (no enumeration)
    const unknownForgot = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'unknown@example.com' });
    expect(unknownForgot.status).toBe(200);
    expect(sentResetEmails).toHaveLength(0);

    // Forgot password for real user -> sends reset URL
    const forgotRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'an@example.com' });
    expect(forgotRes.status).toBe(200);
    expect(forgotRes.body).toEqual(unknownForgot.body);
    await vi.waitFor(() => expect(sentResetEmails).toHaveLength(1));

    const resetToken = new URL(sentResetEmails[0].resetUrl).searchParams.get('token');
    expect(resetToken).toBeTruthy();

    // Reset password -> revokes refresh tokens
    const resetRes = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: resetToken, newPassword: 'NewPass2' });
    expect(resetRes.status).toBe(200);

    // Reusing reset token fails
    const reuseReset = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: resetToken, newPassword: 'NewPass3' });
    expect(reuseReset.status).toBe(400);
    expect(reuseReset.body.error.code).toBe('INVALID_RESET_TOKEN');

    // Old refresh cookie AND old access token are now revoked after reset-password
    const refreshAfterReset = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie1);
    expect(refreshAfterReset.status).toBe(401);

    const staleAccessAfterReset = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${initialAccessToken}`);
    expect(staleAccessAfterReset.status).toBe(401);

    // Login with new password
    const login2 = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'an@example.com', password: 'NewPass2' });
    expect(login2.status).toBe(200);
    const accessToken = login2.body.accessToken;
    const cookie2 = login2.headers['set-cookie'][0].split(';')[0];

    // Update profile (including clearing phone / empty phone)
    const patchMe = await request(app)
      .patch('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ fullName: 'Nguyễn An Đã Đổi', phone: '' });
    expect(patchMe.status).toBe(200);
    expect(patchMe.body.user.fullName).toBe('Nguyễn An Đã Đổi');
    expect(patchMe.body.user.phone).toBeNull();

    // Request a password-reset token BEFORE changing password
    await request(app).post('/api/v1/auth/forgot-password').send({ email: 'an@example.com' });
    await vi.waitFor(() => expect(sentResetEmails).toHaveLength(2));
    const preChangeResetToken = new URL(sentResetEmails[1].resetUrl).searchParams.get('token');

    // Change password with wrong current -> 401
    const wrongChange = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ currentPassword: 'WrongPass1', newPassword: 'NewPass3' });
    expect(wrongChange.status).toBe(401);

    // Valid change password -> 200 & revokes refresh family, old access token, AND unused reset tokens
    const validChange = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ currentPassword: 'NewPass2', newPassword: 'NewPass3' });
    expect(validChange.status).toBe(200);

    const refreshAfterChange = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie2);
    expect(refreshAfterChange.status).toBe(401);

    const staleAccessAfterChange = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(staleAccessAfterChange.status).toBe(401);

    const resetWithStaleToken = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: preChangeResetToken, newPassword: 'NewPass4' });
    expect(resetWithStaleToken.status).toBe(400);
    expect(resetWithStaleToken.body.error.code).toBe('INVALID_RESET_TOKEN');
  });

  it('enforces admin-only user management, pagination, self-protection, and cinema assignments', async () => {
    const store = createInMemoryStore();
    const adminId = crypto.randomUUID();
    store.users.set(adminId, {
      id: adminId,
      full_name: 'Admin Chính',
      email: 'admin@cinema.vn',
      phone: '0900000001',
      password_hash: 'hash',
      role: ROLES.ADMIN,
      is_active: true,
      email_verified_at: new Date(),
    });

    const app = createApp({
      authModel: store.authModel,
      adminUsersModel: store.adminUsersModel,
    });

    const customerId = crypto.randomUUID();
    store.users.set(customerId, {
      id: customerId,
      full_name: 'Khách Hàng',
      email: 'customer@cinema.vn',
      phone: '0900000002',
      password_hash: 'hash',
      role: ROLES.CUSTOMER,
      is_active: true,
      email_verified_at: new Date(),
    });
    const customerToken = await signAccessToken({ userId: customerId, role: ROLES.CUSTOMER });
    const adminToken = await signAccessToken({ userId: adminId, role: ROLES.ADMIN });

    // Customer forbidden -> 403
    const forbidden = await request(app)
      .get('/api/v1/admin/users')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(forbidden.status).toBe(403);

    // Admin creates staff user -> 201 + Location
    const cinema1 = crypto.randomUUID();
    const createRes = await request(app)
      .post('/api/v1/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Nhân viên Soát vé',
        email: 'staff1@cinema.vn',
        phone: '0902223334',
        password: 'Password1',
        role: ROLES.STAFF,
        cinemaIds: [cinema1],
      });
    expect(createRes.status).toBe(201);
    expect(createRes.headers.location).toBe(`/api/v1/admin/users/${createRes.body.data.id}`);
    expect(createRes.body.data.cinemaIds).toEqual([cinema1]);

    // List with search + filter
    const listRes = await request(app)
      .get('/api/v1/admin/users?q=staff1&role=staff&isActive=true')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);
    expect(listRes.body.pagination.total).toBe(1);

    // Assign cinemas for staff -> 200
    const cinema2 = crypto.randomUUID();
    const assignRes = await request(app)
      .put(`/api/v1/admin/users/${createRes.body.data.id}/cinemas`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ cinemaIds: [cinema1, cinema2] });
    expect(assignRes.status).toBe(200);
    expect(assignRes.body.data.cinemaIds).toEqual([cinema1, cinema2]);

    // Assign cinemas for admin -> 422
    const invalidAssign = await request(app)
      .put(`/api/v1/admin/users/${adminId}/cinemas`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ cinemaIds: [cinema1] });
    expect(invalidAssign.status).toBe(422);

    // Self lock/demote -> 409
    const selfLock = await request(app)
      .patch(`/api/v1/admin/users/${adminId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false });
    expect(selfLock.status).toBe(409);
    expect(selfLock.body.error.code).toBe('SELF_ADMIN_MODIFICATION_FORBIDDEN');

    // Lock staff -> 200 and existing un-expired access token is immediately rejected (401)
    const staffToken = await signAccessToken({
      userId: createRes.body.data.id,
      role: ROLES.STAFF,
      cinemaIds: [cinema1, cinema2],
    });
    const beforeLockMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(beforeLockMe.status).toBe(200);

    const lockStaff = await request(app)
      .patch(`/api/v1/admin/users/${createRes.body.data.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false });
    expect(lockStaff.status).toBe(200);
    expect(lockStaff.body.data.isActive).toBe(false);

    const afterLockMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(afterLockMe.status).toBe(401);

    // Demoting an admin -> existing un-expired admin token immediately loses admin access (403)
    const secondAdminId = crypto.randomUUID();
    store.users.set(secondAdminId, {
      id: secondAdminId,
      full_name: 'Admin Phụ',
      email: 'admin2@cinema.vn',
      phone: '0900000009',
      password_hash: 'hash',
      role: ROLES.ADMIN,
      is_active: true,
      email_verified_at: new Date(),
    });
    const secondAdminToken = await signAccessToken({ userId: secondAdminId, role: ROLES.ADMIN });
    const demoteRes = await request(app)
      .patch(`/api/v1/admin/users/${secondAdminId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: ROLES.CUSTOMER });
    expect(demoteRes.status).toBe(200);

    const staleAdminCall = await request(app)
      .get('/api/v1/admin/users')
      .set('Authorization', `Bearer ${secondAdminToken}`);
    expect(staleAdminCall.status).toBe(403);
  });

  it('forgot-password returns identical 200 immediately without waiting for DB lookup, token write, or email send, and retries transient token write errors', async () => {
    const store = createInMemoryStore();
    const userId = crypto.randomUUID();
    store.users.set(userId, {
      id: userId,
      full_name: 'Trần Bình',
      email: 'binh@example.com',
      phone: '0901234567',
      password_hash: 'hash',
      role: ROLES.CUSTOMER,
      is_active: true,
      email_verified_at: new Date(),
    });

    let releaseLookup;
    let releaseTokenWrite;
    let tokenWriteAttempts = 0;
    const tokenPayloads = [];
    const sentResetEmails = [];

    const wrappedAuthModel = {
      ...store.authModel,
      async findUserByEmail(email) {
        if (email === 'binh@example.com') {
          await new Promise((resolve) => {
            releaseLookup = resolve;
          });
        }
        return store.authModel.findUserByEmail(email);
      },
      async createPasswordResetToken(payload) {
        tokenWriteAttempts += 1;
        tokenPayloads.push(payload);
        if (tokenWriteAttempts === 1) {
          await new Promise((resolve) => {
            releaseTokenWrite = resolve;
          });
          throw new Error('Transient DB blip');
        }
        return store.authModel.createPasswordResetToken(payload);
      },
    };

    const enqueuedResetEmails = [];
    const app = createApp({
      authModel: wrappedAuthModel,
      adminUsersModel: store.adminUsersModel,
      notificationClient: {
        enqueuePasswordResetEmail(payload) {
          enqueuedResetEmails.push(payload);
          return {
            queued: true,
            promise: Promise.resolve({ sent: true }),
          };
        },
        async sendPasswordResetEmail(payload) {
          sentResetEmails.push(payload);
          return { sent: true };
        },
      },
    });

    const existingRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'binh@example.com' });
    const missingRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'nobody@example.com' });

    // Both responses settle immediately with identical status, headers, and body while lookup/write are still pending
    expect(existingRes.status).toBe(200);
    expect(missingRes.status).toBe(200);
    expect(existingRes.body).toEqual(missingRes.body);
    expect(existingRes.headers['cache-control']).toBe('no-store');
    expect(missingRes.headers['cache-control']).toBe('no-store');
    expect(enqueuedResetEmails).toHaveLength(0);
    expect(sentResetEmails).toHaveLength(0);

    await vi.waitFor(() => expect(typeof releaseLookup).toBe('function'));
    releaseLookup();
    await vi.waitFor(() => expect(typeof releaseTokenWrite).toBe('function'));
    releaseTokenWrite();

    await vi.waitFor(() => {
      expect(tokenWriteAttempts).toBe(2);
      expect(enqueuedResetEmails).toHaveLength(1);
    });
    expect(sentResetEmails).toHaveLength(0);
    expect(tokenPayloads[0].id).not.toBe(tokenPayloads[1].id);
    expect(tokenPayloads[0].tokenHash).not.toBe(tokenPayloads[1].tokenHash);

    // If token persistence fails on all retries, error is logged and email is NOT sent
    const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});
    try {
      const failingApp = createApp({
        authModel: {
          ...store.authModel,
          async createPasswordResetToken() {
            throw new Error('DB down');
          },
        },
        adminUsersModel: store.adminUsersModel,
        notificationClient: {
          async sendPasswordResetEmail(payload) {
            sentResetEmails.push(payload);
            return { sent: true };
          },
        },
      });

      const res = await request(failingApp)
        .post('/api/v1/auth/forgot-password')
        .send({ email: 'binh@example.com' });
      expect(res.status).toBe(200);

      await vi.waitFor(() => expect(errorSpy).toHaveBeenCalled());
      expect(enqueuedResetEmails).toHaveLength(1);
      expect(sentResetEmails).toHaveLength(0);
    } finally {
      errorSpy.mockRestore();
    }
  });
});
