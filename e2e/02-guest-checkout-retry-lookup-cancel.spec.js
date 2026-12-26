import { expect, test } from '@playwright/test';
import {
  API_URL,
  assertStackHealthy,
  extractBookingCodeFromUrl,
  findPlayableShowtime,
  seatButtonLocator,
  waitForMailpitMessage,
} from './helpers/e2eHelpers.js';

test.describe('Flow 2: Guest checkout -> payment fail -> retry -> lookup che PII -> hủy vé', () => {
  test('Guest đặt vé, thanh toán lại sau khi lỗi, tra cứu che PII và hủy vé giải phóng ghế', async ({
    page,
    request,
  }) => {
    await assertStackHealthy(request);
    const { showtime, chosenLabels, chosenSeats } = await findPlayableShowtime(request, {
      minConsecutiveSeats: 2,
      minHoursAhead: 3,
    });

    const guest = {
      fullName: 'Khách Vãng Lai E2E',
      email: `e2e.guest.${Date.now()}@example.com`,
      phone: `091${String(Date.now()).slice(-7)}`,
    };

    await page.goto(`/showtimes/${showtime.id}/seats`);
    for (const label of chosenLabels) {
      await seatButtonLocator(page, label).click();
    }

    await page.getByRole('button', { name: /Tiếp tục chọn bắp nước/i }).click();
    await page.waitForURL(new RegExp(`/showtimes/${showtime.id}/checkout`));

    await page
      .getByRole('button', { name: /Tiếp tục không chọn bắp nước|Tiếp tục$/i })
      .click();

    await page.getByLabel(/Họ và tên/i).fill(guest.fullName);
    await page.getByLabel(/Email nhận vé/i).fill(guest.email);
    await page.getByLabel(/Số điện thoại/i).fill(guest.phone);

    await page.getByRole('button', { name: /^Thanh toán /i }).click();
    await page.waitForURL(/\/pay\/[0-9a-f-]+/i);

    // 1. Giả lập thanh toán thất bại trước
    await page.getByRole('button', { name: 'Thanh toán thất bại' }).click();
    await page.waitForURL(/\/lookup\?bookingCode=/i);

    const bookingCode = extractBookingCodeFromUrl(page.url());
    expect(bookingCode).toMatch(/^[A-Z0-9]{8,16}$/);

    // 2. Guest tra cứu vé bằng bookingCode + email, kiểm tra PII được che
    await page.getByLabel(/Email hoặc Số điện thoại/i).fill(guest.email);
    await page.getByRole('button', { name: /Tra cứu vé/i }).click();

    await expect(page.getByText(/Chờ thanh toán/i).first()).toBeVisible();
    await expect(page.getByText(guest.email)).toHaveCount(0);
    await expect(page.getByText(/\*\*\*@example\.com/i)).toBeVisible();

    // 3. Tạo lại phiên thanh toán mới và thanh toán thành công
    await page.getByRole('button', { name: /Tiếp tục thanh toán/i }).click();
    await page.waitForURL(/\/pay\/[0-9a-f-]+/i);
    await page.getByRole('button', { name: 'Thanh toán thành công' }).click();
    await page.waitForURL(/\/lookup\?bookingCode=/i);

    await page.getByLabel(/Email hoặc Số điện thoại/i).fill(guest.email);
    await page.getByRole('button', { name: /Tra cứu vé/i }).click();
    await expect(page.getByText(/Đã xác nhận/i).first()).toBeVisible();

    // 4. Hủy vé (suất chiếu cách >= 3h -> thỏa chính sách >= 2h)
    await page.getByRole('button', { name: 'Hủy vé' }).click();
    await page.getByLabel(/Lý do hủy vé/i).fill('Kiểm thử E2E hủy vé Guest');
    await page.getByRole('button', { name: 'Xác nhận hủy vé' }).click();

    await expect(page.getByText('Đơn đặt vé này đã bị hủy')).toBeVisible();

    // 5. Xác nhận ghế đã được giải phóng về trạng thái available trên Core API
    const seatsAfterRes = await request.get(`${API_URL}/showtimes/${showtime.id}/seats`);
    expect(seatsAfterRes.ok()).toBe(true);
    const seatsAfter = (await seatsAfterRes.json()).data ?? [];
    for (const seat of chosenSeats) {
      const updated = seatsAfter.find((s) => s.id === seat.id);
      expect(updated?.status).toBe('available');
    }

    // 6. Xác nhận email thông báo hủy vé đến Mailpit
    const cancelMail = await waitForMailpitMessage(request, {
      to: guest.email,
      subjectIncludes: 'hủy',
    });
    expect(`${cancelMail.subject}\n${cancelMail.text}\n${cancelMail.html}`).toContain(bookingCode);
  });
});
