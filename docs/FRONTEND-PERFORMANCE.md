# Dung lượng JavaScript và CSS khi tải trang chủ CineVN lần đầu

Mục 3.3 của đề bài quy định dung lượng tải ban đầu sau khi nén gzip không vượt quá **250 KB**. Trong phép đo ngày 25/12/2026 cho [issue #16](https://github.com/TramAnh226/cinema-ticket-booking-/issues/16), cả ba phiên bản đều đạt yêu cầu. Sau hai bước tối ưu, trang chủ tải **218,82 KB gzip**, giảm **8,28%** so với mức ban đầu 238,57 KB.

## Môi trường đo

| Thành phần | Cấu hình |
|---|---|
| Hệ thống | Windows, PowerShell, Node.js 24.22.0, npm 11.19.1, Vite 8.4.1 |
| Bản dựng | Cả ba phiên bản dùng cùng `package-lock.json`. Vite chạy ở chế độ production mặc định, không đặt `NODE_ENV` và không thêm tệp `.env` riêng. |
| Máy chủ | Vite preview phục vụ bản production trên máy cục bộ tại `http://127.0.0.1:4187/`. |
| Trình duyệt | Chromium 148.0.7778.96 chạy ở chế độ headless, khung nhìn 1280 × 800 px, không giới hạn băng thông. |
| Dữ liệu | API mô phỏng phản hồi sau 200 ms. Trang chủ hiển thị 4 phim đang chiếu và 4 phim sắp chiếu cùng poster SVG của dự án. |

Mỗi nhóm phim gồm 4 bản ghi đầu tiên theo thứ tự trong [tệp dữ liệu mẫu](../services/api/src/db/fixtures/catalog.seed.json) sau khi lọc theo trạng thái. Cách chọn này giữ nội dung trang chủ ổn định giữa các lượt đo. Kết quả này chưa bao gồm điểm Lighthouse Desktop trên bản tích hợp với Core API.

## Phương pháp đo

Mỗi phiên bản được đo 3 lần. Mỗi lượt sử dụng một phiên trình duyệt mới với bộ nhớ đệm trống và chưa đăng nhập. Quá trình ghi nhận bắt đầu trước khi mở trang chủ `/` và kết thúc 1,2 giây sau khi mạng ổn định. Trong khoảng thời gian này, trang giữ nguyên vị trí ban đầu, không có thao tác cuộn hoặc chuyển trang.

Phép đo tính mỗi phản hồi JavaScript và CSS một lần, bao gồm cả các tệp tải trước (`modulepreload`) và các tệp tải thêm khi hiển thị trang chủ. HTML, ảnh, phông chữ, dữ liệu API và phần đầu của phản hồi HTTP nằm ngoài phạm vi tính dung lượng bundle.

Chỉ số so sánh trước và sau tối ưu là **tổng dung lượng JS/CSS sau khi nén gzip từng tệp**. Công cụ đo tự động ghi nhận các phản hồi, nén riêng nội dung đã giải mã của từng tệp bằng `zlib.gzipSync` của Node.js với cấu hình mặc định, rồi cộng số byte trong cột `gzip` của từng bảng CSV. Quy ước quy đổi là 1 KB = 1 000 byte.

## So sánh ba phiên bản

| Chỉ số | [Ban đầu · 42478d4](https://github.com/TramAnh226/cinema-ticket-booking-/commit/42478d424d928a1f6345e7d5d38f7fd0f4af2990) | [Tách trang quản trị · 0682a7d](https://github.com/TramAnh226/cinema-ticket-booking-/commit/0682a7de9fa08d9052e0b230b20de26247902ee0) | [Tách thêm React · ca1435f](https://github.com/TramAnh226/cinema-ticket-booking-/commit/ca1435fbb589cc65b8d36ba5b92f669f5f6f8e95) |
|---|---:|---:|---:|
| JavaScript chính sau gzip (byte) | 213 940 | 175 237 | 107 583 |
| `vendor-react` sau gzip (byte) | — | — | 67 397 |
| `rolldown-runtime` sau gzip (byte) | — | — | 448 |
| Các tệp JavaScript còn lại sau gzip (byte) | 6 763 | 25 169 | 25 527 |
| CSS sau gzip (byte) | 17 863 | 17 863 | 17 863 |
| **Tổng dung lượng gzip (byte)** | **238 566** | **218 269** | **218 818** |
| **Mức giảm so với ban đầu** | — | **8,51%** | **8,28%** |
| Số yêu cầu JS/CSS | 10 | 18 | 20 |
| Tổng dung lượng gzip theo log Vite (KB) | 240,64 | 220,06 | 220,63 |
| Cảnh báo của Vite về chunk lớn hơn 500 KB sau minify | Có | Có | Không |

Dấu “—” ở hai dòng `vendor-react` và `rolldown-runtime` cho biết mã tương ứng chưa được tách thành tệp riêng. Cả ba lượt đo của mỗi phiên bản đều cho cùng tổng dung lượng. Tổng theo log Vite là tổng các giá trị ở cột `viteKB` của CSV, dùng để đối chiếu thủ công.

**Bước 1 — Tách trang quản trị bằng `React.lazy`.** Ba trang quản lý sơ đồ ghế, combo và bảng giá chỉ tải khi người dùng có quyền mở trang tương ứng. Trang chủ không tải ba tệp này. Tổng dung lượng giảm 20 297 byte, trong khi số yêu cầu tăng từ 10 lên 18 do trình duyệt tải riêng một số thành phần dùng chung.

**Bước 2 — Tách React và gom các import tĩnh.** Cấu hình trong [vite.config.js](../apps/web/vite.config.js) gom React, React DOM và Scheduler vào `vendor-react`, đồng thời giữ các import tĩnh còn lại của ứng dụng trong cùng nhóm. So với bước 1, trang chủ tải thêm 2 tệp và 549 byte gzip. Tệp JavaScript chính giảm từ 568,67 xuống 349,51 KB trước gzip. Chunk lớn nhất của toàn bộ bản build là `AdminDashboardPage` (460,31 KB), dưới ngưỡng cảnh báo mặc định của Vite.

Bản chỉ tách trang quản trị có tổng dung lượng nhỏ nhất. Bản tách thêm React xử lý được cảnh báo kích thước chunk và vẫn thấp hơn giới hạn của đề 31,18 KB gzip. Ảnh hưởng của số yêu cầu tăng lên đối với thời gian hiển thị cần được đánh giá bằng Lighthouse trên bản tích hợp.

### Minh chứng

| Phiên bản | Log build | Tài nguyên thực tải | Ảnh trang chủ |
|---|---|---|---|
| Ban đầu | [build.txt](performance/before/build.txt) | [network.csv](performance/before/network.csv) | [home.png](performance/before/home.png) |
| Tách trang quản trị | [build.txt](performance/after-lazy/build.txt) | [network.csv](performance/after-lazy/network.csv) | [home.png](performance/after-lazy/home.png) |
| Tách thêm React | [build.txt](performance/after-vendor/build.txt) | [network.csv](performance/after-vendor/network.csv) | [home.png](performance/after-vendor/home.png) |

## Cách đo lại

### 1. Chuẩn bị bản production

Chạy các lệnh sau từ thư mục gốc của bản mã nguồn sạch tại commit cần kiểm tra (`42478d4`, `0682a7d` hoặc `ca1435f`) trong cùng một phiên PowerShell.

```powershell
$env:NODE_ENV
Remove-Item Env:NODE_ENV -ErrorAction SilentlyContinue
npm ci
npm run build
npm run preview --workspace=@cinema/web -- --host 127.0.0.1 --port 4187 --strictPort
```

Hai lệnh đầu kiểm tra và bỏ biến `NODE_ENV` trong phiên PowerShell hiện tại để Vite dùng cấu hình production mặc định. Trong lần đo đối chứng trên commit `42478d4`, khi đặt `NODE_ENV=development`, dung lượng gzip của riêng tệp JavaScript chính theo Vite tăng từ 215,96 KB lên 283,41 KB.

### 2. Kiểm tra tài nguyên tải về bằng Chrome DevTools

Bước kiểm tra thủ công dùng Core API thật thay cho API mô phỏng của lần đo gốc. Sau khi cấu hình Core API và [nạp dữ liệu mẫu](../README.md#seed-dữ-liệu-mẫu-chạy-tay), chạy các lệnh sau trong phiên PowerShell thứ hai tại thư mục gốc để cho phép truy cập từ địa chỉ preview.

```powershell
$env:CLIENT_ORIGIN = 'http://127.0.0.1:4187'
npm run dev:api
```

1. Mở `http://127.0.0.1:4187/` trong cửa sổ Chrome ẩn danh với khung nhìn 1280 × 800 px. Trong **DevTools → Network**, bật **Disable cache**, tắt **Preserve log** và chọn **No throttling**.
2. Xóa lịch sử yêu cầu, nhấn Ctrl + Shift + R và chờ cả hai danh sách phim hiển thị đầy đủ. Giữ nguyên vị trí trang trong suốt lượt đo.
3. Nhập `/\.(js|css)(\?|$)/` vào ô **Filter**. Đối chiếu từng tệp tải thành công với log của cùng lần build và cộng các giá trị ở cột gzip. Thực hiện tổng cộng 3 lượt trong các phiên độc lập.

Kết quả kiểm tra thủ công được đối chiếu với dòng **Tổng dung lượng gzip theo log Vite** của phiên bản tương ứng trong bảng so sánh.
