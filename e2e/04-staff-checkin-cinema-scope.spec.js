import { expect, test } from '@playwright/test';
import {
  assertStackHealthy,
  loginViaUi,
  registerAndVerifyCustomer,
} from './helpers/e2eHelpers.js';

const STAFF_EMAIL = process.env.E2E_STAFF_EMAIL || '';
const STAFF_PASSWORD = process.env.E2E_STAFF_PASSWORD || '';
const CHECKIN_BOOKING_CODE = process.env.E2E_CHECKIN_BOOKING_CODE || 'DEMO0001';

test.describe('Flow 4: Soát vé Staff & kiểm soát quyền truy cập theo vai trò', () => {
  test('chặn Guest và Customer truy cập trang soát vé /staff/check-in', async ({
    page,
    request,
  }) => {
    await assertStackHealthy(request);

    // 1. Guest chưa đăng nhập -> yêu cầu đăng nhập
    await page.goto('/staff/check-in');
    await expect(page.getByText('Cần đăng nhập')).toBeVisible();

    // 2. Customer đăng nhập -> bị chặn quyền truy cập
    const customer = await registerAndVerifyCustomer(request);
    await loginViaUi(page, customer);
    await page.goto('/staff/check-in');
    await expect(page.getByText('Không có quyền truy cập')).toBeVisible();
  });

  test('Staff soát vé thành công và bị chặn khi soát trùng lần 2 (khi có cấu hình tài khoản Staff)', async ({
    page,
    request,
  }) => {
    test.skip(
      !STAFF_EMAIL || !STAFF_PASSWORD,
      'Đặt E2E_STAFF_EMAIL và E2E_STAFF_PASSWORD để chạy luồng soát vé Staff đầy đủ.',
    );

    await assertStackHealthy(request);
    await loginViaUi(page, { email: STAFF_EMAIL, password: STAFF_PASSWORD });

    await page.goto('/staff/check-in');
    await expect(page.getByLabel(/Mã đặt chỗ/i)).toBeVisible();

    await page.getByLabel(/Mã đặt chỗ/i).fill(CHECKIN_BOOKING_CODE);
    await page.getByRole('button', { name: 'Xác nhận vé' }).click();

    await expect(
      page.getByText(/Đã soát vé|CHECKED_IN|thành công|đã được soát/i).first(),
    ).toBeVisible();

    // Quét lại lần 2 cùng mã -> phải báo lỗi đã check-in (409)
    await page.getByLabel(/Mã đặt chỗ/i).fill(CHECKIN_BOOKING_CODE);
    await page.getByRole('button', { name: 'Xác nhận vé' }).click();
    await expect(page.getByRole('alert')).toBeVisible();
  });
});
