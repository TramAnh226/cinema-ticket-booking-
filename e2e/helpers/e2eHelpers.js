import crypto from 'node:crypto';
import { calculateSeatPrice } from '@cinema/shared';

export const WEB_URL = (process.env.E2E_BASE_URL || 'http://localhost:5173').replace(/\/$/, '');
export const API_URL = (process.env.E2E_API_URL || 'http://localhost:4000/api/v1').replace(/\/$/, '');
export const API_ORIGIN = API_URL.replace(/\/api\/v1$/, '');
export const PAYMENT_URL = (process.env.E2E_PAYMENT_URL || 'http://localhost:4001').replace(/\/$/, '');
export const NOTIFICATION_URL = (
  process.env.E2E_NOTIFICATION_URL || 'http://localhost:4002'
).replace(/\/$/, '');
export const MAILPIT_URL = (process.env.E2E_MAILPIT_URL || 'http://localhost:8025').replace(/\/$/, '');

export function getVietnamDateOffset(daysAhead = 0) {
  const target = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(target);
  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

export async function assertStackHealthy(
  request,
  { timeoutMs = 15_000, intervalMs = 500 } = {},
) {
  const checks = [
    ['Core API', `${API_ORIGIN}/health?db=true`],
    ['Payment Service', `${PAYMENT_URL}/health?db=true`],
    ['Notification Service', `${NOTIFICATION_URL}/health?db=true`],
  ];

  const deadline = Date.now() + timeoutMs;
  for (const [name, url] of checks) {
    let lastError = 'no response';
    let healthy = false;

    while (Date.now() <= deadline) {
      try {
        const res = await request.get(url);
        if (res.ok()) {
          healthy = true;
          break;
        }
        lastError = `HTTP ${res.status()}`;
      } catch (error) {
        lastError = error instanceof Error ? error.message : String(error);
      }
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }

    if (!healthy) {
      throw new Error(`${name} is not healthy at ${url} (${lastError})`);
    }
  }
}

/**
 * Tìm một suất chiếu `on_sale` có bảng giá (`pricing !== null`), còn đủ ghế trống liên tiếp ở đầu dãy
 * (tránh lỗi ghế lẻ E2) và cách hiện tại tối thiểu `minHoursAhead` giờ (đảm bảo kiểm thử được hủy vé >= 2h).
 */
export async function findPlayableShowtime(
  request,
  { minConsecutiveSeats = 2, minHoursAhead = 3 } = {},
) {
  const cutoffMs = Date.now() + minHoursAhead * 60 * 60 * 1000;

  for (let offset = 0; offset <= 10; offset += 1) {
    const date = getVietnamDateOffset(offset);
    const listRes = await request.get(`${API_URL}/showtimes`, {
      params: { date, pageSize: 100 },
    });
    if (!listRes.ok()) continue;

    const listBody = await listRes.json();
    const candidates = (listBody.data ?? []).filter(
      (st) => st.status === 'on_sale' && new Date(st.startsAt).getTime() >= cutoffMs,
    );

    for (const showtime of candidates) {
      const detailRes = await request.get(`${API_URL}/showtimes/${showtime.id}`);
      if (!detailRes.ok()) continue;
      const detail = (await detailRes.json()).data;
      if (!detail || detail.status !== 'on_sale' || detail.pricing == null) continue;

      const seatRes = await request.get(`${API_URL}/showtimes/${showtime.id}/seats`);
      if (!seatRes.ok()) continue;
      const seatBody = await seatRes.json();
      const seats = seatBody.data ?? [];

      const byRow = new Map();
      for (const seat of seats) {
        if (!byRow.has(seat.rowLabel)) byRow.set(seat.rowLabel, []);
        byRow.get(seat.rowLabel).push(seat);
      }

      for (const [, rowSeats] of byRow.entries()) {
        const sorted = [...rowSeats].sort((a, b) => a.colNumber - b.colNumber);

        // Tìm chuỗi ghế trống liên tiếp (không có lối đi xen giữa) dài >= minConsecutiveSeats + 2
        // để có thể vừa test ghế lẻ (chọn phần tử thứ 2) vừa chọn cặp ghế hợp lệ ở đầu chuỗi.
        let run = [];
        for (const seat of sorted) {
          const isContiguous =
            run.length === 0 || seat.colNumber === run[run.length - 1].colNumber + 1;
          if (seat.status === 'available' && isContiguous) {
            run.push(seat);
          } else {
            if (run.length >= minConsecutiveSeats + 2) break;
            run = seat.status === 'available' ? [seat] : [];
          }
        }

        if (run.length >= minConsecutiveSeats + 2) {
          const chosenSeats = run.slice(0, minConsecutiveSeats);
          const loneSeatPick = run[1]; // chừa run[0] ở mép tạo đúng 1 ghế lẻ
          return {
            showtime: { ...showtime, pricing: detail.pricing },
            seats,
            chosenSeats,
            chosenLabels: chosenSeats.map((s) => `${s.rowLabel}${s.colNumber}`),
            loneSeatLabel: `${loneSeatPick.rowLabel}${loneSeatPick.colNumber}`,
            orphanLabel: `${run[0].rowLabel}${run[0].colNumber}`,
          };
        }
      }
    }
  }

  throw new Error(
    'Không tìm thấy suất chiếu on_sale phù hợp (có bảng giá và đủ ghế trống) trong 10 ngày tới. Hãy đảm bảo đã chạy seed dữ liệu mẫu.',
  );
}

export async function waitForMailpitMessage(
  request,
  { to, subjectIncludes = '', timeoutMs = 20_000 } = {},
) {
  const deadline = Date.now() + timeoutMs;
  const targetEmail = String(to).toLowerCase();

  while (Date.now() < deadline) {
    const res = await request.get(`${MAILPIT_URL}/api/v1/messages`, {
      params: { limit: 50 },
    });
    if (res.ok()) {
      const payload = await res.json();
      const messages = payload.messages ?? [];
      const match = messages.find((msg) => {
        const recipients = (msg.To ?? []).map((r) => String(r.Address || '').toLowerCase());
        const matchesTo = recipients.includes(targetEmail);
        const matchesSubject =
          !subjectIncludes ||
          String(msg.Subject || '')
            .toLowerCase()
            .includes(subjectIncludes.toLowerCase());
        return matchesTo && matchesSubject;
      });

      if (match) {
        const detailRes = await request.get(`${MAILPIT_URL}/api/v1/message/${match.ID}`);
        if (detailRes.ok()) {
          const detail = await detailRes.json();
          return {
            id: match.ID,
            subject: detail.Subject ?? match.Subject ?? '',
            text: detail.Text ?? '',
            html: detail.HTML ?? '',
          };
        }
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 750));
  }

  throw new Error(
    `Hết thời gian chờ email gửi tới ${to} (subject chứa "${subjectIncludes}") trên Mailpit.`,
  );
}

export function parseRetryAfterMs(
  retryAfterHeader,
  { fallbackMs = 5_000, maxMs = 65_000 } = {},
) {
  if (!retryAfterHeader) return fallbackMs;
  const raw = String(retryAfterHeader).trim();
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds > 0) {
    // +1s buffer để chắc chắn cửa sổ rate-limit trên server đã reset
    return Math.min(Math.ceil(seconds * 1000) + 1_000, maxMs);
  }
  const parsedDateMs = Date.parse(raw);
  if (Number.isFinite(parsedDateMs)) {
    const diffMs = parsedDateMs - Date.now() + 1_000;
    return Math.min(Math.max(diffMs, 1_000), maxMs);
  }
  return fallbackMs;
}

/**
 * Gửi POST và tự động chờ theo header `Retry-After` nếu gặp HTTP 429
 * (ví dụ `sensitiveAuthRateLimiter` mặc định 10 req/IP/phút trên Docker Compose).
 */
export async function postWithRateLimitRetry(
  request,
  url,
  options = {},
  { maxAttempts = 3 } = {},
) {
  let res;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    res = await request.post(url, options);
    if (res.status() !== 429 || attempt === maxAttempts) {
      return res;
    }
    const waitMs = parseRetryAfterMs(res.headers()['retry-after']);
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
  return res;
}

export async function registerAndVerifyCustomer(request, overrides = {}) {
  const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const customer = {
    fullName: overrides.fullName || 'Khách E2E Test',
    email: overrides.email || `e2e.customer.${suffix}@example.com`,
    phone: overrides.phone || `090${String(Date.now()).slice(-7)}`,
    password: overrides.password || 'CinemaE2E2026',
  };

  const regRes = await postWithRateLimitRetry(request, `${API_URL}/auth/register`, {
    data: customer,
  });
  if (regRes.status() !== 201) {
    throw new Error(`Đăng ký tài khoản E2E thất bại: HTTP ${regRes.status()} ${await regRes.text()}`);
  }

  const mail = await waitForMailpitMessage(request, { to: customer.email });
  const body = `${mail.text}\n${mail.html}`;
  const tokenMatch = body.match(/verify-email\?token=([A-Za-z0-9._-]+)/);
  if (!tokenMatch) {
    throw new Error(`Không trích xuất được token xác thực email từ Mailpit cho ${customer.email}`);
  }

  const verifyRes = await postWithRateLimitRetry(request, `${API_URL}/auth/verify-email`, {
    data: { token: tokenMatch[1] },
  });
  if (!verifyRes.ok()) {
    throw new Error(`Xác thực email E2E thất bại: HTTP ${verifyRes.status()} ${await verifyRes.text()}`);
  }

  return customer;
}

export async function loginViaUi(page, { email, password }) {
  await page.goto('/login');
  await page.getByLabel(/^Email$/i).fill(email);
  await page.getByLabel(/^Mật khẩu$/i).fill(password);

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const [loginRes] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes('/api/v1/auth/login') &&
          res.request().method() === 'POST',
      ),
      page.getByRole('button', { name: /^Đăng nhập$/i }).click(),
    ]);

    if (loginRes.status() === 429 && attempt < 3) {
      const waitMs = parseRetryAfterMs(loginRes.headers()['retry-after']);
      await page.waitForTimeout(waitMs);
      continue;
    }

    if (!loginRes.ok()) {
      throw new Error(
        `Đăng nhập qua UI thất bại cho ${email}: HTTP ${loginRes.status()} ${await loginRes.text()}`,
      );
    }

    await page.waitForURL((url) => !url.pathname.startsWith('/login'));
    return;
  }
}

/**
 * Điều hướng tới trang cần phiên đăng nhập bằng `page.goto`.
 * Nếu lệnh `POST /api/v1/auth/refresh` khi khởi tạo SPA bị 429, chờ theo `Retry-After` rồi tải lại
 * để tránh mất phiên đăng nhập giả do rate-limit giữa các flow E2E liên tiếp.
 */
export async function gotoAuthenticatedPage(page, url) {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const refreshPromise = page
      .waitForResponse(
        (res) =>
          res.url().includes('/api/v1/auth/refresh') &&
          res.request().method() === 'POST',
        { timeout: 10_000 },
      )
      .catch(() => null);

    await page.goto(url);
    const refreshRes = await refreshPromise;

    if (refreshRes && refreshRes.status() === 429 && attempt < 3) {
      const waitMs = parseRetryAfterMs(refreshRes.headers()['retry-after']);
      await page.waitForTimeout(waitMs);
      continue;
    }

    return;
  }
}

export function seatButtonLocator(page, label) {
  return page.getByRole('button', { name: new RegExp(`^Ghế ${label},`) });
}

export function extractBookingCodeFromUrl(urlString) {
  const url = new URL(urlString);
  return (url.searchParams.get('bookingCode') || '').trim().toUpperCase();
}

function pickValidEdgeSeats(seats) {
  const byRow = new Map();
  for (const seat of seats) {
    if (!byRow.has(seat.rowLabel)) byRow.set(seat.rowLabel, []);
    byRow.get(seat.rowLabel).push(seat);
  }

  for (const rowSeats of byRow.values()) {
    const sorted = [...rowSeats].sort((a, b) => a.colNumber - b.colNumber);
    const runs = [];
    let current = [];

    for (const seat of sorted) {
      const isContiguous =
        current.length === 0 || seat.colNumber === current[current.length - 1].colNumber + 1;
      if (seat.status === 'available' && isContiguous) {
        current.push(seat);
      } else {
        if (current.length > 0) runs.push(current);
        current = seat.status === 'available' ? [seat] : [];
      }
    }
    if (current.length > 0) runs.push(current);

    for (const run of runs) {
      // Chọn mép để không vi phạm quy tắc ghế lẻ E2:
      // length === 1 -> chọn [0]; length === 2 -> chọn [0, 1]; length >= 3 -> chọn [0] (còn >= 2 ghế).
      if (run.length === 1 || run.length >= 3) {
        return [run[0]];
      }
      if (run.length === 2) {
        return [run[0], run[1]];
      }
    }
  }

  return null;
}

/**
 * Tạo mới một đơn đặt vé ở trạng thái `confirmed` thuộc suất chiếu nằm trong phạm vi rạp của Staff,
 * đảm bảo test soát vé có thể chạy lặp lại nhiều lần mà không phụ thuộc mã cố định như DEMO0001.
 */
export async function createConfirmedBookingForStaff(request, { email, password }) {
  const loginRes = await postWithRateLimitRetry(request, `${API_URL}/auth/login`, {
    data: { email, password },
  });
  if (!loginRes.ok()) {
    throw new Error(
      `Đăng nhập Staff qua API thất bại: HTTP ${loginRes.status()} ${await loginRes.text()}`,
    );
  }
  const { accessToken } = await loginRes.json();

  const staffShowtimesRes = await request.get(`${API_URL}/staff/showtimes`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!staffShowtimesRes.ok()) {
    throw new Error(
      `Không tải được danh sách suất chiếu của Staff: HTTP ${staffShowtimesRes.status()}`,
    );
  }
  const staffShowtimes = (await staffShowtimesRes.json()).data ?? [];

  let chosenShowtime = null;
  let chosenSeats = null;
  for (const st of staffShowtimes) {
    const detailRes = await request.get(`${API_URL}/showtimes/${st.id}`);
    if (!detailRes.ok()) continue;
    const detail = (await detailRes.json()).data;
    if (!detail || detail.status !== 'on_sale' || !detail.pricing) continue;

    const seatsRes = await request.get(`${API_URL}/showtimes/${st.id}/seats`);
    if (!seatsRes.ok()) continue;
    const seats = (await seatsRes.json()).data ?? [];
    const picked = pickValidEdgeSeats(seats);
    if (picked) {
      chosenShowtime = detail;
      chosenSeats = picked;
      break;
    }
  }

  if (!chosenShowtime || !chosenSeats) {
    throw new Error(
      'Không tìm thấy suất chiếu on_sale còn ghế trống trong cụm rạp của Staff để tạo vé check-in.',
    );
  }

  const guestSessionRes = await postWithRateLimitRetry(request, `${API_URL}/guest-sessions`);
  if (guestSessionRes.status() !== 201) {
    throw new Error(`Tạo guest session thất bại: HTTP ${guestSessionRes.status()}`);
  }
  const { guestToken } = (await guestSessionRes.json()).data;

  const holdRes = await postWithRateLimitRetry(request, `${API_URL}/seat-holds`, {
    headers: {
      'X-Guest-Token': guestToken,
      'Idempotency-Key': crypto.randomUUID(),
    },
    data: {
      showtimeId: chosenShowtime.id,
      seatIds: chosenSeats.map((seat) => seat.id),
    },
  });
  if (holdRes.status() !== 201) {
    throw new Error(
      `Giữ ghế tạo fixture check-in thất bại: HTTP ${holdRes.status()} ${await holdRes.text()}`,
    );
  }
  const { holdId } = (await holdRes.json()).data;

  const expectedTotalAmount = chosenSeats.reduce(
    (sum, seat) =>
      sum +
      calculateSeatPrice({
        seatType: seat.seatType,
        basePrice: chosenShowtime.pricing.basePrice,
        formatSurcharge: chosenShowtime.pricing.formatSurcharge,
        vipMultiplier: chosenShowtime.pricing.vipMultiplier,
        coupleMultiplier: chosenShowtime.pricing.coupleMultiplier,
      }),
    0,
  );

  const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const guest = {
    fullName: 'Khách Checkin E2E',
    email: `e2e.checkin.${suffix}@example.com`,
    phone: `092${String(Date.now()).slice(-7)}`,
  };

  const bookingRes = await request.post(`${API_URL}/bookings`, {
    headers: {
      'X-Guest-Token': guestToken,
      'Idempotency-Key': crypto.randomUUID(),
    },
    data: {
      holdId,
      guest,
      combos: [],
      expectedTotalAmount,
    },
  });
  if (bookingRes.status() !== 201) {
    throw new Error(
      `Tạo booking fixture check-in thất bại: HTTP ${bookingRes.status()} ${await bookingRes.text()}`,
    );
  }
  const booking = (await bookingRes.json()).data;
  if (!booking.paymentUrl) {
    throw new Error('Booking fixture check-in không nhận được paymentUrl từ Payment Service.');
  }

  const parsedPaymentUrl = new URL(booking.paymentUrl);
  const simulateUrl = `${PAYMENT_URL}${parsedPaymentUrl.pathname}/simulate`;
  const simRes = await request.post(simulateUrl, {
    form: { outcome: 'paid' },
    maxRedirects: 0,
  });
  if (![200, 302].includes(simRes.status())) {
    throw new Error(`Giả lập thanh toán fixture thất bại: HTTP ${simRes.status()}`);
  }

  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const lookupRes = await request.post(`${API_URL}/bookings/lookup`, {
      data: {
        bookingCode: booking.bookingCode,
        contact: guest.email,
      },
    });
    if (lookupRes.ok()) {
      const detail = (await lookupRes.json()).data;
      if (detail?.status === 'confirmed') {
        return {
          bookingId: booking.bookingId,
          bookingCode: booking.bookingCode,
          showtimeId: chosenShowtime.id,
          seatLabels: chosenSeats.map((s) => `${s.rowLabel}${s.colNumber}`),
        };
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }

  throw new Error(
    `Booking fixture ${booking.bookingCode} chưa chuyển sang trạng thái confirmed sau khi thanh toán.`,
  );
}
