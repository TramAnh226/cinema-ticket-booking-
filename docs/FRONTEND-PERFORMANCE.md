# Dung lượng JavaScript và CSS khi tải trang chủ CineVN lần đầu

Mục 3.3 của đề bài quy định dung lượng tải ban đầu sau khi nén gzip không vượt quá **250 KB**. Phép đo ngày 25/12/2026 trên [phiên bản 42478d4](https://github.com/TramAnh226/cinema-ticket-booking-/commit/42478d424d928a1f6345e7d5d38f7fd0f4af2990) ghi nhận **238,57 KB** trong cả ba lượt. Kết quả này đạt yêu cầu và là mốc so sánh trước khi tối ưu các route quản trị theo [issue #16](https://github.com/TramAnh226/cinema-ticket-booking-/issues/16).

## Môi trường đo

| Thành phần | Cấu hình |
|---|---|
| Hệ thống | Windows, PowerShell, Node.js 24.22.0, npm 11.19.1, Vite 8.4.1 |
| Bản dựng | Mã nguồn sạch tại commit `42478d4`, cài đặt bằng `npm ci` theo `package-lock.json`. Không thêm tệp `.env` riêng. Biến `NODE_ENV` không có giá trị trong phiên PowerShell khi chạy `npm run build`. |
| Máy chủ | Vite preview phục vụ bản production trên máy cục bộ tại `http://127.0.0.1:4187/`. |
| Trình duyệt | Chromium 148.0.7778.96 chạy ở chế độ headless, khung nhìn 1280 × 800 px, không giới hạn băng thông. |
| Dữ liệu | API mô phỏng phản hồi sau 200 ms. Trang chủ hiển thị 4 phim đang chiếu và 4 phim sắp chiếu cùng poster SVG của dự án. |

Mỗi nhóm phim gồm 4 bản ghi đầu tiên theo thứ tự trong [tệp dữ liệu mẫu](../services/api/src/db/fixtures/catalog.seed.json) sau khi lọc theo trạng thái. Cách chọn này giữ nội dung trang chủ ổn định giữa các lượt đo. Kết quả này chưa bao gồm điểm Lighthouse Desktop trên bản tích hợp với Core API.

## Phương pháp đo

Mỗi lượt đo bắt đầu khi trình duyệt mở trang chủ `/` trong một phiên mới với bộ nhớ đệm trống và không có tài khoản đăng nhập. Quá trình ghi nhận bắt đầu trước khi mở trang và kết thúc 1,2 giây sau khi mạng ổn định. Trong khoảng thời gian này, trang giữ nguyên vị trí ban đầu, không có thao tác cuộn hoặc chuyển trang.

Phép đo tính mỗi phản hồi JavaScript và CSS một lần, bao gồm cả các tệp tải trước (`modulepreload`) và các tệp tải thêm khi hiển thị trang chủ. HTML, ảnh, phông chữ, dữ liệu API và phần đầu của phản hồi HTTP nằm ngoài phạm vi tính dung lượng bundle.

Chỉ số so sánh trước và sau tối ưu là **tổng dung lượng JS/CSS sau khi nén gzip từng tệp**. Công cụ đo tự động ghi nhận các phản hồi, nén riêng nội dung đã giải mã của từng tệp bằng `zlib.gzipSync` của Node.js với cấu hình mặc định, rồi cộng số byte trong cột `gzip` của [bảng kết quả](performance/before/network.csv). Quy ước quy đổi là 1 KB = 1 000 byte.

## Kết quả trước tối ưu

Ngoài tệp JavaScript chính và tệp CSS khai báo trong HTML, trình duyệt còn tải 8 tệp JavaScript khi hiển thị trang chủ. Nếu chỉ tính hai tệp đầu, kết quả sẽ thiếu 6 763 byte gzip.

| Tài nguyên | Số tệp | Gzip bằng Node.js (byte) | Gzip theo Vite (KB) |
|---|---:|---:|---:|
| JavaScript chính | 1 | 213 940 | 215,96 |
| CSS chính | 1 | 17 863 | 17,95 |
| HomePage, MovieSearch, TrailerButton, catalogApi và 4 biểu tượng | 8 | 6 763 | 6,73 |
| **Tổng** | **10** | **238 566** | **240,64** |

Hai cột dung lượng cùng xét 10 tệp. Kết quả **238,57 KB** được tính từ tổng số byte sau khi nén lại bằng Node.js. Giá trị **240,64 KB** là tổng các số liệu gzip do Vite báo cho từng tệp trong [log build](performance/before/build.txt), tương ứng với cột `viteKB` trong CSV. Cả hai kết quả đều dưới ngưỡng 250 KB.

[Ảnh trang chủ trong lượt đo đầu tiên](performance/before/home.png)

## Cách đo lại

### 1. Chuẩn bị bản production

Chạy các lệnh sau từ thư mục gốc của bản mã nguồn sạch tại commit `42478d4` trong cùng một phiên PowerShell.

```powershell
$env:NODE_ENV
Remove-Item Env:NODE_ENV -ErrorAction SilentlyContinue
npm ci
npm run build
npm run preview --workspace=@cinema/web -- --host 127.0.0.1 --port 4187 --strictPort
```

Hai lệnh đầu kiểm tra và bỏ biến `NODE_ENV` trong phiên PowerShell hiện tại để Vite dùng cấu hình production mặc định. Trong lần đo đối chứng trên cùng commit, khi đặt `NODE_ENV=development`, dung lượng gzip của riêng tệp JavaScript chính theo Vite tăng từ 215,96 KB lên 283,41 KB.

### 2. Kiểm tra tài nguyên tải về bằng Chrome DevTools

Bước kiểm tra thủ công dùng Core API thật thay cho API mô phỏng của lần đo gốc. Sau khi cấu hình Core API và [nạp dữ liệu mẫu](../README.md#seed-dữ-liệu-mẫu-chạy-tay), chạy các lệnh sau trong phiên PowerShell thứ hai tại thư mục gốc để cho phép truy cập từ địa chỉ preview.

```powershell
$env:CLIENT_ORIGIN = 'http://127.0.0.1:4187'
npm run dev:api
```

1. Mở `http://127.0.0.1:4187/` trong cửa sổ Chrome ẩn danh với khung nhìn 1280 × 800 px. Trong **DevTools → Network**, bật **Disable cache**, tắt **Preserve log** và chọn **No throttling**.
2. Xóa lịch sử yêu cầu, nhấn Ctrl + Shift + R và chờ cả hai danh sách phim hiển thị đầy đủ. Giữ nguyên vị trí trang trong suốt lượt đo.
3. Nhập `/\.(js|css)(\?|$)/` vào ô **Filter**. Đối chiếu từng tệp tải thành công với log của cùng lần build và cộng các giá trị ở cột gzip. Thực hiện tổng cộng 3 lượt trong các phiên độc lập.

Với cùng tập tài nguyên như bản trước tối ưu, kết quả tham chiếu của bước kiểm tra thủ công là **10 tệp, tổng cộng 240,64 KB theo Vite**.
