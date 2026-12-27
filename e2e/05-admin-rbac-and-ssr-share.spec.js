import { expect, test } from '@playwright/test';
import {
  API_ORIGIN,
  API_URL,
  assertStackHealthy,
  gotoAuthenticatedPage,
  loginViaUi,
} from './helpers/e2eHelpers.js';

const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL || '';
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || '';

test.describe('Flow 5: Health SOA, OpenAPI Docs, RBAC Guards & SSR Share Page', () => {
  test('xác nhận 3 SOA services healthy, Swagger UI hoạt động, chặn route bảo vệ và render SSR /share/movies/:slug', async ({
    page,
    request,
  }) => {
    await assertStackHealthy(request);

    // 1. OpenAPI Swagger UI công khai trả 200
    const docsRes = await request.get(`${API_ORIGIN}/api-docs/`);
    expect(docsRes.status()).toBe(200);

    // 2. Guest vào /my-bookings và /admin đều bị chuyển hướng về /login và không thấy nội dung quản trị
    await page.goto('/my-bookings');
    await page.waitForURL(/\/login/i);

    await page.goto('/admin');
    await page.waitForURL(/\/login/i);
    await expect(page).toHaveURL(/\/login/i);
    await expect(page.getByRole('navigation', { name: 'Điều hướng quản trị' })).toHaveCount(0);
    await expect(
      page.getByRole('heading', {
        name: /Bảng điều khiển Vận hành & Quản trị|Dashboard thống kê/i,
      }),
    ).toHaveCount(0);

    // 3. Lấy một phim đang chiếu từ API công khai và kiểm tra trang SSR /share/movies/:slug
    const moviesRes = await request.get(`${API_URL}/movies`, {
      params: { status: 'now_showing', pageSize: 5 },
    });
    expect(moviesRes.ok()).toBe(true);
    const movies = (await moviesRes.json()).data ?? [];
    expect(movies.length).toBeGreaterThan(0);

    const movie = movies[0];
    const shareRes = await request.get(`${API_ORIGIN}/share/movies/${encodeURIComponent(movie.slug)}`);
    expect(shareRes.status()).toBe(200);
    expect(shareRes.headers()['content-type'] || '').toContain('text/html');

    const html = await shareRes.text();
    expect(html).toContain('property="og:title"');
    expect(html).toContain('property="og:description"');
    expect(html).toContain(movie.title);

    // 4. Mở trang chi tiết phim trên SPA -> hiển thị khu vực Lịch chiếu
    await page.goto(`/movies/${movie.slug}`);
    await expect(page.getByRole('heading', { name: movie.title })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Lịch chiếu' })).toBeVisible();
  });

  test('Admin truy cập bảng điều khiển quản trị thành công (khi có cấu hình tài khoản Admin)', async ({
    page,
    request,
  }) => {
    test.skip(
      !ADMIN_EMAIL || !ADMIN_PASSWORD,
      'Đặt E2E_ADMIN_EMAIL và E2E_ADMIN_PASSWORD để kiểm thử giao diện quản trị Admin.',
    );

    await assertStackHealthy(request);
    await loginViaUi(page, { email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
    await gotoAuthenticatedPage(page, '/admin');
    await expect(page).toHaveURL(/\/admin/);
    await expect(page.getByRole('navigation', { name: 'Điều hướng quản trị' })).toBeVisible();
  });
});
