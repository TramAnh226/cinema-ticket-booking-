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
* `GET /api/v1/movies/suggest` — Gợi ý tên phim theo từ khóa (công khai, tối đa 10 kết quả)
* `POST /api/v1/genres` & `POST /api/v1/movies` — Tạo thể loại và phim (Admin)
* `PATCH /api/v1/genres/:id` & `PATCH /api/v1/movies/:id` — Cập nhật thể loại và phim (Admin)
* `DELETE /api/v1/genres/:id` & `DELETE /api/v1/movies/:id` — Xóa thể loại và phim (Admin)
* `PUT /api/v1/movies/:id/poster` — Tải lên hoặc thay poster, trả 200 với `data` là phim đã cập nhật.
* `DELETE /api/v1/movies/:id/poster` — Gỡ poster, không gửi body, trả 204 kể cả khi phim chưa có ảnh.

#### Poster phim

Cả hai route cần Bearer token của Admin và dùng chung giới hạn 20 thao tác/phút mỗi Admin.
Tạo phim trước rồi gọi PUT bằng ID đã nhận. Khi thử lại, dùng cùng ID để tránh tạo trùng phim.

- Đặt `CLOUDINARY_URL` trong môi trường của API hoặc `.env` ở gốc repo. Dùng URL do Cloudinary cấp cho cloud `x9plhzeb`. Không đưa khóa vào frontend, log hoặc Git. Để trống nếu chưa dùng upload. Các route poster sẽ trả 503 và CRUD phim vẫn chạy.
- PUT nhận `application/json` tối đa 512 KiB. Trường `image` là Base64 thuần, không có tiền tố data URL. Trường `mimeType` nhận `image/jpeg`, `image/png` hoặc `image/webp`. Ảnh tĩnh tối đa 350 KiB sau giải mã, giới hạn 16 triệu pixel. API kiểm tra nội dung và chuyển sang WebP.
- Ảnh quá lớn trả 413, ảnh không hợp lệ trả 422, lỗi tải lên Cloudinary trả 502. Khi phim đang dùng ảnh Cloudinary, PATCH có `posterUrl` trả 409. Dùng route poster riêng để thay hoặc gỡ ảnh.
- Chạy migration trước khi dùng. Chạy `npm run test:catalog:db -w @cinema/api` với `CATALOG_TEST_DATABASE_URL` trỏ tới PostgreSQL riêng có tên kết thúc bằng `_test`. Bộ test dùng Cloudinary giả lập, không cần khóa thật.

#### Lọc và tìm kiếm

Danh sách hỗ trợ `page` (mặc định 1), `pageSize` (mặc định 20, tối đa 100). Danh sách phim hỗ trợ `status` (`coming_soon`, `now_showing`, `ended`, `all`); mặc định không trả phim `ended`. Lọc bổ sung theo `q` (tên phim hoặc tên gốc, hỗ trợ tiếng Việt có/không dấu), `genreId`, `ageRating`, `sort` (`release_desc`, `release_asc`, `title_asc`, `title_desc`). Gợi ý dùng `q` (2–100 ký tự), `limit` (mặc định 8, tối đa 10), và các bộ lọc `status`, `genreId`, `ageRating`; mặc định bỏ phim `ended`. Bộ lọc rạp, ngày chiếu, định dạng và khung giờ thuộc API suất chiếu. Chi tiết request/response và schema xem `/api-docs`. Migration, seed và tích hợp suất chiếu xem [Catalog database](src/db/README.md).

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

`npm test` chạy bộ test mặc định. Trên mỗi PR vào `main`, CI tự khởi động PostgreSQL 17 riêng và chạy `test:catalog:db`. Khi chạy bộ catalog ở máy local, đặt `CATALOG_TEST_DATABASE_URL` rồi dùng lệnh trên. Xem [hướng dẫn kiểm thử Catalog](src/db/README.md#kiểm-thử).
