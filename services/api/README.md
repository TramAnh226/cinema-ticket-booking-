# @cinema/api (Dịch vụ Lõi)

## Chức năng
Xử lý xác thực/phân quyền (JWT + Refresh token rotation), quản lý cụm rạp/phòng/phim/suất chiếu, giữ ghế & đặt vé, soát vé, thống kê, tài liệu hóa OpenAPI 3.1 và SSR cho trang chia sẻ.

## Endpoints chính (khung nền + lộ trình)
* `GET /health` — Kiểm tra trạng thái dịch vụ (thêm `?db=true` để kiểm tra PostgreSQL)
* `GET /api-docs` & `GET /openapi.json` — Tài liệu Swagger UI / OpenAPI 3.1
* `GET /share/movies/:slug` — Trang chia sẻ SSR
* `/api/v1/auth/*`, `/api/v1/movies/*`, `/api/v1/showtimes/*`, `/api/v1/bookings/*`, `/api/v1/admin/*`, `/api/v1/webhooks/payment`

### Catalog phim và thể loại
* `GET /api/v1/genres` & `GET /api/v1/genres/:id` — Danh sách và chi tiết thể loại (công khai)
* `GET /api/v1/movies`, `GET /api/v1/movies/:id` & `GET /api/v1/movies/by-slug/:slug` — Danh sách và chi tiết phim (công khai)
* `POST /api/v1/genres` & `POST /api/v1/movies` — Tạo thể loại và phim (Admin)
* `PATCH /api/v1/genres/:id` & `PATCH /api/v1/movies/:id` — Cập nhật thể loại và phim (Admin)
* `DELETE /api/v1/genres/:id` & `DELETE /api/v1/movies/:id` — Xóa thể loại và phim (Admin)

Danh sách hỗ trợ `page` (mặc định 1), `pageSize` (mặc định 20, tối đa 100). Danh sách phim hỗ trợ `status` (`coming_soon`, `now_showing`, `ended`, `all`); mặc định không trả phim `ended`. Chi tiết request/response và schema xem `/api-docs`. Migration, seed và tích hợp suất chiếu xem [Catalog database](src/db/README.md).

## Bảng dữ liệu (`cinema_core`)
`users`, `refresh_tokens`, `cinema_staff_assignments`, `cinemas`, `screens`, `seats`, `genres`, `movies`, `movie_genres`, `pricing_rules`, `combos`, `showtimes`, `seat_holds`, `bookings`, `booking_seats`, `booking_combos`, `processed_webhook_events`.

## Cấu trúc thư mục (`src/` theo MVC)
* `routes/` — Ánh xạ URL $\rightarrow$ middleware $\rightarrow$ controller (`api/v1.routes.js`, `share.routes.js`)
* `controllers/` — Xử lý request/response (`system.controller.js`, `share.controller.js`, `api/*.controller.js`)
* `models/` — Truy cập dữ liệu Knex và quy tắc từng thực thể (`system.model.js`, ...)
* `services/` — Nghiệp vụ phối hợp nhiều model hoặc gọi service ngoài
* `middlewares/` — Xác thực JWT/RBAC, validate Zod, bảo mật, xử lý lỗi
* `db/` — Kết nối Knex, migrations và seeds

## Kiểm thử
```bash
npm test --workspace=@cinema/api
npm run test:coverage --workspace=@cinema/api
```

Bộ integration test Catalog sử dụng Vitest + Supertest và PostgreSQL 17 kiểm thử riêng. Thiết lập `CATALOG_TEST_DATABASE_URL` trỏ đến database kiểm thử có tên kết thúc bằng `_test` trước khi chạy:

```bash
npm run test:catalog:db --workspace=@cinema/api
npm run test:coverage:db --workspace=@cinema/api
```

`npm test` không chạy bộ integration test PostgreSQL. CI cần cấu hình database kiểm thử riêng và chạy `test:catalog:db`. Xem [hướng dẫn kiểm thử Catalog](src/db/README.md#kiểm-thử).
