# @cinema/api (Dịch vụ Lõi)

## Chức năng

Xử lý xác thực/phân quyền (JWT + Refresh token rotation), quản lý cụm rạp/phòng/phim/suất chiếu, giữ ghế & đặt vé, soát vé, thống kê, tài liệu hóa OpenAPI 3.1 và SSR cho trang chia sẻ.

## Endpoints chính (khung nền + lộ trình)

- `GET /health` — Kiểm tra trạng thái dịch vụ (thêm `?db=true` để kiểm tra PostgreSQL)
- `GET /api-docs` & `GET /openapi.json` — Tài liệu Swagger UI / OpenAPI 3.1
- `GET /share/movies/:slug` — Trang chia sẻ SSR
- `/api/v1/auth/*`, `/api/v1/movies/*`, `/api/v1/showtimes/*`, `/api/v1/bookings/*`, `/api/v1/admin/*`, `/api/v1/webhooks/payment`

### Catalog phim và thể loại

- `GET /api/v1/genres` & `GET /api/v1/genres/:id` — Danh sách và chi tiết thể loại (công khai)
- `GET /api/v1/movies`, `GET /api/v1/movies/:id` & `GET /api/v1/movies/by-slug/:slug` — Danh sách và chi tiết phim (công khai)
- `GET /api/v1/movies/suggest` — Gợi ý tên phim theo từ khóa (công khai, tối đa 10 kết quả)
- `POST /api/v1/genres` & `POST /api/v1/movies` — Tạo thể loại và phim (Admin)
- `PATCH /api/v1/genres/:id` & `PATCH /api/v1/movies/:id` — Cập nhật thể loại và phim (Admin)
- `DELETE /api/v1/genres/:id` & `DELETE /api/v1/movies/:id` — Xóa thể loại và phim (Admin)
- `PUT /api/v1/movies/:id/poster` — Tải lên hoặc thay poster, trả 200 với `data` là phim đã cập nhật.
- `DELETE /api/v1/movies/:id/poster` — Gỡ poster, không gửi body, trả 204 kể cả khi phim chưa có ảnh.

#### Poster phim

Cả hai route cần Bearer token của Admin và dùng chung giới hạn 20 thao tác/phút mỗi Admin.
Tạo phim trước rồi gọi PUT bằng ID đã nhận. Khi thử lại, dùng cùng ID để tránh tạo trùng phim.

- Đặt `CLOUDINARY_URL` trong môi trường của API hoặc `.env` ở gốc repo. Dùng URL do Cloudinary cấp cho cloud `x9plhzeb`. Không đưa khóa vào frontend, log hoặc Git. Để trống nếu chưa dùng upload. Các route poster sẽ trả 503 và CRUD phim vẫn chạy.
- PUT nhận `application/json` tối đa 512 KiB. Trường `image` là Base64 thuần, không có tiền tố data URL. Trường `mimeType` nhận `image/jpeg`, `image/png` hoặc `image/webp`. Ảnh tĩnh tối đa 350 KiB sau giải mã, giới hạn 16 triệu pixel. API kiểm tra nội dung và chuyển sang WebP.
- Ảnh quá lớn trả 413, ảnh không hợp lệ trả 422, lỗi tải lên Cloudinary trả 502. Khi phim đang dùng ảnh Cloudinary, PATCH có `posterUrl` trả 409. Dùng route poster riêng để thay hoặc gỡ ảnh.
- Chạy migration trước khi dùng. Chạy `npm run test:catalog:db -w @cinema/api` với `CATALOG_TEST_DATABASE_URL` trỏ tới PostgreSQL riêng có tên kết thúc bằng `_test`. Bộ test dùng Cloudinary giả lập, không cần khóa thật.

#### Lọc và tìm kiếm

Danh sách hỗ trợ `page` (mặc định 1), `pageSize` (mặc định 20, tối đa 100). Danh sách phim hỗ trợ `status` (`coming_soon`, `now_showing`, `ended`, `all`); mặc định không trả phim `ended`. Lọc bổ sung theo `q` (tên phim hoặc tên gốc, hỗ trợ tiếng Việt có/không dấu), `genreId`, `ageRating`, `sort` (`release_desc`, `release_asc`, `title_asc`, `title_desc`). Gợi ý dùng `q` (2–100 ký tự), `limit` (mặc định 8, tối đa 10), và các bộ lọc `status`, `genreId`, `ageRating`; mặc định bỏ phim `ended`. Bộ lọc rạp, ngày chiếu, định dạng và khung giờ thuộc API suất chiếu. Chi tiết request/response và schema xem `/api-docs`. Migration, seed và tích hợp suất chiếu xem [Catalog database](src/db/README.md).

### Giữ và nhả ghế

Mỗi Customer hoặc Guest có tối đa một lượt giữ còn hiệu lực. Một lượt giữ kéo dài 10 phút và gồm 1–8 ghế khác nhau của cùng suất đang mở bán. Nếu có ghế không hợp lệ, đã bị giữ, đã đặt hoặc lựa chọn tạo ghế lẻ, hệ thống từ chối cả nhóm.

| Endpoint                            | Kết quả thành công                                                 | Giới hạn mặc định mỗi phút            | Biến cấu hình                       |
| ----------------------------------- | ------------------------------------------------------------------ | ------------------------------------- | ----------------------------------- |
| `POST /api/v1/seat-holds`           | `201` kèm `Location` và thông tin lượt giữ                         | 10 theo IP và 10 theo chủ             | `SEAT_HOLD_RATE_LIMIT_MAX`          |
| `GET /api/v1/seat-holds/active`     | `200` với lượt hiện tại hoặc `{"data": null}`                      | 240 theo IP, tách khỏi giới hạn chung | `SEAT_POLLING_RATE_LIMIT_MAX`       |
| `DELETE /api/v1/seat-holds/{id}`    | `204` không có body, nhả toàn bộ ghế                               | 20 theo IP và 20 theo chủ             | `SEAT_HOLD_RELEASE_RATE_LIMIT_MAX`  |
| `PUT /api/v1/seat-holds/{id}/owner` | `200`, chuyển lượt Guest sang Customer, giữ nguyên ghế và thời hạn | 10 theo Customer, độc lập với POST    | `SEAT_HOLD_TRANSFER_RATE_LIMIT_MAX` |

**Thử trên Swagger UI** tại `/api-docs`, mục **Seat Hold**.

1. Customer dùng JWT qua `bearerAuth`. Guest gọi `POST /api/v1/guest-sessions` và nhập `data.guestToken` vào `guestToken` trong **Authorize** để gửi `X-Guest-Token`. Chỉ bật Guest khi thử luồng Guest vì server ưu tiên JWT và từ chối JWT sai.
2. Chọn suất chưa bắt đầu, lấy ID ghế trống từ `GET /api/v1/showtimes/{showtimeId}/seats`. Gửi POST với `Idempotency-Key` là UUID mới. Thay các UUID mẫu bên dưới bằng ID thực tế.

```json
{
  "showtimeId": "b1254d8e-4433-45f8-aaa8-d52a91ff1001",
  "seatIds": ["e085c962-424a-41a8-8ee8-3d984f17c101", "e085c962-424a-41a8-8ee8-3d984f17c102"]
}
```

3. Đối chiếu `data.holdId`, `seatIds` theo hàng và cột, `expiresAt` UTC với GET active. Khi Guest đăng nhập, bật cả JWT Customer và token Guest của lượt giữ rồi gửi PUT với `id = holdId`. Có thể gửi lại PUT khi lượt còn hạn. Nếu Customer đã có lượt khác, `409 ACTIVE_HOLD_EXISTS` giữ nguyên cả hai lượt.
4. Dùng đúng chủ để DELETE rồi kiểm tra GET active trả `data: null`. Với POST gặp `ACTIVE_HOLD_EXISTS`, chỉ nhả lượt cũ sau khi khách đồng ý. Tải lại ghế và dùng khóa mới cho lần chọn mới.

**Thử lại POST.** Gửi cùng khóa, cùng chủ và cùng body, kể cả thứ tự mảng ghế. UUID được chuẩn hóa về chữ thường. Kết quả được lưu mặc định 24 giờ, gồm cả lỗi nghiệp vụ 409/422. Phát lại kết quả cũ không gia hạn hay khôi phục ghế. Dùng GET active để kiểm tra trạng thái hiện tại. Cùng khóa nhưng đổi body trả `422 IDEMPOTENCY_KEY_REUSED`. Khi gặp `409 REQUEST_IN_PROGRESS`, thử lại sau với cùng khóa.

Guest còn dưới 10 phút vẫn có thể nhận lại kết quả cũ và nhả ghế. Tạo lượt mới cần token còn ít nhất 10 phút. Token đã hết hạn trả `401 GUEST_TOKEN_EXPIRED` ngay cả khi thử lại. Body sai schema bị từ chối trước khi chiếm khóa.

**Giới hạn tần suất.** POST, DELETE và PUT còn chịu giới hạn chung theo IP. Khi nhận `429 RATE_LIMITED`, chờ số giây trong `Retry-After`. Xem [hợp đồng V22](../../docs/HOLD-CHECKOUT-API-CONTRACT.md) để đối chiếu luồng Checkout.

## Bảng dữ liệu (`cinema_core`)

`users`, `refresh_tokens`, `cinema_staff_assignments`, `password_reset_tokens`, `cinemas`, `screens`, `seats`, `genres`, `movies`, `movie_genres`, `pricing_rules`, `combos`, `showtimes`, `guest_sessions`, `idempotency_keys`, `seat_holds`, `seat_hold_items`, `bookings`, `booking_seats`, `booking_combos`, `processed_webhook_events`.

## Cấu trúc thư mục (`src/` theo MVC)

- `routes/` — Ánh xạ URL → middleware → controller (`api/v1.routes.js`, `share.routes.js`)
- `controllers/` — Xử lý request/response (`system.controller.js`, `share.controller.js`, `api/*.controller.js`)
- `models/` — Truy cập dữ liệu Knex và quy tắc từng thực thể (`system.model.js`, ...)
- `services/` — Nghiệp vụ phối hợp nhiều model hoặc gọi service ngoài
- `middlewares/` — Xác thực JWT/RBAC, validate Zod, bảo mật, xử lý lỗi
- `db/` — Kết nối Knex, migrations và seeds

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

### Kiểm thử Seat Hold

Đặt `SEAT_HOLD_TEST_DATABASE_URL` trong môi trường chạy lệnh, trỏ tới PostgreSQL 17 riêng có tên database kết thúc bằng `_test`. Tài khoản test cần quyền tạo schema. Từ thư mục gốc của repo, chạy lệnh sau.

```bash
npm run test:seat-hold:db --workspace=@cinema/api
```

Lệnh trên cũng được CI sử dụng. Hai suite [service](test/seat-hold.integration.js) và [HTTP qua Supertest](test/seat-hold-http.integration.js) tự tạo schema, chạy migration và dọn schema riêng. Các test kiểm tra tranh chấp ghế, rollback, quyền sở hữu, thời hạn Guest và việc gửi lại yêu cầu. Bộ test mặc định của API kiểm tra riêng [giới hạn chuyển chủ](test/seat-hold-rate-limit.test.js).

Sau khi thay đổi đặc tả, chạy `npm run openapi:export` rồi `npm run openapi:lint` từ thư mục gốc. Chỉnh [nguồn Zod](src/openapi/seat-hold.js) và xuất lại `openapi/openapi.json`.
