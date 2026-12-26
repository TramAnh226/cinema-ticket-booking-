import { expect, test } from '@playwright/test';
import {
  assertStackHealthy,
  extractBookingCodeFromUrl,
  findPlayableShowtime,
  gotoAuthenticatedPage,
  loginViaUi,
  parseRetryAfterMs,
  registerAndVerifyCustomer,
  seatButtonLocator,
  waitForMailpitMessage,
} from './helpers/e2eHelpers.js';

test.describe('Flow 1: Customer đặt vé -> thanh toán sandbox -> webhook -> QR & lịch sử', () => {
  test('hoàn tất luồng Customer booking end-to-end và nhận email vé QR trên Mailpit', async ({
    page,
    request,
  }) => {
    await assertStackHealthy(request);
    const customer = await registerAndVerifyCustomer(request);
    const { showtime, chosenLabels } = await findPlayableShowtime(request, {
      minConsecutiveSeats: 2,
      minHoursAhead: 3,
    });

    await loginViaUi(page, customer);

    await gotoAuthenticatedPage(page, `/showtimes/${showtime.id}/seats`);
    for (const label of chosenLabels) {
      await seatButtonLocator(page, label).click();
    }

    await page.getByRole('button', { name: /Tiếp tục chọn bắp nước/i }).click();
    await page.waitForURL(new RegExp(`/showtimes/${showtime.id}/checkout`));

    await page
      .getByRole('button', { name: /Tiếp tục không chọn bắp nước|Tiếp tục$/i })
      .click();

    await page.getByRole('button', { name: /^Thanh toán /i }).click();
    await page.waitForURL(/\/pay\/[0-9a-f-]+/i);

    await expect(page.getByRole('heading', { name: /Xác nhận thanh toán/i })).toBeVisible();
    const lookupRefreshPromise = page
      .waitForResponse(
        (res) =>
          res.url().includes('/api/v1/auth/refresh') &&
          res.request().method() === 'POST',
        { timeout: 15_000 },
      )
      .catch(() => null);
    await page.getByRole('button', { name: 'Thanh toán thành công' }).click();

    await page.waitForURL(/\/lookup\?bookingCode=/i);
    const lookupRefreshRes = await lookupRefreshPromise;
    if (lookupRefreshRes && lookupRefreshRes.status() === 429) {
      await page.waitForTimeout(parseRetryAfterMs(lookupRefreshRes.headers()['retry-after']));
      await gotoAuthenticatedPage(page, page.url());
    }

    const bookingCode = extractBookingCodeFromUrl(page.url());
    expect(bookingCode).toMatch(/^[A-Z0-9]{8,16}$/);

    // Customer đã đăng nhập -> LookupPage tự động tải đơn vé với PII đầy đủ và mã QR
    await expect(page.getByText(bookingCode).first()).toBeVisible();
    await expect(page.getByText(customer.email)).toBeVisible();
    await expect(page.getByText(/Đã xác nhận/i).first()).toBeVisible();

    // Xác nhận ảnh mã QR thực sự đã render thành công (không rơi vào fallback lỗi tạo QR)
    const qrImage = page.getByRole('img', { name: `Mã QR vé ${bookingCode}` });
    await expect(qrImage).toBeVisible();
    await expect(qrImage).toHaveAttribute('src', /^data:image\/svg\+xml/i);
    await expect
      .poll(() =>
        qrImage.evaluate((img) => img.complete && img.naturalWidth > 0 && img.naturalHeight > 0),
      )
      .toBe(true);
    await expect(page.getByText(/Không thể tạo hình QR/i)).toHaveCount(0);

    // Kiểm tra đơn hiển thị trong Lịch sử đặt vé (/my-bookings)
    await gotoAuthenticatedPage(page, '/my-bookings');
    await expect(page.getByText(bookingCode)).toBeVisible();

    // Xác nhận email vé điện tử chứa mã đặt chỗ đã tới Mailpit
    const ticketEmail = await waitForMailpitMessage(request, {
      to: customer.email,
      subjectIncludes: bookingCode,
    }).catch(() =>
      waitForMailpitMessage(request, {
        to: customer.email,
        subjectIncludes: 'vé',
      }),
    );
    expect(`${ticketEmail.subject}\n${ticketEmail.text}\n${ticketEmail.html}`).toContain(
      bookingCode,
    );
  });
});
