# Giao diện và khả năng sử dụng của CineVN

## Hiện trạng trước khi sửa (Before)

Ngày 25/12/2026, nhóm kiểm tra giao diện theo mục 3.3 và 3.4 của đề bài trên [commit 942386c](https://github.com/TramAnh226/cinema-ticket-booking-/commit/942386c15a88cb646e47e42dd2fd48da619dfe38) thuộc [PR #100](https://github.com/TramAnh226/cinema-ticket-booking-/pull/100), phục vụ [issue #16](https://github.com/TramAnh226/cinema-ticket-booking-/issues/16). Mốc này chưa bao gồm thay đổi loader/action của [PR #104](https://github.com/TramAnh226/cinema-ticket-booking-/pull/104).

Trong **164 lượt kiểm tra**, không ghi nhận trang nào tràn ngang toàn bộ khung nhìn. Ba điểm cần xem xét là tên truy cập của thẻ phim, cấu trúc bảng tiền vé và hiện tượng dịch chuyển bố cục khi mở trực tiếp một số trang ở 360 px.

## Môi trường và phạm vi

| Thành phần | Điều kiện kiểm tra |
|---|---|
| Hệ thống | Windows, PowerShell, Node.js 24.22.0, npm 11.19.1, Vite 8.4.1 |
| Ứng dụng | Bản web production chạy bằng Vite Preview trên máy cục bộ. Core API kết nối PostgreSQL 17 Alpine riêng đã chạy 27 migration và 3 tệp seed. |
| Trình duyệt | Chrome 159 chạy headless, giao diện sáng và tối. Kích thước dưới đây tính bằng pixel CSS, mô phỏng bằng khung nhìn trình duyệt. |
| Khách hàng | 18 trạng thái × 3 chiều rộng (360, 768, 1280 px) × 2 giao diện = 108 lượt. Bao gồm tài khoản, tìm phim, chọn ghế, Checkout Guest và Customer, tra cứu và chi tiết vé. |
| Quản trị và nhân viên | 14 trạng thái × 2 chiều rộng (768, 1280 px) × 2 giao diện = 56 lượt. Một số màn hình được kiểm tra ở trạng thái ban đầu, ví dụ chưa chọn phòng trên trang quản lý sơ đồ ghế. |
| Tự động hóa | Playwright 1.59.1 điều khiển Chrome đã cài trên máy (`channel: 'chrome'`, `headless: true`), thay đổi kích thước khung nhìn, chuyển giao diện sáng/tối và đo độ tràn ngang. |
| Khả năng truy cập | Playwright nạp `axe.min.js` của axe-core 4.14.1 vào từng trang. Mỗi lượt chạy `axe.run` với bộ lọc `runOnly` theo bốn nhóm quy tắc `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` và ghi lại các lỗi trong `violations`. |

Mỗi lượt kiểm tra tự động tương ứng với một tổ hợp trạng thái màn hình, chiều rộng và giao diện. Một trang có thể có nhiều trạng thái, ví dụ form Guest trước và sau khi báo lỗi. [Bảng 32 trạng thái](accessibility/before/checks.csv) ghi đường dẫn, số lượt, độ tràn ngang lớn nhất và kết quả axe theo từng trạng thái. Các thao tác bàn phím và lần đo dịch chuyển riêng không cộng vào 164 lượt.

## Kết quả kiểm tra

### Bố cục và poster

| Màn hình | 360 px | 768 px | 1280 px |
|---|---|---|---|
| Danh sách phim | [Ảnh](accessibility/before/movies360.png) | [Ảnh](accessibility/before/movies768.png) | [Ảnh](accessibility/before/movies1280.png) |
| Chọn ghế | [Ảnh](accessibility/before/seat360.png) | [Ảnh](accessibility/before/seat768.png) | [Ảnh](accessibility/before/seat1280.png) |

Ảnh bổ sung ở 360 px gồm [trang chủ](accessibility/before/home360.png) và [chi tiết phim](accessibility/before/detail360.png). Ảnh chụp toàn trang ở giao diện tối sau khi nội dung hiển thị. Trên màn hình hẹp, sơ đồ ghế cuộn ngang trong vùng riêng và có chỉ báo cột. Phần còn lại của trang giữ nguyên chiều rộng.

[MoviePoster](../apps/web/src/components/MoviePoster.jsx) khai báo `loading="lazy"`, `width="400"`, `height="600"` và `alt` theo tên phim. Thẻ phim giữ tỉ lệ 2:3. Banner trang chủ dùng khung riêng. Khi thiếu ảnh, thành phần thay thế có tên truy cập.

### Độ tương phản, biểu mẫu và bàn phím

Quét tự động chưa phát hiện lỗi `color-contrast` trong các trạng thái đã kiểm tra. Kết quả này chưa đủ để xác nhận toàn bộ giao diện đạt WCAG AA, đặc biệt với chữ trên ảnh, trạng thái tương tác và nội dung bên trong trình phát bên ngoài.

| Thao tác kiểm tra | Kết quả quan sát |
|---|---|
| Nhấn Tab từ đầu trang, Enter ở liên kết bỏ qua điều hướng, sau đó Tab | Focus chuyển vào nội dung chính rồi đến liên kết phim nổi bật. |
| Nhập từ khóa, dùng phím mũi tên xuống, Escape và Enter | Gợi ý đang chọn được cập nhật. Escape đóng danh sách. Enter thực hiện tìm kiếm. |
| Mở hộp thoại trailer bằng Enter rồi nhấn Escape | Hộp thoại đóng và focus trở về nút mở. Phép thử chỉ kiểm tra hộp thoại, không kiểm tra phát video. |
| Dùng Tab đến ghế ngoài vùng nhìn, Space để chọn, Enter ở nút tiếp tục | Sơ đồ tự cuộn theo focus, ghế cập nhật trạng thái chọn và chuyển được sang bước bắp nước. |
| Chuyển từ bắp nước sang thông tin nhận vé, gửi form Guest trống bằng nút thanh toán | Focus chuyển tới bước mới. Khi gửi, ba trường hiện lỗi cạnh ô nhập và focus về trường lỗi đầu tiên. |
| Gửi trống các form đăng nhập, đăng ký, quên mật khẩu và tra cứu | Các trường có nhãn, đánh dấu `aria-invalid` và liên kết với thông báo lỗi qua `aria-describedby`. |

### Hai cảnh báo của axe

| Vị trí | Kết quả mỗi lượt | Điểm cần đối chiếu |
|---|---|---|
| [MovieCard](../apps/web/src/components/catalog/MovieCard.jsx) | `label-content-name-mismatch` trên 8 thẻ ở trang chủ và 6 thẻ ở danh sách phim | `aria-label` có tên phim nhưng thay thế phần chữ khác trong liên kết. Cần xác định phần nào là nhãn hiển thị và phần nào là thông tin bổ sung trước khi kết luận. |
| [BookingTicketDetail](../apps/web/src/components/booking/BookingTicketDetail.jsx) | `definition-list` tại một bảng tiền trong kết quả tra cứu và một bảng trong chi tiết vé Customer | `Separator` nằm trực tiếp trong `dl`, xen giữa các nhóm `dt` và `dd`. Cần giữ cấu trúc danh sách hợp lệ khi phân cách dòng tổng tiền. |

Hai cảnh báo lặp lại ở cả ba chiều rộng và hai giao diện. [Trích xuất kết quả axe ở 360 px, giao diện tối](accessibility/before/axe-findings.json) lưu các phần tử liên quan, ví dụ HTML và thông báo gốc. Số phần tử trong bảng tính riêng từng màn hình, không cộng dồn qua các lần đổi giao diện.

### Dịch chuyển bố cục khi tải trực tiếp

Mỗi ô dưới đây ghi **từng sự kiện dịch chuyển** trong một lượt mở mới ở giao diện tối. Dấu “—” nghĩa là không ghi nhận sự kiện trong khoảng quan sát. [Dữ liệu gốc của 12 lượt](accessibility/before/layout-shifts.json) lưu giá trị làm tròn đến 4 chữ số thập phân và đoạn HTML của phần tử bị dịch chuyển trong trường `sh`.

| Trang | 360 × 800 | 768 × 1024 | 1280 × 800 |
|---|---:|---:|---:|
| Trang chủ | — | — | — |
| Danh sách phim | 0,2313 | — | — |
| Chi tiết phim | 0,1411 | 0,0295 | 0,0133 và 0,0003 |
| Chọn ghế | 0,0036 · 0,0852 · 0,0133 | 0,0006 | 0,0225 |

Ở 360 px, chân trang dịch xuống khi nội dung tải thay cho dòng “Đang tải…”. Trang chọn ghế còn ghi nhận dịch chuyển ở vùng trạng thái và thao tác. Khi mở lại ba lần, hiện tượng ở danh sách phim xuất hiện 2/3 lượt, ở chi tiết phim 1/3 lượt và ở chọn ghế 3/3 lượt. Chưa có bằng chứng quy nguyên nhân cho việc tải poster.

Các giá trị trên dùng để định vị phần tử bị dịch chuyển. Tệp gốc không lưu thời điểm của từng sự kiện nên không thể xác định chính xác cửa sổ tính CLS bằng cách cộng các giá trị. Kết quả Lighthouse Desktop của trang chủ được trình bày riêng trong [báo cáo hiệu năng](FRONTEND-PERFORMANCE.md#lighthouse-desktop).

## Cách kiểm tra lại

### 1. Chuẩn bị ứng dụng

Dùng bản mã nguồn sạch tại commit cần đối chiếu, Chrome và PostgreSQL riêng cho kiểm thử. Cấu hình Core API theo [hướng dẫn của dự án](../README.md#chạy-dev-không-cần-docker-cho-mã-nguồn). Kiểm tra `CORE_DATABASE_URL` trỏ đúng cơ sở dữ liệu thử trước khi chạy migration và seed. Các lệnh PowerShell dưới đây chạy từ thư mục gốc. Có thể đổi cổng nếu cập nhật đồng bộ địa chỉ ở cả hai cửa sổ.

**Cửa sổ 1 — Core API và dữ liệu mẫu**

```powershell
Remove-Item Env:NODE_ENV -ErrorAction SilentlyContinue
npm ci
$env:API_PORT = '15405'
$env:CLIENT_ORIGIN = 'http://127.0.0.1:4189'
npm run migrate --workspace=@cinema/api
npm run seed --workspace=@cinema/api
npm run dev:api
```

**Cửa sổ 2 — Web production**

Chạy sau khi cửa sổ 1 đã cài xong các gói và API sẵn sàng.

```powershell
Remove-Item Env:NODE_ENV -ErrorAction SilentlyContinue
$env:VITE_API_BASE_URL = 'http://127.0.0.1:15405/api/v1'
npm run build
npm run preview --workspace=@cinema/web -- --host 127.0.0.1 --port 4189 --strictPort
```

Mở `http://127.0.0.1:4189/` và kiểm tra hai danh sách phim đã có dữ liệu. Dùng phim **Con Mắt Thứ Ba** và chọn suất đang mở bán để vào sơ đồ ghế. Đường dẫn có `:id` trong bảng kiểm tra dùng ID do hệ thống tạo.

Tra cứu vé Guest bằng mã mẫu `DEMO0001` và email `demo@example.com` trước khi thay đổi dữ liệu mẫu. Các màn hình có phân quyền cần tài khoản thử đúng vai trò. Ba tệp seed chưa tạo sẵn các tài khoản này. Lần đo dùng tài khoản riêng trong cơ sở dữ liệu tạm và gắn vé mẫu cho Customer sau khi kiểm tra Guest. Khi kiểm tra lại có thể dùng một vé khác thuộc tài khoản Customer.

### 2. Chọn công cụ kiểm tra

**Kiểm tra thủ công.** Chrome DevTools có sẵn các công cụ kiểm tra bố cục, tên truy cập, độ tương phản và dịch chuyển bố cục. Có thể thực hiện các bước này mà không cần cài Playwright. Để quét thêm bằng axe trong Chrome, cài tiện ích axe DevTools, mở thẻ **axe DevTools** trong DevTools và quét toàn trang ở trạng thái cần kiểm tra. Phiên bản và bộ quy tắc của tiện ích có thể khác lần đo gốc.

**Chuẩn bị môi trường tự động như lần đo gốc.** Với Node.js và Google Chrome đã cài trên máy, mở một cửa sổ PowerShell riêng. Cài hai gói trong thư mục tạm ngoài dự án để giữ nguyên các tệp phụ thuộc của CineVN.

```powershell
$tools = Join-Path $env:TEMP ("cinevn-audit-" + (Get-Date -Format yyyyMMdd-HHmmss))
New-Item -ItemType Directory -Path $tools
Set-Location $tools
npm init -y
npm install --save-exact playwright@1.59.1 axe-core@4.14.1
```

Cấu hình `channel: 'chrome'` dùng Google Chrome trên máy nên không cần tải thêm Chromium. Lần đo gốc dùng thư viện Playwright trực tiếp, không cần `playwright.config.ts`. Các lệnh trên chỉ cài công cụ. Script điều khiển 164 lượt chạy ngoài dự án và không nằm trong kho mã nguồn.

### 3. Đối chiếu từng màn hình

1. Trong Chrome DevTools, mở thanh công cụ thiết bị, chọn **Responsive** và đặt chiều rộng theo [bảng kiểm tra](accessibility/before/checks.csv). Dùng chiều cao 800 px ở 360 và 1280 px, 1024 px ở 768 px. Riêng các lượt bổ sung cho quản lý người dùng, sửa phim, hồ sơ Admin và soát vé dùng chiều cao 900 px.
2. Lần lượt bật giao diện tối và sáng. Kiểm tra nội dung, nút thao tác, khả năng cuộn và nhãn. Trong Console, so sánh `document.documentElement.scrollWidth - window.innerWidth` với 0. Kiểm tra riêng các vùng cuộn cục bộ như sơ đồ ghế và bảng quản trị.
3. Trong **Elements → Accessibility**, đối chiếu tên truy cập với chữ hiển thị. Dùng bộ chọn màu của DevTools kiểm tra thêm độ tương phản chữ thường tối thiểu 4,5:1 và chữ lớn 3:1. Khi dùng axe, so sánh mã quy tắc và phần tử bị báo với [kết quả Before](accessibility/before/axe-findings.json).
4. Trở lại trang bằng bàn phím, thực hiện các thao tác trong bảng trên. Kiểm tra thêm chiều ngược bằng Shift+Tab, khả năng nhìn thấy viền focus và thông báo lỗi ngay cạnh trường nhập.
5. Để kiểm tra dịch chuyển, mở từng URL trực tiếp trong phiên mới. Trong **Performance**, chọn ghi và tải lại trang. Không cuộn hoặc nhấp trong lúc tải. Xem từng sự kiện **Layout shifts** và phần tử bị dịch chuyển. Lần đo gốc dùng `PerformanceObserver` từ đầu trang, loại các sự kiện có `hadRecentInput` và đọc kết quả khoảng 1,6 giây sau sự kiện `load`. Lặp lại ba lần ở 360 px để kiểm tra mức độ tái hiện.

Khi so sánh sau khi sửa, giữ cùng dữ liệu, trạng thái đăng nhập, giao diện và kích thước khung nhìn. Ghi riêng commit, trình duyệt và các điều kiện thay đổi giữa hai lần đo.
