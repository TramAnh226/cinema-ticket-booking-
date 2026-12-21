# Kế hoạch phân công điều chỉnh — Nhóm 5 thành viên (đến 28/12/2026)

> **Bối cảnh:** Hôm nay là 15/12/2026. Hạn nộp chính thức là hết thứ Tư 30/12/2026; nhóm đặt mục tiêu **hoàn thành toàn bộ vào 28/12**, 29–30/12 là dự phòng. **Deadline code dời về 21/12.** Tuần 1 đã hoàn thành. Nội dung công việc kỹ thuật của từng thành viên được giữ nguyên; các việc kiểm thử, triển khai, demo và báo cáo được trải dài đến 28/12. Bổ sung các việc nộp bài theo hướng dẫn mới (video từng thành viên, Project Contribution Report, playlist YouTube, tự đánh giá) ở mục 6.

## 0. Quy ước vai trò & quy trình Git

- **Trâm Anh (Leader):** điều phối tiến độ, kiến trúc tổng thể, bảo mật lõi, tích hợp liên dịch vụ, tổng hợp báo cáo.
- **Hoàng Nhi (PR Maintainer chính):** review cuối, kiểm tra CI (`lint`, `test`, `openapi:lint`, `build`) xanh, xử lý conflict và merge PR vào `main`.
- **Reviewer:** Reviewer là người có phần mã hoặc hợp đồng bị PR ảnh hưởng, không mặc định một người cố định; mỗi PR cần ít nhất một reviewer khác tác giả. Quy tắc này thay cho việc kiểm chéo cố định ghi trong các bảng phân công.
- **Phân hệ dọc (Vertical Slice):** cả 5 thành viên tự làm cả Backend (migration, Express API, OpenAPI, Supertest) lẫn Frontend (React UI, state, RTL/E2E test) cho phân hệ của mình.
- **Quy ước nhánh:** `<feat|fix|test|docs|chore>/<prefix>-<ten-task>`.
- **Quy ước PR mới:** mở PR sớm và chia nhỏ (BE một PR, FE một PR nếu cần). **PR đầu tiên của mỗi người mở chậm nhất 17/12.** Review diễn ra liên tục, không dồn đến cuối.

## 1. Nguyên tắc phân chia lại

- Tuần 1 đã hoàn thành, không phân công lại.
- Nội dung công việc kỹ thuật của từng thành viên giữ nguyên; chỉ bổ sung các việc nộp bài theo hướng dẫn mới (mục 6).
- Backend và Frontend tiếp tục triển khai song song.
- **Hoàn thành tính năng trước 21/12**, sau đó tập trung tích hợp, kiểm thử, triển khai, demo và báo cáo.
- **Mục tiêu hoàn thành toàn bộ vào 28/12**; 29–30/12 là ngày dự phòng, hạn nộp chính thức hết 30/12.

## Quy ước API chung (chốt đến 16/12)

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

**Còn cần chốt trước hết 16/12:**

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
| 15/12 – 16/12 | Chuẩn bị tích hợp | Chốt hợp đồng API (request/response) giữa các phần phụ thuộc, dùng mock tạm; seed dữ liệu tối thiểu (rạp, phim, suất chiếu, tài khoản demo). |
| 15/12 – 21/12 | Giai đoạn 1: Hoàn thiện 5 luồng nghiệp vụ | Đặt vé, Guest Checkout; giữ ghế, thanh toán, webhook; soát vé, QR, SSR; quản lý suất chiếu và User. Phần chung (Guest token, idempotency, middleware) xong trước 18/12. **Deadline code: 21/12.** |
| 22/12 – 25/12 | Giai đoạn 2: Tích hợp, kiểm thử, bảo mật, tối ưu | Merge vào `main` (22/12); deploy thử Cloud (22–23/12); Integration, Unit, RTL, ma trận bảo mật, OpenAPI, coverage (xong 24/12); Dashboard thống kê, hiệu năng, seed đầy đủ, Playwright, autocannon, Lighthouse (xong 25/12). |
| 26/12 – 27/12 | Giai đoạn 3: Triển khai chính thức, demo, báo cáo | Deploy Cloud chính thức, Docker Compose máy sạch, hồi quy 5 luồng (26/12); **đóng băng code tối 26/12**; screenshots; quay video từng thành viên và upload YouTube (27/12); viết báo cáo, tự đánh giá, Project Contribution Report. |
| 28/12 | Hoàn thành toàn bộ | Playlist YouTube, báo cáo PDF, Project Contribution Report, tự đánh giá; điền biểu mẫu và nộp bài. |
| 29/12 – 30/12 | Dự phòng | Xử lý sự cố video, nộp bài nếu có; hạn nộp chính thức hết 30/12. |

## 3. Mốc kiểm soát chung của nhóm

| Ngày | Yêu cầu bắt buộc |
| :-- | :-- |
| 16/12 | Chốt hợp đồng API giữa các phần phụ thuộc; có seed dữ liệu tối thiểu trên `main`. |
| 17/12 | Mỗi người đã mở ít nhất một PR; bắt đầu review liên tục; Trâm Anh đã đối chiếu số thứ tự task với sheet "Tasks" của Project Contribution Report. |
| 18/12 | Phần chung đã merge: Guest token, idempotency, `errorHandler`, CORS, rate limit cấu hình được, `apiClient`. |
| 21/12 | **Deadline code:** hoàn thành tính năng chính của cả 5 thành viên; tất cả PR tính năng đã được tạo. |
| 22/12 | Review xong và merge vào `main`; có bản tích hợp, bắt đầu kiểm thử chung; deploy thử Cloud (22–23/12). |
| 24/12 | Hoàn thành kiểm thử (Unit, Integration, RTL), ma trận bảo mật mục 3.1, rà soát OpenAPI; có seed đầy đủ. |
| 25/12 | Hoàn thành Dashboard thống kê, tối ưu hiệu năng, benchmark CSR vs SSR, Playwright E2E, autocannon, Lighthouse. |
| 26/12 | Deploy Cloud chính thức, kiểm tra Docker Compose máy sạch, hồi quy 5 luồng; **đóng băng code tối 26/12**; bắt đầu screenshots và viết báo cáo. |
| 27/12 | Mỗi thành viên quay và upload video lên YouTube 1080p; hoàn thiện Project Contribution Report, báo cáo và tự đánh giá. |
| 28/12 | **Hoàn thành toàn bộ:** playlist YouTube, báo cáo PDF, Project Contribution Report, tự đánh giá; nộp biểu mẫu. |
| 29/12 – 30/12 | Ngày dự phòng; hạn nộp chính thức hết 30/12. |

## 4. Deadline chi tiết cho từng thành viên

Các mốc là hạn hoàn thành và tạo PR, không phải thời điểm bắt đầu. Việc phụ thuộc code của người khác cần phối hợp sớm.

### Trâm Anh — Leader

| Deadline | Công việc cần hoàn thành |
| :-- | :-- |
| 17/12 | Tạo GitHub Issues cho từng task và đối chiếu số thứ tự task với sheet "Tasks" của Project Contribution Report để mọi người ghi caption video đúng; mở PR đầu tiên. |
| 18/12 | Hoàn thành phần chung cho cả nhóm: Guest token (`POST /api/v1/guest-sessions`), middleware JWT hoặc Guest token, middleware idempotency, `errorHandler` và `validateBody`, CORS, ẩn token trong log, rate limit cấu hình được, `trust proxy`, `apiClient`. |
| 21/12 | Webhook HMAC (`POST /api/v1/webhooks/payment`: verify HMAC, timestamp ≤ 5 phút, idempotency `eventId`); gọi `services/notification` bằng Ed25519 gửi vé QR và email hủy vé; API Quên/Đổi mật khẩu (thu hồi token family); Admin quản lý User và gán rạp Staff/Manager; FE Hồ sơ cá nhân, Quên/Đổi mật khẩu, Admin quản lý User/Phân quyền. *Gợi ý: làm trước các việc độc lập (Quên/Đổi mật khẩu, Admin User), làm webhook sau khi Booking của Trọng Hiếu chạy được.* |
| 24/12 | Thực thi và lập biên bản 9 hạng mục bảo mật mục 3.1; bổ sung Integration tests bảo mật vào Vitest/Supertest. Bắt đầu viết Báo cáo PDF (chừa chỗ cho số liệu). |
| 26/12 | Điều phối kiểm thử hồi quy 5 luồng trên Cloud; kiểm tra README gốc và README từng service/module. |
| 27/12 | Quay và upload video cá nhân theo mục 6 (demo Đăng nhập/Đăng ký/Xác thực email, phân quyền, webhook thanh toán, vé QR). Tổng hợp Project Contribution Report; hoàn thiện Báo cáo PDF đủ 7 mục theo 4.1 và phần tự đánh giá 5 tiêu chí. |
| 28/12 | Chốt PDF; tạo playlist YouTube từ video của 5 thành viên; điền biểu mẫu nộp bài và nộp. |

PR: `feat/tramanh-webhook-ed25519-users`, `test/tramanh-security-audit`, `docs/tramanh-report-final`

*Theo Quy ước API chung (chốt 16/12):* phụ trách middleware dùng chung (`validateBody` trả 422, `errorHandler` xử lý JSON sai cú pháp trả 400, không để lọt 500), `apiClient`, CORS cho phép `Idempotency-Key`, middleware `Idempotency-Key` dùng chung trong Core API; webhook và notification dùng camelCase, 422 cho sai schema.

*Bổ sung theo phương án Guest token:* cấp và xác thực Guest token (`X-Guest-Token`), middleware xác thực dùng chung nhận JWT hoặc Guest token. Làm phần chung (Guest token, idempotency, `errorHandler`) trước 18/12 để Anh Thư và Trọng Hiếu tích hợp sớm, webhook làm sau.

### Hoàng Nhi — PR Maintainer chính

| Deadline | Công việc cần hoàn thành |
| :-- | :-- |
| 21/12 | API và UI Admin/Manager quản lý Bảng giá, Combo, thiết kế lưới ghế Phòng chiếu và Vận hành Suất chiếu; component `DataTable` tái sử dụng. Review PR liên tục từ 17/12. |
| 22/12 | Review cuối và merge toàn bộ PR tính năng vào `main` để có bản tích hợp. |
| 22–23/12 | Deploy thử Cloud bản đã tích hợp để phát hiện sớm lỗi biến môi trường, CORS, cookie refresh token, kiểm tra `Origin` khác domain, PostgreSQL, cold start. |
| 24/12 | Rà soát OpenAPI 3.1 khớp 100% mã nguồn; Integration tests cho cụm API Rạp/Phòng/Bảng giá/Combo/Suất chiếu và RTL Component test cho `DataTable`. |
| 26/12 | Review và merge PR cuối, đóng băng bản phát hành trên `main` (tối 26/12); triển khai Cloud chính thức (Vercel cho SPA; Render hoặc DigitalOcean cho 3 Express services + PostgreSQL + Swagger UI công khai; thêm biến `CLOUDINARY_URL` cho backend nếu dùng upload poster); kiểm tra `docker compose up` trên máy sạch tự tạo DB và nạp dữ liệu mẫu. |
| 27/12 | Quay và upload video cá nhân theo mục 6 (demo Thiết lập hệ thống: Rạp/Phòng/Bảng giá/Combo và Vận hành Suất chiếu; minh chứng vai trò PR Maintainer: PR đã review và merge). |

PR: `feat/hoangnhi-admin-showtime-ops`, `test/hoangnhi-openapi-integration`, `chore/hoangnhi-cloud-deploy`

*Theo Quy ước API chung:* rà soát CRUD và OpenAPI khớp `{ data }` / `{ data, pagination }`, camelCase, 422 cho sai schema; kiểm tra Seed và cấu trúc dữ liệu Rạp/Phòng/Suất chiếu theo quy ước đặt tên.

### Anh Thư — Phim, Tìm kiếm, Giữ ghế và Checkout

| Deadline | Công việc cần hoàn thành |
| :-- | :-- |
| 21/12 | API Giữ ghế (`POST /seat-holds`, `DELETE /seat-holds/:id`) dùng transaction + `SELECT ... FOR UPDATE` chống giữ trùng, kiểm tra quy tắc ghế lẻ phía server, chống giữ ghế ảo (TTL + rate limit + giới hạn ghế); FE `SeatMap`, polling đồng bộ liên tục, phím tắt; Checkout Flux (`BookingContext` + `useReducer`); Admin CRUD Phim/Thể loại. Phối hợp sớm với Trọng Hiếu về Seat Hold và Booking. |
| 24/12 | Unit test (Vitest ≥ 8 cases) cho quy tắc ghế lẻ, tính giá, `bookingReducer` (viết song song khi code); Supertest cho API Phim/Tìm kiếm/Giữ ghế; RTL Component test cho `SeatMap` và Form; tối ưu bundle đầu ≤ 250 KB gzip, `React.lazy`, ảnh poster lazy loading tránh CLS, WCAG AA, responsive 360/768/1280px; đo Lighthouse Desktop ≥ 80. Upload poster Cloudinary (`PUT` và `DELETE /api/v1/movies/:id/poster`): làm sau giữ ghế và Checkout; nếu chưa xong thì dừng và giữ poster SVG. |
| 26/12 | Chụp ảnh màn hình Desktop và Mobile cho tất cả chức năng đưa vào báo cáo (trên bản đã đóng băng); kiểm tra định dạng `Intl` (VNĐ, `Asia/Ho_Chi_Minh`) và thông báo lỗi tiếng Việt. |
| 27/12 | Quay và upload video cá nhân theo mục 6 (demo Tìm kiếm, Đặt vé Customer và Guest Checkout, Responsive). |

PR: `feat/anhthu-seat-hold-checkout`, `test/anhthu-seat-rtl-lighthouse`, `docs/anhthu-screenshots-demo`

*Theo Quy ước API chung:* `POST /seat-holds` yêu cầu `Idempotency-Key`; response camelCase (`holdId`, `showtimeId`, `seatIds`, `expiresAt`); lỗi trả đúng 409/422/429.

*Bổ sung theo phương án Guest token:* tích hợp middleware idempotency và Guest token vào API giữ/nhả ghế và frontend Checkout (gửi `X-Guest-Token` cho Guest); retry không gia hạn hold đã hết hạn.

### Trọng Hiếu — Đặt vé, Tra cứu và E2E

| Deadline | Công việc cần hoàn thành |
| :-- | :-- |
| 21/12 | API Tạo Booking (`POST /bookings` cho Customer & Guest, gọi `services/payment` bằng API Key); API Tra cứu vé (che PII, `Cache-Control: no-store`); API Hủy vé theo chính sách; API Lịch sử đặt vé; FE Trang Tra cứu & Hủy vé (Guest/Customer), Trang Lịch sử đặt vé và Xem vé QR. Kiểm chéo PR của các thành viên từ 17/12 để chia tải cho Hoàng Nhi. |
| 22/12 | Hoàn tất kiểm chéo PR trước khi Hoàng Nhi merge. |
| 24/12 | Integration tests (Supertest) cho API Booking/Lookup/Cancel, đảm bảo coverage `services/api` ≥ 60%. |
| 25/12 | Dựng bộ Playwright E2E chạy trên `docker compose up` phủ 5 luồng nghiệp vụ chính; chạy Load test `autocannon` cho API lịch chiếu và API trạng thái ghế (bằng `docker compose` local). |
| 26/12 | Xuất biểu đồ/số liệu autocannon vào báo cáo; chạy lại Playwright E2E xác nhận bản release đã đóng băng. |
| 27/12 | Quay và upload video cá nhân theo mục 6 (demo Đặt vé, Tra cứu và Hủy vé, Lịch sử đặt vé, xem vé QR). |

PR: `feat/tronghieu-booking-lookup-cancel`, `test/tronghieu-unit-playwright-e2e`, `test/tronghieu-autocannon-loadtest`

*Theo Quy ước API chung:* `POST /bookings` yêu cầu `Idempotency-Key` (kể cả Guest) và truyền key khi tạo phiên thanh toán; đổi response lịch chiếu và trạng thái ghế từ snake\_case sang camelCase; POST tạo tài nguyên trả 201 + `Location`.

*Bổ sung theo phương án Guest token:* lưu chủ sở hữu hold (userId hoặc hash Guest token) trong migration và kiểm tra quyền sở hữu hold khi tạo Booking.

### Thảo Nguyên — SOA Services, Soát vé, SSR và Thống kê

| Deadline | Công việc cần hoàn thành |
| :-- | :-- |
| 16/12 | Seed dữ liệu tối thiểu (rạp, phim, suất chiếu, tài khoản demo) để các thành viên có dữ liệu test. |
| 21/12 | API và UI Soát vé (Check-in) theo mã đặt chỗ/QR + danh sách khán giả suất chiếu thuộc cụm rạp nhân viên (`scopeToCinema`); hoàn thiện SSR trang chia sẻ `/share/movies/:slug` (dữ liệu phim/lịch chiếu từ DB, escape XSS, OpenGraph, hỗ trợ poster `/images/movies/...` và HTTPS từ đúng host Cloudinary được cho phép); sinh mã QR (`qrcode`) trong email vé điện tử. Phối hợp sớm với Trâm Anh về Webhook, HMAC và Ed25519. |
| 24/12 | **Hoàn thiện Seed dữ liệu mẫu phong phú** (đủ rạp, phim, suất chiếu, vé mẫu, 5 tài khoản demo) để dùng cho E2E, screenshots và quay video. |
| 25/12 | API và UI Dashboard Thống kê (Recharts) (doanh thu, số vé, tỉ lệ lấp đầy theo phim/rạp/thời gian); đánh index PostgreSQL và chạy `EXPLAIN ANALYZE` (dưới 200ms list, dưới 100ms seat status); bổ sung test cho `payment` và `notification`; chạy benchmark so sánh CSR vs SSR. |
| 26/12 | **Chỉ nếu mọi thứ khác đã xanh:** nâng cấp cập nhật trạng thái ghế real-time qua WebSocket (tính năng mở rộng +10%); cắt ngay nếu chưa xong trước khi đóng băng code. |
| 27/12 | Quay và upload video cá nhân theo mục 6 (demo Soát vé Staff, Mailpit QR, Thống kê). |

PR: `feat/thaonguyen-checkin-qr-ssr`, `feat/thaonguyen-analytics-explain`, `feat/thaonguyen-seed-realtime`

*Theo Quy ước API chung:* tạo phiên thanh toán xử lý `Idempotency-Key` đủ quy tắc (retry trả lại status ban đầu, khác body trả 422, đang xử lý trả 409, lưu 24 giờ); thống nhất camelCase cho phần còn lại; webhook chống trùng bằng `eventId`.

## 5. Lưu ý quan trọng khi triển khai

1. **Review liên tục:** Hoàng Nhi review PR từ 17/12, không đợi đến cuối. Người liên quan tới phần bị ảnh hưởng review trước khi Hoàng Nhi duyệt cuối và merge. Việc merge PR tính năng hoàn tất trong 22/12.
2. **Tích hợp sớm, chốt hợp đồng API đến 16/12:**
   - Trâm Anh phối hợp Thảo Nguyên về Webhook, HMAC và Ed25519.
   - Anh Thư phối hợp Trọng Hiếu về Seat Hold và Booking.
   - Hoàng Nhi phối hợp các thành viên về dữ liệu Rạp, Phòng, Suất chiếu.
   - Dùng mock tạm để không phải đợi nhau đến 21/12.
3. **Không đợi đến cuối mới chạy thử toàn hệ thống:** có bản tích hợp từ 22/12; deploy thử Cloud 22–23/12.
4. **Không dồn việc vào cuối:** Playwright và autocannon chạy từ 24–25/12, screenshots từ 26/12, quay video 27/12, báo cáo viết dần từ 24/12.
5. **Video cần upload sớm:** quay và upload lên YouTube ngay 27/12, vì xử lý 1080p mất thời gian; 28/12 chỉ kiểm tra lại và gom playlist.
6. **29–30/12 là dự phòng**, không xếp việc mới; mục tiêu hoàn thành toàn bộ vào 28/12.
7. **Ưu tiên:** hoàn thành chức năng bắt buộc và các tiêu chí chấm điểm trước. Hai tính năng mở rộng +10% (Load test và WebSocket nếu kịp) giữ nguyên nội dung nhưng không được ảnh hưởng tiến độ sản phẩm chính; WebSocket phải xong trước khi đóng băng code, nếu không thì cắt.

## 6. Hướng dẫn nộp bài (hạn chót hết thứ Tư 30/12/2026, nhóm chốt 28/12)

**Việc của cả nhóm (Trâm Anh điều phối):**

- Hoàn thành tệp "Project Contribution Report" theo mẫu: https://docs.google.com/spreadsheets/d/1QmNKYdRQfenEnNSCCP6QiiE8zrneVNtaHLKDcc-Epl0/edit?usp=sharing
- Tổng hợp video của tất cả thành viên thành một danh sách phát (playlist) trên YouTube và điền đường dẫn vào biểu mẫu nộp bài.
- Hoàn thành báo cáo theo yêu cầu của đồ án.
- Tự đánh giá kết quả đồ án theo 5 tiêu chí đầu tiên trong mục "Tiêu chí đánh giá"; trình bày trong báo cáo và điền vào biểu mẫu nộp bài.
- Nộp bài qua biểu mẫu: https://forms.gle/5GzU2mxo9L5jw7YS9

**Việc của mỗi thành viên:** quay video trình bày có khung hình webcam thấy rõ khuôn mặt, gồm hai phần:

1. Demo luồng nghiệp vụ chính do bản thân thực hiện, kèm caption ngắn gọn ghi rõ số thứ tự task tương ứng trong sheet "Tasks" của Project Contribution Report.
2. Minh chứng đóng góp của bản thân: thao tác trực tiếp từ bước truy cập GitHub, lần lượt mở từng minh chứng (không dùng hình chụp màn hình có sẵn). Tối thiểu gồm: thống kê commit, chi tiết một số commit quan trọng của từng tuần, các Pull Request liên quan và các Issue liên quan (nếu có).

Tải video lên YouTube với độ phân giải 1080p, đặt tên theo định dạng `<Mã nhóm> - <MSSV> - <Họ và tên>`.

| Thành viên | Luồng demo của video | Minh chứng GitHub cần chuẩn bị |
| :-- | :-- | :-- |
| Trâm Anh | Đăng nhập/Đăng ký/Xác thực email, phân quyền, webhook thanh toán, vé QR | PR auth/RBAC, webhook, security audit |
| Hoàng Nhi | Thiết lập hệ thống (Rạp/Phòng/Bảng giá/Combo), Vận hành Suất chiếu | PR admin/showtime ops, review và merge PR của nhóm, deploy |
| Anh Thư | Tìm kiếm, Đặt vé Customer và Guest Checkout, Responsive | PR phim/tìm kiếm, giữ ghế/checkout, test và Lighthouse |
| Trọng Hiếu | Đặt vé, Tra cứu và Hủy vé, Lịch sử đặt vé | PR booking/lookup/cancel, Playwright E2E, autocannon |
| Thảo Nguyên | Soát vé Staff, Mailpit QR, Thống kê | PR check-in/SSR, payment/notification, analytics |

**Lưu ý chuẩn bị:**

- Hướng dẫn mới yêu cầu video riêng của từng thành viên và playlist, nên **không còn việc ghép một video hoàn chỉnh ≤ 15 phút**; Trâm Anh chỉ tạo playlist và điền biểu mẫu.
- Minh chứng lấy trực tiếp từ GitHub (thống kê commit, PR, Issue), nên mỗi người nên commit đều đặn và có PR kèm mô tả rõ từ bây giờ, và liên kết PR với Issue của task tương ứng.
- Caption ghi số thứ tự task, nên mỗi người điền sheet "Tasks" trước 26/12 để khớp với video.
- Quay trên bản đã đóng băng (sau tối 26/12), upload ngay 27/12, 28/12 kiểm tra video đã ở 1080p, đặt tên đúng và gom playlist.
- Mã nhóm và MSSV: mỗi thành viên tự điền theo thông tin của mình.
