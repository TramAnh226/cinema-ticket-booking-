# @cinema/api (Dịch vụ Lõi)

## Chức năng
Xử lý xác thực/phân quyền (JWT + Refresh token rotation), quản lý cụm rạp/phòng/phim/suất chiếu, giữ ghế & đặt vé, soát vé, thống kê, tài liệu hóa OpenAPI 3.1 và SSR cho trang chia sẻ.

## Endpoints chính (khung nền + lộ trình)
* `GET /health` — Kiểm tra trạng thái dịch vụ (thêm `?db=true` để kiểm tra PostgreSQL)
* `GET /api-docs` & `GET /openapi.json` — Tài liệu Swagger UI / OpenAPI 3.1
* `GET /share/movies/:slug` — Trang chia sẻ SSR
* `/api/v1/auth/*`, `/api/v1/movies/*`, `/api/v1/showtimes/*`, `/api/v1/bookings/*`, `/api/v1/admin/*`, `/api/v1/webhooks/payment`

## Bảng dữ liệu (`cinema_core`)
`users`, `refresh_tokens`, `cinema_staff_assignments`, `cinemas`, `screens`, `seats`, `genres`, `movies`, `movie_genres`, `pricing_rules`, `combos`, `showtimes`, `seat_holds`, `bookings`, `booking_seats`, `booking_combos`, `processed_webhook_events`.

## Kiểm thử
```bash
npm test --workspace=@cinema/api
npm run test:coverage --workspace=@cinema/api
```
