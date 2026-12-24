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

export async function assertStackHealthy(request) {
  const checks = [
    ['Core API', `${API_ORIGIN}/health`],
    ['Payment Service', `${PAYMENT_URL}/health`],
    ['Notification Service', `${NOTIFICATION_URL}/health`],
  ];

  for (const [name, url] of checks) {
    const res = await request.get(url);
    if (!res.ok()) {
      throw new Error(`${name} is not healthy at ${url} (HTTP ${res.status()})`);
    }
  }
}

/**
 * Tìm một suất chiếu `on_sale` còn đủ ghế trống liên tiếp ở đầu dãy (tránh lỗi ghế lẻ E2)
 * và cách hiện tại tối thiểu `minHoursAhead` giờ (đảm bảo kiểm thử được hủy vé >= 2h).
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
            showtime,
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
    'Không tìm thấy suất chiếu on_sale phù hợp trong 10 ngày tới. Hãy đảm bảo đã chạy seed dữ liệu mẫu.',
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

export async function registerAndVerifyCustomer(request, overrides = {}) {
  const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const customer = {
    fullName: overrides.fullName || 'Khách E2E Test',
    email: overrides.email || `e2e.customer.${suffix}@example.com`,
    phone: overrides.phone || `090${String(Date.now()).slice(-7)}`,
    password: overrides.password || 'CinemaE2E2026',
  };

  const regRes = await request.post(`${API_URL}/auth/register`, {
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

  const verifyRes = await request.post(`${API_URL}/auth/verify-email`, {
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
  await page.getByRole('button', { name: /^Đăng nhập$/i }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
}

export function seatButtonLocator(page, label) {
  return page.getByRole('button', { name: new RegExp(`^Ghế ${label},`) });
}

export function extractBookingCodeFromUrl(urlString) {
  const url = new URL(urlString);
  return (url.searchParams.get('bookingCode') || '').trim().toUpperCase();
}
