import crypto from 'node:crypto';
import { expect, test } from '@playwright/test';
import {
  API_URL,
  assertStackHealthy,
  findPlayableShowtime,
  postWithRateLimitRetry,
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
    let heldByPageA = null;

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
      const [holdResponse] = await Promise.all([
        pageA.waitForResponse(
          (res) =>
            res.url().includes('/api/v1/seat-holds') &&
            res.request().method() === 'POST' &&
            res.status() === 201,
        ),
        continueBtn.click(),
      ]);
      const holdHeaders = holdResponse.request().headers();
      const holdPayload = await holdResponse.json().catch(() => null);
      if (holdPayload?.data?.holdId && holdHeaders['x-guest-token']) {
        heldByPageA = {
          holdId: holdPayload.data.holdId,
          guestToken: holdHeaders['x-guest-token'],
        };
      }
      await pageA.waitForURL(new RegExp(`/showtimes/${showtime.id}/checkout`));

      // 2. Người dùng B mở sơ đồ ghế -> các ghế User A đang giữ phải bị disable (đang giữ)
      await pageB.goto(`/showtimes/${showtime.id}/seats`);
      for (const label of chosenLabels) {
        await expect(seatButtonLocator(pageB, label)).toBeDisabled();
      }

      // 3. Kiểm chứng thêm ở tầng API: Guest B gọi POST /seat-holds cùng ghế bị trả 409
      const guestSessionRes = await postWithRateLimitRetry(request, `${API_URL}/guest-sessions`);
      expect(guestSessionRes.status()).toBe(201);
      const { guestToken } = (await guestSessionRes.json()).data;

      const conflictRes = await postWithRateLimitRetry(request, `${API_URL}/seat-holds`, {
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
      const conflictBody = await conflictRes.json();
      expect(conflictBody.error?.code).toBe('SEAT_TAKEN');
    } finally {
      if (heldByPageA) {
        await request
          .delete(`${API_URL}/seat-holds/${heldByPageA.holdId}`, {
            headers: { 'X-Guest-Token': heldByPageA.guestToken },
          })
          .catch(() => null);
      }
      await contextA.close();
      await contextB.close();
    }
  });

  test('gửi đồng thời 2 yêu cầu giữ cùng 1 ghế -> đúng 1 thành công (201) và 1 thất bại (409 SEAT_TAKEN)', async ({
    request,
  }) => {
    await assertStackHealthy(request);
    const { showtime, chosenSeats } = await findPlayableShowtime(request, {
      minConsecutiveSeats: 2,
      minHoursAhead: 2,
    });

    // chosenSeats[0] nằm ở mép chuỗi >= 4 ghế trống liên tiếp nên giữ 1 ghế luôn hợp lệ theo quy tắc E2
    const contestedSeatId = chosenSeats[0].id;

    const [sessionResA, sessionResB] = await Promise.all([
      postWithRateLimitRetry(request, `${API_URL}/guest-sessions`),
      postWithRateLimitRetry(request, `${API_URL}/guest-sessions`),
    ]);
    expect(sessionResA.status()).toBe(201);
    expect(sessionResB.status()).toBe(201);

    const tokenA = (await sessionResA.json()).data.guestToken;
    const tokenB = (await sessionResB.json()).data.guestToken;

    let winnerToken = null;
    let winnerHoldId = null;

    try {
      const [resA, resB] = await Promise.all([
        postWithRateLimitRetry(request, `${API_URL}/seat-holds`, {
          headers: {
            'X-Guest-Token': tokenA,
            'Idempotency-Key': crypto.randomUUID(),
          },
          data: {
            showtimeId: showtime.id,
            seatIds: [contestedSeatId],
          },
        }),
        postWithRateLimitRetry(request, `${API_URL}/seat-holds`, {
          headers: {
            'X-Guest-Token': tokenB,
            'Idempotency-Key': crypto.randomUUID(),
          },
          data: {
            showtimeId: showtime.id,
            seatIds: [contestedSeatId],
          },
        }),
      ]);

      const outcomes = await Promise.all([
        resA.json().then((body) => ({ status: resA.status(), body, token: tokenA })),
        resB.json().then((body) => ({ status: resB.status(), body, token: tokenB })),
      ]);

      const statuses = outcomes.map((item) => item.status).sort((a, b) => a - b);
      expect(statuses).toEqual([201, 409]);

      const winner = outcomes.find((item) => item.status === 201);
      const loser = outcomes.find((item) => item.status === 409);

      winnerToken = winner.token;
      winnerHoldId = winner.body.data?.holdId ?? null;

      expect(winnerHoldId).toBeTruthy();
      expect(winner.body.data?.seatIds).toEqual([contestedSeatId]);
      expect(loser.body.error?.code).toBe('SEAT_TAKEN');
    } finally {
      if (winnerHoldId && winnerToken) {
        await request.delete(`${API_URL}/seat-holds/${winnerHoldId}`, {
          headers: { 'X-Guest-Token': winnerToken },
        });
      }
    }
  });
});
