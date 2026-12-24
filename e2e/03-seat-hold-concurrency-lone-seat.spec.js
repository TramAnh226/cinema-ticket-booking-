import crypto from 'node:crypto';
import { expect, test } from '@playwright/test';
import {
  API_URL,
  assertStackHealthy,
  findPlayableShowtime,
  seatButtonLocator,
} from './helpers/e2eHelpers.js';

test.describe('Flow 3: Quy tắc ghế lẻ (E2) & chống tranh chấp giữ ghế đồng thời', () => {
  test('chặn để trống 1 ghế lẻ trên UI và khóa ghế ngay với người dùng thứ hai', async ({
    browser,
    request,
  }) => {
    await assertStackHealthy(request);
    const { showtime, chosenLabels, chosenSeats, loneSeatLabel, orphanLabel } =
      await findPlayableShowtime(request, {
        minConsecutiveSeats: 2,
        minHoursAhead: 2,
      });

    const contextA = await browser.newContext();
    const contextB = await browser.newContext();

    try {
      const pageA = await contextA.newPage();
      const pageB = await contextB.newPage();

      await pageA.goto(`/showtimes/${showtime.id}/seats`);

      // 1. Chọn vị trí tạo 1 ghế lẻ ở mép -> nút tiếp tục bị khóa và hiện cảnh báo ghế lẻ
      await seatButtonLocator(pageA, loneSeatLabel).click();
      await expect(
        pageA.getByText(new RegExp(`để trống riêng ghế ${orphanLabel}`, 'i')),
      ).toBeVisible();
      await expect(
        pageA.getByRole('button', { name: /Tiếp tục chọn bắp nước/i }),
      ).toBeDisabled();

      // Bỏ chọn ghế lẻ, chọn cặp ghế hợp lệ ở đầu dãy và giữ ghế
      await seatButtonLocator(pageA, loneSeatLabel).click();
      for (const label of chosenLabels) {
        await seatButtonLocator(pageA, label).click();
      }

      const continueBtn = pageA.getByRole('button', { name: /Tiếp tục chọn bắp nước/i });
      await expect(continueBtn).toBeEnabled();
      await continueBtn.click();
      await pageA.waitForURL(new RegExp(`/showtimes/${showtime.id}/checkout`));

      // 2. Người dùng B mở sơ đồ ghế -> các ghế User A đang giữ phải bị disable (đang giữ)
      await pageB.goto(`/showtimes/${showtime.id}/seats`);
      for (const label of chosenLabels) {
        await expect(seatButtonLocator(pageB, label)).toBeDisabled();
      }

      // 3. Kiểm chứng thêm ở tầng API: Guest B gọi POST /seat-holds cùng ghế bị trả 409
      const guestSessionRes = await request.post(`${API_URL}/guest-sessions`);
      expect(guestSessionRes.status()).toBe(201);
      const { guestToken } = (await guestSessionRes.json()).data;

      const conflictRes = await request.post(`${API_URL}/seat-holds`, {
        headers: {
          'X-Guest-Token': guestToken,
          'Idempotency-Key': crypto.randomUUID(),
        },
        data: {
          showtimeId: showtime.id,
          seatIds: [chosenSeats[0].id],
        },
      });
      expect(conflictRes.status()).toBe(409);
    } finally {
      await contextA.close();
      await contextB.close();
    }
  });
});
