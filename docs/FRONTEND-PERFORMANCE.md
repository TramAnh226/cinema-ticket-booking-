# Dung lượng JavaScript và CSS khi tải trang chủ CineVN lần đầu

Mục 3.3 của đề bài quy định dung lượng tải ban đầu sau khi nén gzip không vượt quá **250 KB**. Phép đo ngày 25/12/2026 trên [phiên bản 42478d4](https://github.com/TramAnh226/cinema-ticket-booking-/commit/42478d424d928a1f6345e7d5d38f7fd0f4af2990) ghi nhận **238,57 KB** trong cả ba lượt. Sau khi tách ba trang quản trị theo [issue #16](https://github.com/TramAnh226/cinema-ticket-booking-/issues/16), dung lượng giảm còn **218,27 KB** (giảm **8,51%**). Cả hai phiên bản đều đạt yêu cầu.

## Môi trường đo

| Thành phần | Cấu hình |
|---|---|
| Hệ thống | Windows, PowerShell, Node.js 24.22.0, npm 11.19.1, Vite 8.4.1 |
| Bản dựng | Hai phiên bản dùng cùng `package-lock.json`. Vite chạy ở chế độ production mặc định, không đặt `NODE_ENV` và không thêm tệp `.env` riêng. |
| Máy chủ | Vite preview phục vụ bản production trên máy cục bộ tại `http://127.0.0.1:4187/`. |
| Trình duyệt | Chromium 148.0.7778.96 chạy ở chế độ headless, khung nhìn 1280 × 800 px, không giới hạn băng thông. |
| Dữ liệu | API mô phỏng phản hồi sau 200 ms. Trang chủ hiển thị 4 phim đang chiếu và 4 phim sắp chiếu cùng poster SVG của dự án. |

Mỗi nhóm phim gồm 4 bản ghi đầu tiên theo thứ tự trong [tệp dữ liệu mẫu](../services/api/src/db/fixtures/catalog.seed.json) sau khi lọc theo trạng thái. Cách chọn này giữ nội dung trang chủ ổn định giữa các lượt đo. Kết quả này chưa bao gồm điểm Lighthouse Desktop trên bản tích hợp với Core API.

## Phương pháp đo

Mỗi phiên bản được đo 3 lần. Mỗi lượt sử dụng một phiên trình duyệt mới với bộ nhớ đệm trống và chưa đăng nhập. Quá trình ghi nhận bắt đầu trước khi mở trang chủ `/` và kết thúc 1,2 giây sau khi mạng ổn định. Trong khoảng thời gian này, trang giữ nguyên vị trí ban đầu, không có thao tác cuộn hoặc chuyển trang.

Phép đo tính mỗi phản hồi JavaScript và CSS một lần, bao gồm cả các tệp tải trước (`modulepreload`) và các tệp tải thêm khi hiển thị trang chủ. HTML, ảnh, phông chữ, dữ liệu API và phần đầu của phản hồi HTTP nằm ngoài phạm vi tính dung lượng bundle.

Chỉ số so sánh trước và sau tối ưu là **tổng dung lượng JS/CSS sau khi nén gzip từng tệp**. Công cụ đo tự động ghi nhận các phản hồi, nén riêng nội dung đã giải mã của từng tệp bằng `zlib.gzipSync` của Node.js với cấu hình mặc định, rồi cộng số byte trong cột `gzip` của từng bảng CSV. Quy ước quy đổi là 1 KB = 1 000 byte.

## Kết quả trước và sau khi tách trang quản trị

Ở [commit 0682a7d](https://github.com/TramAnh226/cinema-ticket-booking-/commit/0682a7de9fa08d9052e0b230b20de26247902ee0), ba trang quản lý sơ đồ ghế, combo và bảng giá chuyển sang dùng `React.lazy`. Mỗi trang có một tệp JavaScript riêng, chỉ tải khi người dùng có quyền truy cập mở trang tương ứng. Cả ba tệp đều không xuất hiện trong danh sách tài nguyên tải khi mở trang chủ.

| Chỉ số | Trước · `42478d4` | Sau · `0682a7d` |
|---|---:|---:|
| JavaScript chính sau gzip (byte) | 213 940 | 175 237 |
| CSS sau gzip (byte) | 17 863 | 17 863 |
| JavaScript tải thêm sau gzip (byte) | 6 763 | 25 169 |
| **Tổng dung lượng gzip (byte)** | **238 566** | **218 269** |
| Số yêu cầu JS/CSS | 10 | 18 |
| Tổng dung lượng gzip theo log Vite (KB) | 240,64 | 220,06 |

Tệp JavaScript chính giảm 38 703 byte, nhưng các tệp JavaScript tải thêm tăng 18 406 byte. Tính trên toàn bộ trang chủ, dung lượng giảm **20 297 byte**. Số yêu cầu tăng từ 10 lên 18 do trình duyệt tải riêng một số thành phần dùng chung. Cần đo thêm Lighthouse Desktop trên bản tích hợp để đánh giá tác động đến tốc độ hiển thị.

Cả ba lượt đo của mỗi phiên bản đều cho cùng tổng dung lượng. Hàng cuối dùng số liệu gzip do Vite báo cho từng tệp (cột `viteKB`), phục vụ đối chiếu thủ công.

| Minh chứng | Trước | Sau |
|---|---|---|
| Log build | [build.txt](performance/before/build.txt) | [build.txt](performance/after-lazy/build.txt) |
| Tài nguyên thực tải | [network.csv](performance/before/network.csv) | [network.csv](performance/after-lazy/network.csv) |
| Ảnh trang chủ | [home.png](performance/before/home.png) | [home.png](performance/after-lazy/home.png) |

## Cách đo lại

### 1. Chuẩn bị bản production

Chạy các lệnh sau từ thư mục gốc của bản mã nguồn sạch tại commit cần kiểm tra (`42478d4` hoặc `0682a7d`) trong cùng một phiên PowerShell.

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

Kết quả tham chiếu theo Vite là **240,64 KB cho 10 tệp** trước khi tách trang và **220,06 KB cho 18 tệp** sau khi tách trang.
