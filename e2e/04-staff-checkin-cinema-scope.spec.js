import { expect, test } from '@playwright/test';
import {
  assertStackHealthy,
  createConfirmedBookingForStaff,
  gotoAuthenticatedPage,
  loginViaUi,
  registerAndVerifyCustomer,
} from './helpers/e2eHelpers.js';

const STAFF_EMAIL = process.env.E2E_STAFF_EMAIL || '';
const STAFF_PASSWORD = process.env.E2E_STAFF_PASSWORD || '';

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
    await gotoAuthenticatedPage(page, '/staff/check-in');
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
    const { bookingCode } = await createConfirmedBookingForStaff(request, {
      email: STAFF_EMAIL,
      password: STAFF_PASSWORD,
    });

    await loginViaUi(page, { email: STAFF_EMAIL, password: STAFF_PASSWORD });

    await gotoAuthenticatedPage(page, '/staff/check-in');
    await expect(page.getByLabel(/Mã đặt chỗ/i)).toBeVisible();

    await page.getByLabel(/Mã đặt chỗ/i).fill(bookingCode);
    await page.getByRole('button', { name: 'Xác nhận vé' }).click();

    const statusBox = page.getByRole('status');
    await expect(statusBox).toBeVisible();
    await expect(statusBox).toContainText('Vé hợp lệ — đã check-in');
    await expect(statusBox).toContainText(bookingCode);

    // Quét lại lần 2 cùng mã -> phải trả 409 BOOKING_NOT_CHECKIN_ELIGIBLE và hiển thị thông báo lỗi tương ứng
    await page.getByLabel(/Mã đặt chỗ/i).fill(bookingCode);
    const [duplicateRes] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes('/api/v1/staff/bookings/check-in') &&
          res.request().method() === 'POST',
      ),
      page.getByRole('button', { name: 'Xác nhận vé' }).click(),
    ]);
    expect(duplicateRes.status()).toBe(409);
    const duplicateBody = await duplicateRes.json();
    expect(duplicateBody.error?.code).toBe('BOOKING_NOT_CHECKIN_ELIGIBLE');

    const alertBox = page.getByRole('alert');
    await expect(alertBox).toBeVisible();
    await expect(alertBox).toContainText(/Chỉ đơn đã xác nhận mới được soát vé|Đơn đã được xử lý/i);
  });
});
