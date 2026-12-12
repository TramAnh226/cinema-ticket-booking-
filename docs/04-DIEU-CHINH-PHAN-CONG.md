# Kế hoạch phân công điều chỉnh — Nhóm 5 thành viên (13/12 – 24/12/2026)

> **Bối cảnh:** Hôm nay là 12/12/2026, deadline nộp đồ án là 24/12/2026. Tuần 1 đã hoàn thành. Nội dung công việc Tuần 2, 3, 4 của từng thành viên được **giữ nguyên**, chỉ chuyển từ kế hoạch 3 tuần thành kế hoạch chạy song song trong khoảng 12 ngày, kèm các điều chỉnh để giảm rủi ro tích hợp và dồn việc cuối kỳ.

## 0. Quy ước vai trò & quy trình Git

- **Trâm Anh (Leader):** điều phối tiến độ, kiến trúc tổng thể, bảo mật lõi, tích hợp liên dịch vụ, tổng hợp báo cáo.
- **Hoàng Nhi (PR Maintainer chính):** review cuối, kiểm tra CI (`lint`, `test`, `openapi:lint`, `build`) xanh, xử lý conflict và merge PR vào `main`.
- **Trọng Hiếu (PR Co-Reviewer):** kiểm chéo logic nghiệp vụ, test case, quy ước code trước khi Hoàng Nhi duyệt cuối (PR của Trọng Hiếu do Hoàng Nhi hoặc Trâm Anh kiểm chéo).
- **Phân hệ dọc (Vertical Slice):** cả 5 thành viên tự làm cả Backend (migration, Express API, OpenAPI, Supertest) lẫn Frontend (React UI, state, RTL/E2E test) cho phân hệ của mình.
- **Quy ước nhánh:** `<feat|fix|test|docs|chore>/<prefix>-<ten-task>`.
- **Quy ước PR mới:** mở PR sớm và chia nhỏ (BE một PR, FE một PR nếu cần). **PR đầu tiên của mỗi người mở chậm nhất 15/12.** Review diễn ra liên tục, không dồn đến cuối.

## 1. Nguyên tắc phân chia lại

- Tuần 1 đã hoàn thành, không phân công lại.
- Không thêm, xóa hoặc thay đổi nội dung công việc của bất kỳ thành viên nào.
- Backend và Frontend tiếp tục triển khai song song.
- Hoàn thành tính năng trước, sau đó tập trung kiểm thử, tích hợp, triển khai.
- **Mục tiêu nộp xong tối 23/12**; ngày 24/12 là ngày dự phòng và kiểm tra cuối.

## Quy ước API chung (chốt 13–14/12)

Cả nhóm dùng một bộ quy ước API thống nhất, bám slide tuần 7, 9, 10, 11 và hạn chế sửa code đã có. Trâm Anh phụ trách middleware, `apiClient` và cấu hình chung; mỗi người cập nhật schema, DTO, frontend, OpenAPI và test của module mình nếu bị ảnh hưởng.

| Hạng mục | Quy ước |
| :-- | :-- |
| Đặt tên | JSON request/response và query params dùng camelCase; CSDL snake\_case; endpoint kebab-case; ID tài nguyên là UUID dạng chuỗi; enum giữ theo DB (ví dụ `on_sale`). |
| Thời gian và tiền | Thời gian ISO 8601 UTC; tiền là số nguyên VNĐ. |
| URL và DTO | Prefix `/api/v1`, endpoint dùng danh từ số nhiều; DTO chỉ trả trường công khai; OpenAPI luôn khớp code. |
| Response thành công | Một tài nguyên hoặc danh sách không phân trang: `{ data }`. Danh sách phân trang: `{ data, pagination }` gồm `page`, `pageSize` (≤ 100), `total`, `totalPages`. |
| Response lỗi | Giữ `{ error: { code, message, details?, requestId } }`; lỗi validation trả `details.fieldErrors` để frontend hiển thị dưới từng ô nhập. |
| HTTP status | 400: JSON sai cú pháp, params/query không hợp lệ. 422: body đọc được nhưng sai schema hoặc vi phạm quy tắc dữ liệu. 409: xung đột trạng thái. POST tạo tài nguyên: 201 + `Location`. DELETE thành công: 204, không body. Rate limit: 429 + `Retry-After`. |
| `Idempotency-Key` | Áp dụng cho giữ ghế, tạo booking, tạo phiên thanh toán. Mỗi thao tác mới dùng một UUID, retry dùng lại key cũ. Thiếu key ở route bắt buộc: 400. Cùng key, cùng body: trả lại status và response đã lưu. Cùng key, khác body: 422. Cùng key đang xử lý: 409. Lưu key 24 giờ, khoá = chủ sở hữu + thao tác API + key, kể cả Guest. TTL key 24 giờ độc lập với TTL giữ ghế 10 phút; retry không gia hạn hay khôi phục hold đã hết hạn. |
| Liên dịch vụ | Webhook và notification giữ hợp đồng riêng (object trực tiếp, không bọc `data`), dùng chung định dạng lỗi ở trên; webhook chống trùng bằng `eventId`. *Đã thống nhất; ghi rõ các ngoại lệ trong OpenAPI.* |

**Đã thống nhất:**

- Hợp đồng liên dịch vụ (Auth, Payment, Webhook, Notification) giữ riêng, trả object trực tiếp, dùng chung định dạng lỗi; ghi rõ ngoại lệ trong OpenAPI.
- Idempotency: Core API dùng một middleware chung cho giữ ghế và Booking; `services/payment` tự triển khai theo cùng quy tắc. Khoá là chủ sở hữu + thao tác API + key; TTL key 24 giờ độc lập với TTL giữ ghế.
- Guest token: backend cấp qua endpoint riêng trước khi giữ ghế (`POST /api/v1/guest-sessions`, không cần xác thực, rate limit theo IP), TTL 30 phút. Frontend gửi qua header `X-Guest-Token` và giữ trong bộ nhớ, không dùng `localStorage`; backend chỉ lưu hash, không ghi log token gốc. Chỉ tạo hold mới khi token còn tối thiểu 10 phút, nếu không trả 401 `GUEST_TOKEN_EXPIRED` để frontend xin token mới.
- Xác định chủ sở hữu: Customer dùng `userId` từ JWT, Guest dùng token; có cả hai thì JWT được ưu tiên; JWT không hợp lệ trả 401, không hạ thành Guest.
- Mất hoặc hết hạn phiên (F5): thông báo cho khách và cho chọn lại ghế; hold cũ tự hết hạn theo TTL, không gia hạn.
- Chống giữ ghế ảo: rate limit theo IP và chủ sở hữu khi cấp token và giữ ghế; tối đa 8 seatId mỗi lượt; TTL hold 10 phút; tối đa một hold còn hiệu lực cho mỗi chủ sở hữu.
- Tra cứu vé của Guest sau thanh toán tách khỏi Guest token, dùng mã đặt chỗ và thông tin xác thực riêng.

**Còn cần chốt trước hết 14/12:**

- [ ] Anh Thư gửi bản nháp hợp đồng giữ ghế và Hold → Booking để cả nhóm ghim.
- [ ] Guest đăng nhập giữa Checkout: chuyển chủ sở hữu hold sang `userId` trong một thao tác ở backend (đề xuất) hay nhả hold cũ rồi giữ lại.
- [ ] Quy tắc một hold mỗi chủ sở hữu khi đổi suất chiếu hoặc chọn lại ghế: trả 409 để frontend nhả trước (đề xuất) hay tự nhả hold cũ.
- [ ] Trọng Hiếu: cách lưu chủ sở hữu hold trong migration; Booking nhận `holdId` và kiểm tra quyền sở hữu, hạn, suất chiếu, danh sách ghế; `Idempotency-Key` cho `POST /bookings`; thông tin xác thực bổ sung, mã lỗi và che PII khi tra cứu vé; trạng thái booking và hàm cập nhật dùng chung.
- [ ] Thảo Nguyên: idempotency của Payment (chủ sở hữu key ở service payment, retry trả lại đúng status ban đầu, khác body 422, đang xử lý 409); webhook, notification, `eventId`, nội dung mã QR.
- [ ] Nguyên và Hiếu: chốt endpoint và tên trường payment (`bookingRef` hay `bookingId`, `sessionId`) rồi đối chiếu code đang có.
- [ ] Trâm Anh: xác nhận cấu trúc response Auth hiện tại; chốt header, body, cơ chế ký webhook và notification với Nguyên.
- [ ] CORS cho phép `Idempotency-Key` và `X-Guest-Token`.
- [ ] Sửa `validateBody` trả 422 và `errorHandler` xử lý JSON sai cú pháp (trả 400, không để 500).
- [ ] Xác nhận với đề là không bắt buộc Problem Details (RFC 9457).

### Đối chiếu với code trên `main` (13/12)

Kết quả đọc code Tuần 1 trên `main`. Main chưa có migration và code cho seat-holds, bookings, webhook; phần của Hiếu và Nguyên chỉ đối chiếu được với khung hiện có.

| Hạng mục | Hiện trạng trên main | Việc cần làm | Người |
| :-- | :-- | :-- | :-- |
| JSON sai cú pháp | `errorHandler` không nhận `entity.parse.failed`, đang trả 500 | Thêm nhánh trả 400 `MALFORMED_JSON` | Trâm Anh |
| Validation body | `validateBody` trả 400; `details` đã là `fieldErrors` (zod `flatten()`) | Đổi `validateBody` sang 422; `validateParams` và `validateQuery` giữ 400 | Trâm Anh |
| CORS | `allowedHeaders` thiếu `Idempotency-Key`, `X-Guest-Token`; chưa có `exposedHeaders` | Thêm hai header; expose `Location`, `Retry-After`, `x-request-id` | Trâm Anh |
| Log | `redact` chưa ẩn `x-guest-token` | Thêm `req.headers["x-guest-token"]` | Trâm Anh |
| Rate limit | Limiter toàn cục trả `TOO_MANY_REQUESTS`, limiter auth trả `RATE_LIMITED`, đều thiếu `requestId`; toàn cục 120 request mỗi phút mỗi IP | Thống nhất `RATE_LIMITED` qua `errorHandler`; cấu hình riêng cho môi trường test và load test (Playwright, autocannon) và cho endpoint polling ghế | Trâm Anh |
| IP phía sau proxy | Chưa đặt `trust proxy` | Đặt trước khi deploy, nếu không rate limit theo IP sai | Trâm Anh, Hoàng Nhi |
| Xác thực | `authenticate` bắt buộc JWT | Thêm middleware nhận JWT hoặc Guest token, và middleware bắt buộc cả hai cho `PUT /seat-holds/:id/owner` | Trâm Anh |
| `apiClient` | Mọi 401 đều gọi refresh; chưa gắn `X-Guest-Token` | Gắn `X-Guest-Token`; không refresh khi gặp `GUEST_TOKEN_*`; giữ đúng `Idempotency-Key` khi retry | Trâm Anh |
| Phân quyền theo rạp | `scopeToCinema` trả 404 khi sai rạp; `cinemaIds` nằm trong JWT nên đổi gán rạp có hiệu lực sau tối đa 15 phút | Ghi vào OpenAPI; Soát vé dùng đúng hành vi này | Thảo Nguyên, Trâm Anh |
| Notification | Core gọi `POST /api/v1/notifications/send` bằng service token EdDSA 60 giây, body `{ template, to, data }`, timeout 5 giây, không retry; service mới là khung trả 202 | Thêm hàm gửi vé và gửi email hủy theo cùng cơ chế; chốt template | Trâm Anh, Thảo Nguyên |
| Webhook | `hmac.js` ký chuỗi `timestamp.eventId.rawBody` (hex), timestamp mili giây; `express.json` toàn cục chạy trước route | Route webhook dùng `express.raw` đặt trước `express.json`; chốt tên header | Trâm Anh, Thảo Nguyên |
| Payment | `POST /api/v1/payments/sessions` (header `x-api-key`) trả `sessionId`, `bookingRef` | Chốt `bookingRef` là `bookingId` (UUID); `bookingCode` chỉ để hiển thị | Thảo Nguyên, Trọng Hiếu |
| Trạng thái booking | `shared`: `pending_payment`, `confirmed`, `checked_in`, `cancelled`, `expired` | Mọi tài liệu và code dùng đúng tên này | Cả nhóm |
| Schema Guest và tra cứu | `guestCheckoutInfoSchema` bắt buộc `phone`; `bookingLookupSchema` dùng `bookingCode` (`^[A-Z0-9]{8,16}$`) và `contact` | Hiếu và Thư chốt `phone` bắt buộc hay tùy chọn; mã mẫu không dùng dấu gạch ngang | Trọng Hiếu, Anh Thư |

## 2. Lịch trình tổng thể mới

| Thời gian | Giai đoạn | Nội dung chính |
| :-- | :-- | :-- |
| 13/12 – 14/12 | Chuẩn bị tích hợp | Chốt hợp đồng API (request/response) giữa các phần phụ thuộc, dùng mock tạm; seed dữ liệu tối thiểu (rạp, phim, suất chiếu, tài khoản demo). |
| 13/12 – 17/12 | Giai đoạn 1: Hoàn thiện 5 luồng nghiệp vụ | Đặt vé, Guest Checkout; giữ ghế, thanh toán, webhook; soát vé, QR, SSR; quản lý suất chiếu và User. |
| 18/12 – 20/12 | Giai đoạn 2: Kiểm thử, bảo mật, tối ưu | Integration, Unit, RTL, Playwright; ma trận bảo mật; OpenAPI, coverage; Dashboard thống kê, hiệu năng; deploy thử Cloud (18–19/12). |
| 21/12 – 22/12 | Giai đoạn 3: Hoàn thiện, triển khai, báo cáo | Deploy Cloud chính thức, Docker Compose; hồi quy; screenshots; quay demo; viết báo cáo. Đóng băng code tối 22/12. |
| 23/12 | Chốt và nộp | Chốt PDF, ghép Video Demo, nộp bài. |
| 24/12 | Dự phòng | Kiểm tra cuối, xử lý sự cố nộp bài nếu có. |

## 3. Mốc kiểm soát chung của nhóm

| Ngày | Yêu cầu bắt buộc |
| :-- | :-- |
| 14/12 | Chốt hợp đồng API giữa các phần phụ thuộc; có seed dữ liệu tối thiểu trên `main`. |
| 15/12 | Mỗi người đã mở ít nhất một PR; bắt đầu review liên tục. |
| 17/12 | Hoàn thành tính năng chính của cả 5 thành viên; tất cả PR tính năng đã được tạo. |
| 18/12 | Review xong và merge vào `main`; có bản tích hợp, bắt đầu kiểm thử chung; deploy thử Cloud (18–19/12). |
| 20/12 | Hoàn thành kiểm thử, bảo mật, OpenAPI, tối ưu hiệu năng; có seed đầy đủ; chạy xong autocannon. |
| 21/12 | Deploy Cloud chính thức, kiểm tra Docker Compose; bắt đầu chụp screenshots, quay demo, viết báo cáo. |
| 22/12 | Hồi quy 5 luồng; hoàn thiện screenshots, demo; **đóng băng code tối 22/12**. |
| 23/12 | Merge PR cuối (chỉ sửa lỗi nghiêm trọng), chốt PDF, ghép Video Demo, **nộp bài**. |
| 24/12 | Ngày dự phòng, kiểm tra sản phẩm cuối. |

## 4. Deadline chi tiết cho từng thành viên

Các mốc là hạn hoàn thành và tạo PR, không phải thời điểm bắt đầu. Việc phụ thuộc code của người khác cần phối hợp sớm.

### Trâm Anh — Leader

| Deadline | Công việc cần hoàn thành |
| :-- | :-- |
| 17/12 | Webhook HMAC (`POST /api/v1/webhooks/payment`: verify HMAC, timestamp ≤ 5 phút, idempotency `event_id`); gọi `services/notification` bằng Ed25519 gửi vé QR và email hủy vé; API Quên/Đổi mật khẩu (thu hồi token family); Admin quản lý User và gán rạp Staff/Manager; FE Hồ sơ cá nhân, Quên/Đổi mật khẩu, Admin quản lý User/Phân quyền. *Gợi ý: làm trước các việc độc lập (Quên/Đổi mật khẩu, Admin User), làm webhook sau khi Booking của Trọng Hiếu chạy được.* |
| 20/12 | Thực thi và lập biên bản 9 hạng mục bảo mật mục 3.1; bổ sung Integration tests bảo mật vào Vitest/Supertest. |
| 22–23/12 | Điều phối kiểm thử hồi quy 5 luồng trên Cloud (22/12); biên tập Báo cáo PDF hoàn chỉnh đủ 7 mục theo 4.1 (bắt đầu viết từ 21/12, chừa chỗ cho số liệu, 23/12 chỉ điền và rà soát); kiểm tra README gốc và README từng service/module. |

PR: `feat/tramanh-webhook-ed25519-users`, `test/tramanh-security-audit`, `docs/tramanh-report-final`

*Theo Quy ước API chung (chốt 14/12):* phụ trách middleware dùng chung (`validateBody` trả 422, `errorHandler` xử lý JSON sai cú pháp trả 400, không để lọt 500), `apiClient`, CORS cho phép `Idempotency-Key`, middleware `Idempotency-Key` dùng chung trong Core API; webhook và notification dùng camelCase, 422 cho sai schema.

*Bổ sung theo phương án Guest token:* cấp và xác thực Guest token (`X-Guest-Token`), middleware xác thực dùng chung nhận JWT hoặc Guest token. Làm phần chung (Guest token, idempotency, `errorHandler`) trong 13–15/12 để Anh Thư và Trọng Hiếu tích hợp sớm, webhook làm sau.

### Hoàng Nhi — PR Maintainer chính

| Deadline | Công việc cần hoàn thành |
| :-- | :-- |
| 17/12 | API và UI Admin/Manager quản lý Bảng giá, Combo, thiết kế lưới ghế Phòng chiếu và Vận hành Suất chiếu; component `DataTable` tái sử dụng. Review PR liên tục từ 15/12. |
| 18/12 | Review cuối và merge toàn bộ PR Tuần 2 vào `main` để có bản tích hợp. |
| 18–19/12 | Deploy thử Cloud bản đã tích hợp để phát hiện sớm lỗi biến môi trường, CORS, cookie refresh token, kiểm tra `Origin` khác domain, PostgreSQL, cold start. |
| 20/12 | Rà soát OpenAPI 3.1 khớp 100% mã nguồn; Integration tests cho cụm API Rạp/Phòng/Bảng giá/Combo/Suất chiếu và RTL Component test cho `DataTable`. |
| 22–23/12 | Review và merge PR cuối, đóng băng bản phát hành trên `main` (tối 22/12); triển khai Cloud chính thức (Vercel cho SPA; Render hoặc DigitalOcean cho 3 Express services + PostgreSQL + Swagger UI công khai); kiểm tra `docker compose up` trên máy sạch tự tạo DB và nạp dữ liệu mẫu. |

PR: `feat/hoangnhi-admin-showtime-ops`, `test/hoangnhi-openapi-integration`, `chore/hoangnhi-cloud-deploy`

*Theo Quy ước API chung:* rà soát CRUD và OpenAPI khớp `{ data }` / `{ data, pagination }`, camelCase, 422 cho sai schema; kiểm tra Seed và cấu trúc dữ liệu Rạp/Phòng/Suất chiếu theo quy ước đặt tên.

### Anh Thư — Phim, Tìm kiếm, Giữ ghế và Checkout

| Deadline | Công việc cần hoàn thành |
| :-- | :-- |
| 17/12 | API Giữ ghế (`POST /seat-holds`, `DELETE /seat-holds/:id`) dùng transaction + `SELECT ... FOR UPDATE` chống giữ trùng, kiểm tra quy tắc ghế lẻ phía server, chống giữ ghế ảo (TTL + rate limit + giới hạn ghế); FE `SeatMap`, polling đồng bộ liên tục, phím tắt; Checkout Flux (`BookingContext` + `useReducer`); Admin CRUD Phim/Thể loại. Phối hợp sớm với Trọng Hiếu về Seat Hold và Booking. |
| 20/12 | Unit test (Vitest ≥ 8 cases) cho quy tắc ghế lẻ, tính giá, `bookingReducer` (viết song song khi code, không đợi 18/12); Supertest cho API Phim/Tìm kiếm/Giữ ghế; RTL Component test cho `SeatMap` và Form; tối ưu bundle đầu ≤ 250 KB gzip, `React.lazy`, ảnh poster lazy loading tránh CLS, WCAG AA, responsive 360/768/1280px; đo Lighthouse Desktop ≥ 80. |
| 21–23/12 | Chụp ảnh màn hình Desktop và Mobile cho tất cả chức năng đưa vào báo cáo (21–22/12 trên bản đã tích hợp); kiểm tra định dạng `Intl` (VNĐ, `Asia/Ho_Chi_Minh`) và thông báo lỗi tiếng Việt; quay Demo Video cho luồng Tìm kiếm, Đặt vé Customer và Guest Checkout + Responsive. Có thể hỗ trợ Thảo Nguyên ghép video sau khi quay xong phần của mình. |

PR: `feat/anhthu-seat-hold-checkout`, `test/anhthu-seat-rtl-lighthouse`, `docs/anhthu-screenshots-demo`

*Theo Quy ước API chung:* `POST /seat-holds` yêu cầu `Idempotency-Key`; response camelCase (`holdId`, `showtimeId`, `seatIds`, `expiresAt`); lỗi trả đúng 409/422/429.

*Bổ sung theo phương án Guest token:* tích hợp middleware idempotency và Guest token vào API giữ/nhả ghế và frontend Checkout (gửi `X-Guest-Token` cho Guest); retry không gia hạn hold đã hết hạn.

### Trọng Hiếu — Đặt vé, Tra cứu và E2E

| Deadline | Công việc cần hoàn thành |
| :-- | :-- |
| 17/12 | API Tạo Booking (`POST /bookings` cho Customer & Guest, gọi `services/payment` bằng API Key); API Tra cứu vé (che PII, `Cache-Control: no-store`); API Hủy vé theo chính sách; API Lịch sử đặt vé; FE Trang Tra cứu & Hủy vé (Guest/Customer), Trang Lịch sử đặt vé và Xem vé QR. Kiểm chéo PR của các thành viên từ 15/12 để chia tải cho Hoàng Nhi. |
| 18/12 | Hoàn tất kiểm chéo PR Tuần 2 trước khi Hoàng Nhi merge. |
| 20/12 | Integration tests (Supertest) cho API Booking/Lookup/Cancel, đảm bảo coverage `services/api` ≥ 60%; dựng bộ Playwright E2E chạy trên `docker compose up` phủ 5 luồng nghiệp vụ chính; chạy Load test `autocannon` cho API lịch chiếu và API trạng thái ghế ngay khi có bản tích hợp (bằng `docker compose` local, xong chậm nhất 21/12). |
| 22–23/12 | Xuất biểu đồ/số liệu autocannon vào báo cáo; chạy lại Playwright E2E xác nhận bản release cuối; quay Demo Video cho luồng Thiết lập hệ thống và Vận hành suất chiếu. |

PR: `feat/tronghieu-booking-lookup-cancel`, `test/tronghieu-unit-playwright-e2e`, `test/tronghieu-autocannon-loadtest`

*Theo Quy ước API chung:* `POST /bookings` yêu cầu `Idempotency-Key` (kể cả Guest) và truyền key khi tạo phiên thanh toán; đổi response lịch chiếu và trạng thái ghế từ snake\_case sang camelCase; POST tạo tài nguyên trả 201 + `Location`.

*Bổ sung theo phương án Guest token:* lưu chủ sở hữu hold (userId hoặc hash Guest token) trong migration và kiểm tra quyền sở hữu hold khi tạo Booking.

### Thảo Nguyên — SOA Services, Soát vé, SSR và Thống kê

| Deadline | Công việc cần hoàn thành |
| :-- | :-- |
| 14/12 | Seed dữ liệu tối thiểu (rạp, phim, suất chiếu, tài khoản demo) để các thành viên có dữ liệu test. |
| 17/12 | API và UI Soát vé (Check-in) theo mã đặt chỗ/QR + danh sách khán giả suất chiếu thuộc cụm rạp nhân viên (`scopeToCinema`); hoàn thiện SSR trang chia sẻ `/share/movies/:slug` (dữ liệu phim/lịch chiếu từ DB, escape XSS, OpenGraph); sinh mã QR (`qrcode`) trong email vé điện tử. Phối hợp sớm với Trâm Anh về Webhook, HMAC và Ed25519. |
| 20/12 | API và UI Dashboard Thống kê (Recharts) (doanh thu, số vé, tỉ lệ lấp đầy theo phim/rạp/thời gian); đánh index PostgreSQL và chạy `EXPLAIN ANALYZE` (< 200ms list, < 100ms seat status); bổ sung test cho `payment` và `notification`; chạy benchmark so sánh CSR vs SSR; **hoàn thiện Seed dữ liệu mẫu phong phú** (đủ rạp, phim, suất chiếu, vé mẫu, 5 tài khoản demo). |
| 22–23/12 | Quay Demo Video cho Soát vé Staff, Mailpit QR và Thống kê; ghép Video hoàn chỉnh ≤ 15 phút (nhận đoạn quay của các thành viên khác chậm nhất 22/12 tối). **Cuối cùng, chỉ nếu mọi thứ khác đã xanh:** nâng cấp cập nhật trạng thái ghế real-time qua WebSocket (tính năng mở rộng +10%); cắt ngay nếu trễ. |

PR: `feat/thaonguyen-checkin-qr-ssr`, `feat/thaonguyen-analytics-explain`, `feat/thaonguyen-seed-realtime`

*Theo Quy ước API chung:* tạo phiên thanh toán xử lý `Idempotency-Key` đủ quy tắc (retry trả lại status ban đầu, khác body trả 422, đang xử lý trả 409, lưu 24 giờ); thống nhất camelCase cho phần còn lại; webhook chống trùng bằng `eventId`.

## 5. Lưu ý quan trọng khi triển khai

1. **Review liên tục:** Hoàng Nhi review PR từ 15/12, không đợi đến cuối. Trọng Hiếu kiểm chéo trước khi Hoàng Nhi duyệt cuối và merge. Việc merge PR Tuần 2 hoàn tất trong 18/12.
2. **Tích hợp sớm, chốt hợp đồng API trong 13–14/12:**
   - Trâm Anh phối hợp Thảo Nguyên về Webhook, HMAC và Ed25519.
   - Anh Thư phối hợp Trọng Hiếu về Seat Hold và Booking.
   - Hoàng Nhi phối hợp các thành viên về dữ liệu Rạp, Phòng, Suất chiếu.
   - Dùng mock tạm để không phải đợi nhau đến 17/12.
3. **Không đợi đến cuối mới chạy thử toàn hệ thống:** có bản tích hợp từ 18/12; deploy thử Cloud 18–19/12.
4. **Không dồn việc vào 23/12:** autocannon chạy từ 20–21/12, screenshots và quay demo từ 21–22/12, báo cáo viết dần từ 21/12.
5. **Ngày 24/12 là dự phòng**, không xếp việc mới; mục tiêu nộp xong tối 23/12.
6. **Ưu tiên:** hoàn thành chức năng bắt buộc và các tiêu chí chấm điểm trước. Hai tính năng mở rộng +10% (Load test và WebSocket nếu kịp) giữ nguyên nội dung nhưng không được ảnh hưởng tiến độ sản phẩm chính.
