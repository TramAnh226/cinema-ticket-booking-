import { expect, test } from '@playwright/test';
import {
  assertStackHealthy,
  extractBookingCodeFromUrl,
  findPlayableShowtime,
  loginViaUi,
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

    await page.goto(`/showtimes/${showtime.id}/seats`);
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
    await page.getByRole('button', { name: 'Thanh toán thành công' }).click();

    await page.waitForURL(/\/lookup\?bookingCode=/i);
    const bookingCode = extractBookingCodeFromUrl(page.url());
    expect(bookingCode).toMatch(/^[A-Z0-9]{8,16}$/);

    // Customer đã đăng nhập -> LookupPage tự động tải đơn vé với PII đầy đủ và mã QR
    await expect(page.getByText(bookingCode).first()).toBeVisible();
    await expect(page.getByText(customer.email)).toBeVisible();
    await expect(page.getByText(/Đã xác nhận/i).first()).toBeVisible();

    // Kiểm tra đơn hiển thị trong Lịch sử đặt vé (/my-bookings)
    await page.goto('/my-bookings');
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
