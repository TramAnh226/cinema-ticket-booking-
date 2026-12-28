# Đo hiệu năng cho báo cáo Thảo Nguyên (#23)

Snapshot đo ngày **28/12/2026**, mã ứng dụng cuối cùng **`9f2a737`** trên `main`. Đây là đo local, không phải Cloud hoặc SLA production. Bản cập nhật chỉ bổ sung minh chứng và số liệu báo cáo; không chỉnh thuật toán hoặc index ứng dụng để làm đẹp số đo.

## Môi trường và phạm vi

- Windows 10.0.26300; Ryzen 5 6600HS, 12 logical CPUs; hệ điều hành báo ~14 GiB RAM.
- Docker Compose riêng, PostgreSQL 17, Node 22 Alpine cho services, Vite production build phục vụ bằng Nginx. Node phía máy đo: 24.15.0.
- Seed từ snapshot cuối: 15 phim, 2 rạp, 6 phòng, 320 ghế, 4 suất, 1 booking. Stack đang sử dụng của người dùng không bị thay dữ liệu.
- Lighthouse 13.9.1, Chrome Launcher 1.2.3, Playwright Chromium revision 1223; LHR ghi nhận runtime user-agent `HeadlessChrome/148.0.0.0`. Desktop 1350×940, simulated throttling: RTT 40 ms, 10,240 Kbps, CPU slowdown 1. Ba tiến trình Chrome mới/trang, chưa đăng nhập. LHR có cả user-agent host và user-agent giả lập của preset; không nhầm revision của Playwright với phiên bản Chromium.
- Cổng đo riêng: web 15173, API 14000, PostgreSQL 55434. Riêng phép đo HTTP nâng `GLOBAL_RATE_LIMIT_MAX=10000` trong environment của container benchmark; cấu hình repo không đổi. Lighthouse đo với giới hạn mặc định.

## Kết quả

### SQL thực tế từ model

Một warm-up + 10 mẫu/câu lệnh, `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)`. Trung vị là trung bình hai mẫu giữa; p95 theo nearest rank. Bảng là **Execution Time của câu lấy dữ liệu chính**; JSON còn lưu count/genre queries, Planning Time, từng mẫu, plan và buffers. Không coi tổng thời gian SQL là thời gian HTTP.

| Dataset | Câu chính | Trước 3 index (ms) | Sau 3 index (ms) |
| --- | --- | ---: | ---: |
| Demo | Movie list | 0.116 | 0.142 |
| Demo | Showtime list | 0.307 | 0.237 |
| Demo | Seat status (55 ghế) | 0.653 | 0.555 |
| Thêm 5.000 booking lịch sử | Movie list | 0.152 | 0.104 |
| Thêm 5.000 booking lịch sử | Showtime list | 0.315 | 0.204 |
| Thêm 5.000 booking lịch sử | Seat status (55 ghế) | 0.646 | 0.485 |

Chỉ bỏ/tạo lại ba index trong migration `202612240001_add_dashboard_query_indexes.js`. Giữ PK/unique và index khác. Thực hiện trong transaction trên schema test ngẫu nhiên; rollback và dọn schema kể cả khi lỗi. Không chạy `DROP INDEX` trên DB ứng dụng.

Bộ tổng hợp có 5.004 suất, 5.001 booking/booking-seat; số phim/phòng/ghế vật lý không tăng. Dữ liệu thêm là lịch sử tổng hợp, không mô phỏng phân bố production. Câu danh sách suất vẫn chọn một ngày tương lai; câu ghế chọn một suất 55 ghế. Pha trước chạy trước pha sau, cache ấm; không ngẫu nhiên hóa thứ tự pha, không đo cold-cache. Kết quả **không chứng minh cả ba index luôn tăng tốc**. Movie list là đối chứng không bị ba index này tác động trực tiếp; chênh lệch nhỏ phản ánh dao động đo. Truy vấn ghế ở bộ tổng hợp còn chậm hơn sau index.

### HTTP một client tuần tự

Ba warm-up + 20 mẫu thành công; đọc hết response body. p95 là mẫu thứ 19/20 khi sắp tăng. Nếu HTTP không 2xx, script dừng thay vì tính phản hồi lỗi vào kết quả.

| Đường đi | Median (ms) | p95 (ms) |
| --- | ---: | ---: |
| Movie list API | 8.54 | 80.24 |
| Showtime list API | 9.21 | 160.21 |
| Seat-status API | 10.04 | 17.92 |
| CSR: HTML rồi detail API | 9.62 | 13.85 |
| SSR: share HTML | 17.42 | 27.93 |

Ngưỡng đề: API list <200 ms, seat status <100 ms. Đạt trên seed/local/một client này; chưa phải kiểm thử tải đồng thời. Không chạy autocannon trong đợt này.

CSR HTTP chỉ gồm HTML + movie detail API, không gồm tải JS/CSS, render hoặc các request suất chiếu. SSR HTML có cả lịch chiếu; hai đường đi không có payload/chức năng tương đương. Với snapshot này, CSR có median 9.62 ms và SSR 17.42 ms; chênh lệch chỉ mô tả hai đường đo khác payload, không phải kết luận CSR render nhanh hơn SSR. Body bytes trong JSON là byte đã giải nén bởi fetch, không phải wire bytes.

### Lighthouse và bundle

| Trang | Điểm median (min–max) | FCP median ms | LCP median ms | TBT median ms | CLS median | JS gzip byte | CSS ngoài gzip byte |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Home CSR | 71 (70–83) | 289 | 842 | 800 | 0.000212 | 192550 | 18130 |
| Movie CSR | 94 (76–97) | 244 | 542 | 197 | 0 | 189939 | 18130 |
| Movie SSR | 100 (93–100) | 231 | 329 | 11 | 0 | 0 | 0 |

Metric lấy trung vị riêng từng cột. Screenshot là lượt có **điểm** trung vị, nên metric trong ảnh có thể khác median riêng của bảng. Giữ đủ ba lượt; Home dao động 70–83 điểm và Movie CSR dao động 76–97 điểm trong môi trường đo này. Movie CSR có CLS trung vị 0 qua ba lượt. SSR có ít UI/chức năng hơn SPA, không có React hydration; so sánh này chỉ áp dụng hai trang hiện hữu.

Bundle đo các script/stylesheet thực tải đến `networkidle` trong browser context mới, không tương tác; gzip mức 9 từng tài nguyên rồi cộng. Gồm entry, vendor và lazy chunk của route đang mở. Không cộng toàn bộ `dist/assets/*.js`. Không gồm HTML/header/ảnh/font. 1 kB = 1000 byte; hai route được đo dưới 250 kB kể cả cộng CSS ngoài. SSR có CSS inline trong HTML, nên CSS ngoài = 0. Không mở rộng kết luận sang mọi route admin/checkout.

## Tái lập

1. Checkout commit ứng dụng đã ghi, `npm ci`, dựng stack demo riêng với khóa service hợp lệ; build SPA production. Nếu chạy song song stack khác, đổi cả Compose project, container names, ports, frontend build args, `CLIENT_ORIGIN` và `PUBLIC_API_URL`. Không dùng volume của stack thật. Lưu cấu hình khác mặc định cùng số đo.
2. Cài công cụ đo bên ngoài dependency ứng dụng:

```powershell
npm.cmd install --prefix ../perf-tools --no-audit --no-fund lighthouse@13.9.1 chrome-launcher@1.2.3
npx.cmd playwright install chromium
$env:PERF_TOOLS_DIR = '../perf-tools'
$env:CHROME_PATH = '<đường dẫn chrome hoặc chrome-headless-shell executable>'
$env:PERF_COMMIT = '9f2a737' # Đổi thành đúng commit ứng dụng nếu đo lại.
$env:PERF_OUTPUT_DIR = 'tmp/performance' # Tránh ghi đè snapshot đã review.
$env:MOVIE_SLUG = 'bat-ca-ba-tay-2026'
$env:WEB_ORIGIN = 'http://localhost:15173'
$env:API_ORIGIN = 'http://localhost:14000'
node scripts/benchmark-browser.mjs
```

3. Chạy SQL trên DB riêng đã tạo, có tên kết thúc `_test`. Tài khoản test phải tạo được schema/extension cần cho migration. Script tự migrate/seed schema ngẫu nhiên, thêm dữ liệu tổng hợp và dọn schema. Không dùng URL DB dev/production:

```powershell
$env:PERF_TEST_DATABASE_URL = 'postgresql://postgres:<test-password>@127.0.0.1:55434/cinema_performance_test'
node scripts/benchmark-database.mjs
```

4. Đo HTTP riêng sau khi các benchmark khác dừng. Trên stack benchmark, tăng quota toàn cục lên 10.000/phút hoặc điều chỉnh số request/môi trường tương ứng và ghi lại; không sửa quota deployment:

```powershell
node scripts/benchmark-http.mjs
```

Giữ Lighthouse, SQL và HTTP chạy lần lượt; không build/chạy test CPU nặng cùng lúc. Seed/current date, phiên bản trình duyệt, tải nền, cache và Docker đều có thể làm kết quả thay đổi. Pin đúng browser version nếu cần so sánh sát snapshot.

## Minh chứng lưu kèm snapshot

- [database.json](../report/figures/thaonguyen/performance/database.json): SQL/bindings, mọi mẫu, plan/buffers, số dòng hai dataset và phiên bản PostgreSQL.
- [http.json](../report/figures/thaonguyen/performance/http.json): URL, mọi mẫu, tổng thời gian/TTFB từng request và decoded bytes.
- [browser.json](../report/figures/thaonguyen/performance/browser.json): môi trường, cấu hình, mọi điểm/metric, danh sách asset và gzip bytes.
- `*.lhr.json.gz`: 9 báo cáo Lighthouse nguyên bản nén gzip; giải nén để kiểm tra đầy đủ audit. Không sửa các giá trị report.
- `*-lighthouse.png`: ảnh báo cáo đại diện; `home.png`, `movie-csr.png`, `movie-ssr.png`: trang đã đo.
- Script cũng tạo HTML báo cáo; các tệp HTML lớn được bỏ qua Git vì đã giữ LHR gốc và screenshot.

Nguồn phương pháp: [PostgreSQL 17 EXPLAIN](https://www.postgresql.org/docs/17/using-explain.html), [Lighthouse performance scoring](https://developer.chrome.com/docs/lighthouse/performance/performance-scoring), [React lazy](https://react.dev/reference/react/lazy).
