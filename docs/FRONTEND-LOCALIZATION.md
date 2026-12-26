# Kiểm tra định dạng và thông báo tiếng Việt

Ngày 26/12/2026 · [Issue #21](https://github.com/TramAnh226/cinema-ticket-booking-/issues/21) · Mốc đối chiếu `main` tại `089b0f0` · Mã nguồn kiểm thử tại `1778eea`

## Quy ước hiển thị

Mục 3.4 của đề yêu cầu định dạng bằng `Intl` theo múi giờ `Asia/Ho_Chi_Minh`. Ví dụ, suất chiếu `2026-12-20T12:30:00Z` phải hiện **20/12/2026 19:30** và giá 95000 đồng phải hiện **95.000 ₫**. Issue #21 bổ sung việc rà thông báo lỗi tiếng Việt. Cách đặt lỗi theo trường và xử lý lỗi chung dựa trên slide tuần 7 về Zod và trải nghiệm biểu mẫu, cùng slide tuần 8 trang 41 về ErrorBoundary của Data Router.

Dùng [formatter dùng chung](../packages/shared/src/formatters.js) cho dữ liệu hiển thị. Giữ giá trị ISO cho API, bộ lọc và ô nhập ngày. Trên Dashboard, tạo bản sao của từng dòng theo ngày trước khi chuyển cho Recharts để nhãn trục và tooltip dùng cùng ngày Việt Nam. Dữ liệu trong cache TanStack Query vẫn giữ nguyên.

## Kết quả rà soát

| Vị trí | Trước khi sửa | Kết quả và cách kiểm tra |
| --- | --- | --- |
| [Soát vé](../apps/web/src/pages/StaffCheckinPage.jsx) | Ngày dạng `20 thg 12, 2026` | Danh sách và kết quả soát vé dùng `formatDateTimeVN`. Kiểm tra suất qua năm mới trong RTL và Chromium. |
| [Trang phim SSR](../services/api/src/controllers/share.controller.js) | Ngày dạng chữ viết tắt | Supertest kiểm tra HTML chứa `20/12/2026 19:00` với giờ gốc `12:00Z`. |
| [Email](../services/notification/src/services/notification.service.js) | Ngày dạng chữ đầy đủ, nối ký hiệu đồng thủ công | Dùng chung formatter cho thư xác nhận và hủy. Test thư xác nhận kiểm tra ngày giờ trong HTML và văn bản, tổng tiền `75.000 ₫` trong HTML. |
| [Dashboard](../apps/web/src/pages/AdminDashboardPage.jsx) | Nhãn ngày ISO | Chromium hiển thị `20/12/2026` và KPI `95.000 ₫`. Cách rút gọn trục doanh thu thuộc [#103](https://github.com/TramAnh226/cinema-ticket-booking-/pull/103). |
| [Bảng giá và combo](../packages/shared/src/schemas/pricing-combos.js) | Xóa số tạo `NaN` và Zod báo lỗi tiếng Anh | Báo “Vui lòng nhập số tiền hợp lệ” hoặc “Vui lòng nhập hệ số hợp lệ”. Các ô số liên kết với lỗi qua `aria-describedby`, `aria-invalid` và `role="alert"`. |
| [Kết nối API](../apps/web/src/lib/apiClient.js) | Trình duyệt có thể đưa `Failed to fetch` lên form | Việt hóa lỗi mạng, hết thời gian chờ và HTTP 5xx. Giữ nguyên thao tác hủy, mã lỗi và chi tiết HTTP để các luồng đặt vé xử lý tiếp. |
| [Điều hướng](../apps/web/src/routes/RouteError.jsx) | Dùng thông báo lỗi mặc định của router | Trang 404 có liên kết về trang chủ. Lỗi ngoài dự kiến có thêm nút tải lại. RTL kiểm tra không hiện nội dung lỗi nội bộ. |
| Hướng dẫn soát vé | Hiện `confirmed` và `checked_in` | Giải thích điều kiện sử dụng vé bằng tiếng Việt. Mã trạng thái trong API giữ nguyên. |

## Kiểm tra trên trình duyệt tại mốc `1778eea`

Chạy bản production bằng Chromium headless, Playwright Core 1.66.1, ngôn ngữ `en-US`, múi giờ `America/Los_Angeles`. Dùng phản hồi API giả lập để cố định dữ liệu. Các bước dưới đây kiểm tra giao diện độc lập với PostgreSQL và SMTP.

1. Tại 360, 768 và 1280 px, mở đường dẫn không tồn tại, kiểm tra trang 404 không tràn ngang và bấm **Về trang chủ**. Giả lập ngắt yêu cầu đăng nhập, kiểm tra thông báo “Không thể kết nối đến máy chủ. Vui lòng thử lại.” Cả ba kích thước đều đạt.
2. Tại 768 và 1280 px, mở trang soát vé với suất `2026-12-31T17:05:00Z`. Cả hai lần đều hiện `01/01/2027 00:05`. Mở Dashboard với ngày `2026-12-20` và doanh thu 95000, kiểm tra nhãn ngày và KPI như bảng trên.
3. Tại hai kích thước quản trị, xóa giá trên form thêm combo. Trên form thêm quy tắc giá, xóa giá gốc và nhập `abc` vào hệ số VIP. Bấm **Lưu**. Các thông báo tiếng Việt xuất hiện và hai ô giá được đánh dấu không hợp lệ.

Mỗi lần mở Home trong ngữ cảnh trình duyệt mới tải 20 tệp JS/CSS. Nén riêng từng tệp bằng `gzipSync` rồi cộng lại được **219.706 byte (219,706 KB)** ở cả ba kích thước, dưới giới hạn 250 KB của mục 3.3. Phép đo dùng danh sách phim giả lập rỗng và quy ước 1 KB = 1.000 byte theo [tài liệu hiệu năng](FRONTEND-PERFORMANCE.md).

## Rà soát bổ sung các lỗi nhập liệu

Ngày 26/12/2026, kiểm tra tiếp trên bản local dựa trên `37f783d`. Giữ nguyên các giới hạn, cách chuẩn hóa chuỗi, trường bắt buộc và trường tùy chọn. Trước đây một số trường đã có thông báo tiếng Việt khi bỏ trống nhưng lại dùng câu mặc định tiếng Anh của Zod khi nhập quá dài.

| Màn hình | Cách thử | Kết quả mong đợi |
| --- | --- | --- |
| Cụm rạp | Nhập tên 121, địa chỉ 256, thành phố 81 và điện thoại 21 ký tự rồi lưu | Từng ô báo giới hạn tương ứng 120, 255, 80 và 20 ký tự bằng tiếng Việt. |
| Phòng chiếu | Nhập tên dài 81 ký tự | “Tên phòng chiếu tối đa 80 ký tự”. |
| Tạo ghế hàng loạt | Xóa số ghế rồi thử lại với `2.5` | Phân biệt “Vui lòng nhập số ghế hợp lệ” và “Số ghế phải là số nguyên”. Giữ khoảng 1–30. |
| Tài khoản và đặt vé | Nhập họ tên 101 ký tự hoặc mật khẩu 73 ký tự tại form tương ứng | Thông báo giới hạn 100 ký tự cho họ tên, 72 ký tự cho mật khẩu. |
| Tra cứu vé | Nhập mã đặt chỗ hợp lệ và thông tin liên hệ dài 256 ký tự | Hiển thị giới hạn 255 ký tự cạnh ô liên hệ. RTL xác nhận chưa gọi API và có thể sửa rồi gửi lại. |

**Phạm vi kiểm tra.** Chromium với API giả lập đã kiểm tra đăng ký, đăng nhập và tra cứu ở 360, 768, 1280 px, cùng ba form quản trị trong bảng ở 768 và 1280 px. Ngoài các màn hình này, đã kiểm tra ở mức schema các giới hạn của mã xác thực và đặt lại mật khẩu, tìm kiếm người dùng, gán cụm rạp, họ tên khách, thông tin liên hệ khi thanh toán hoặc hủy và lý do hủy. Phạm vi tập trung vào lỗi nhập liệu người dùng có thể gặp trên form.

**Kiểm tra hồi quy.** So sánh 164 đầu vào cục bộ trước và sau khi sửa, gồm các giá trị ở biên, quá giới hạn, có khoảng trắng và sai kiểu. Khi bỏ qua nội dung `message`, dữ liệu trả về hoặc chi tiết lỗi đều trùng khớp. Phép so sánh này chạy riêng ngoài bộ test. Trong repo, thêm một ca cho cụm rạp và phòng chiếu, cập nhật ba ca có sẵn cho số ghế, mật khẩu và tra cứu.

Bản bổ sung đạt 964 ca local (Shared 187, Web 482, API 179, Notification 62, Payment 54), bỏ qua 18. Lint, build và OpenAPI lint đạt. Đặc tả sinh trong bộ nhớ khớp tệp OpenAPI đã lưu. Home tải 20 tệp JS/CSS, tổng 219.832 byte gzip ở cả ba kích thước với danh sách phim giả lập rỗng.

## Kiểm thử tự động tại mốc `1778eea`

Chạy tại thư mục gốc trên Windows với Node.js 24.22.0 và npm 11.19.1.

```sh
npm ci
npm run lint
npm test
npm run openapi:export
npm run openapi:lint
npm run build
```

| Workspace | Đạt | Bỏ qua |
| --- | ---: | ---: |
| Shared | 186 | 0 |
| Web | 482 | 0 |
| API | 179 | 0 |
| Notification | 62 | 9 |
| Payment | 54 | 9 |
| **Tổng** | **963** | **18** |

Lint và build đạt. Xuất lại OpenAPI không thay đổi nội dung đặc tả. OpenAPI lint đạt với một cảnh báo có sẵn về hai đường dẫn `/api/v1/movies/by-slug/{slug}` và `/api/v1/movies/{id}/poster`. Các ca tích hợp PostgreSQL chạy riêng trong CI. Kết quả trên chỉ tính các ca chạy tại máy.
