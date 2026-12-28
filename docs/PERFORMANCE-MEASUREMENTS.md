# Đo hiệu năng cho báo cáo Thảo Nguyên (#23)

Snapshot đo ngày **28/12/2026**, mã ứng dụng cuối cùng **`9f2a737`** trên `main`. Đây là đo local, không phải Cloud hoặc SLA production. Bản cập nhật chỉ bổ sung minh chứng và số liệu báo cáo; không chỉnh thuật toán hoặc index ứng dụng để làm đẹp số đo.

## Môi trường và phạm vi

- Windows 10.0.26300; Ryzen 5 6600HS, 12 logical CPUs; hệ điều hành báo ~14 GiB RAM.
- Docker Compose riêng, PostgreSQL 17, Node 22 Alpine cho services, Vite production build phục vụ bằng Nginx. Node phía máy đo: 24.15.0.
- Bộ demo trong schema test của benchmark SQL có 15 phim, 2 rạp, 6 phòng, 320 ghế, 4 suất, 1 booking theo `database.json`. HTTP, Lighthouse và bundle dùng stack Docker Compose benchmark được migrate/seed riêng; dữ liệu SQL tổng hợp không được nạp vào stack này. Artifact HTTP/browser không lưu số đếm đầy đủ các bảng, nên số đếm SQL không được dùng để khẳng định quy mô dữ liệu trên stack. Stack đang sử dụng của người dùng không bị thay dữ liệu.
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

Bộ tổng hợp có 5.004 suất, 5.001 booking/booking-seat; số phim/phòng/ghế vật lý không tăng. Dữ liệu thêm là lịch sử tổng hợp, không mô phỏng phân bố production. Câu danh sách suất vẫn chọn một ngày tương lai; câu ghế chọn một suất 55 ghế. Pha trước chạy trước pha sau, cache ấm; không ngẫu nhiên hóa thứ tự pha, không đo cold-cache. Kết quả **không chứng minh cả ba index luôn tăng tốc**. Movie list là đối chứng không bị ba index này tác động trực tiếp; chênh lệch nhỏ phản ánh dao động đo. Truy vấn ghế ở bộ tổng hợp có trung vị giảm từ 0.646 xuống 0.485 ms sau khi tạo index.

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
| Home CSR | 95 (79–100) | 300 | 729 | 173 | 0.000212 | 192550 | 18130 |
| Movie CSR | 100 (100–100) | 300 | 656 | 2 | 0.008394 | 189939 | 18130 |
| Movie SSR | 100 (100–100) | 210 | 296 | 0 | 0 | 0 | 0 |

Các cột dùng trung vị riêng của ba lượt đo mới nhất lúc 09:02 UTC ngày 28/12/2026; thời gian làm tròn đến ms. Home đạt 79, 95, 100 điểm; Movie CSR và SSR đều đạt 100 cả ba lượt. Home đạt ngưỡng ≥80 theo trung vị nhưng một lượt 79 chưa đạt. CLS Movie CSR trung vị 0.008394, dao động 0.008394–0.008411. Ảnh minh chứng là lượt 2 của từng trang, nên metric ảnh có thể khác trung vị từng cột. SSR có ít UI/chức năng hơn SPA, không có React hydration.

Bundle đo các script/stylesheet thực tải đến `networkidle` trong browser context mới, không tương tác; gzip mức 9 từng tài nguyên rồi cộng. Gồm entry, vendor và lazy chunk của route đang mở. Không cộng toàn bộ `dist/assets/*.js`. Không gồm HTML/header/ảnh/font. 1 kB = 1000 byte; hai route được đo dưới 250 kB kể cả cộng CSS ngoài. SSR có CSS inline trong HTML, nên CSS ngoài = 0. Không mở rộng kết luận sang mọi route admin/checkout.

## Đo đối chiếu Lighthouse

Đo lại ngày 28/12/2026 lúc 09:02 UTC trên image benchmark đã build từ `9f2a737`, dùng cùng script, Lighthouse 13.9.1, preset Desktop và Playwright Chromium revision 1223 (`HeadlessChrome/148.0.0.0`). Stack biệt lập đã được dựng lại, bốn URL web/API trả HTTP 200 trước khi đo. Không chạy build hoặc benchmark CPU khác trong chín lượt đo. Không thu thập CPU utilization hay danh sách tiến trình nền, nên chưa xác định được nguyên nhân long task 846 ms có nguồn `Unattributable` trong lượt Home thứ hai của snapshot gốc.

| Trang | Ba điểm Performance | Điểm median | TBT median ms | CLS median |
| --- | --- | ---: | ---: | ---: |
| Home CSR | 79, 95, 100 | 95 | 173 | 0.000212 |
| Movie CSR | 100, 100, 100 | 100 | 2 | 0.008394 |
| Movie SSR | 100, 100, 100 | 100 | 0 | 0 |

Home đạt mục tiêu ≥80 theo trung vị trong lần đối chiếu, nhưng lượt 79 cho thấy chưa ổn định ở mọi lượt. Snapshot gốc có median 71, chưa đạt mục tiêu đó. CLS Movie CSR bằng 0 chỉ mô tả ba lượt gốc, không bảo đảm mọi lần đo đều bằng 0. Cả chín LHR mới không có runtime error hoặc run warning; bước thu thập bundle không ghi nhận tài nguyên lỗi. Bảng Lighthouse và hình trong chương 02/09 dùng kết quả mới nhất này. Kết quả Lighthouse cũ chỉ lưu trong repo để đối chiếu. Kết quả mới và đủ chín LHR được lưu riêng tại [performance-rerun/browser.json](../report/figures/thaonguyen/performance-rerun/browser.json).

## Tái lập

1. Từ thư mục gốc của commit `9f2a737`, chạy `npm ci`. Trong một phiên PowerShell mới, dùng Docker Compose hỗ trợ `!override` để dựng riêng PostgreSQL, API và web. Ba cổng dưới đây phải còn trống. Giữ nguyên phiên này cho các bước sau. File env rỗng để Compose dùng cấu hình development cho dữ liệu demo, tránh đọc `.env` của stack dev.

```powershell
$project = "cinema-perf-$([guid]::NewGuid().ToString('N').Substring(0,8))"
$emptyEnv = New-TemporaryFile
$override = New-TemporaryFile
@'
services:
  postgres:
    container_name: ${COMPOSE_PROJECT_NAME}-postgres
    ports: !override ["127.0.0.1:55434:5432"]
  api-migrate:
    environment: &origins
      CLIENT_ORIGIN: http://localhost:15173
      PUBLIC_API_URL: http://localhost:14000
  api:
    container_name: ${COMPOSE_PROJECT_NAME}-api
    ports: !override ["127.0.0.1:14000:4000"]
    environment: *origins
  web:
    container_name: ${COMPOSE_PROJECT_NAME}-web
    ports: !override ["127.0.0.1:15173:8080"]
    build:
      args:
        VITE_API_BASE_URL: http://localhost:14000/api/v1
'@ | Set-Content $override.FullName -Encoding ascii
$dc = @('compose', '-p', $project, '--env-file', $emptyEnv.FullName,
        '-f', 'docker-compose.yml', '-f', $override.FullName)
docker @dc up -d --build --wait web
if ($LASTEXITCODE -ne 0) { throw 'Kiểm tra docker @dc ps -a và docker @dc logs web api' }
```

2. Cài công cụ đo bên ngoài dependency ứng dụng. Để đối chiếu snapshot trên Windows, dùng `chrome.exe` của Playwright Chromium 1223. Nếu chưa có bản đó, dùng hai dòng thay thế bên dưới và ghi lại phiên bản thực tế trong `browser.json`. Lệnh cài Chromium theo lockfile của repo có thể tải revision khác.

```powershell
npm.cmd install --prefix ../perf-tools --no-audit --no-fund lighthouse@13.9.1 chrome-launcher@1.2.3
$env:CHROME_PATH = "$env:LOCALAPPDATA/ms-playwright/chromium-1223/chrome-win64/chrome.exe"
# Thay cho dòng CHROME_PATH ở trên nếu dùng Chromium theo lockfile:
# npx.cmd playwright install chromium
# $env:CHROME_PATH = node -p "require('playwright').chromium.executablePath()"
if (!(Test-Path -LiteralPath $env:CHROME_PATH -PathType Leaf)) { throw 'Kiểm tra CHROME_PATH' }
$env:PERF_TOOLS_DIR = '../perf-tools'
$env:PERF_COMMIT = '9f2a737' # Đổi theo commit ứng dụng nếu đo bản khác.
$env:PERF_OUTPUT_DIR = "tmp/$project"
$env:MOVIE_SLUG = 'bat-ca-ba-tay-2026'
$env:WEB_ORIGIN = 'http://localhost:15173'
$env:API_ORIGIN = 'http://localhost:14000'

foreach ($url in @(
  "$env:WEB_ORIGIN/"
  "$env:WEB_ORIGIN/movies/$env:MOVIE_SLUG"
  "$env:API_ORIGIN/api/v1/movies/by-slug/$env:MOVIE_SLUG"
  "$env:API_ORIGIN/share/movies/$env:MOVIE_SLUG"
)) {
  $status = curl.exe --silent --show-error --max-time 10 -o NUL -w '%{http_code}' $url
  if ($LASTEXITCODE -ne 0 -or $status -ne '200') { throw "$url (HTTP $status)" }
  Write-Host "$status $url"
}
node scripts/benchmark-browser.mjs
```

**Nếu gặp `CHROME_INTERSTITIAL_ERROR`**, Chrome đã hiển thị trang lỗi. Loại lượt đó khỏi báo cáo và chạy lại đủ ba lượt/trang sau khi xử lý. Kiểm tra bốn URL trên từ máy chạy Chrome. HTTP `000` nghĩa là curl chưa nhận được mã HTTP. Dùng `docker @dc ps -a` để kiểm tra stack còn chạy và mapping `15173 → 8080`, `14000 → 4000`. Sau khi dọn stack phải dựng lại từ bước 1. Nếu cả bốn URL trả 200, mở URL gặp lỗi trong Chrome để xem mã lỗi cụ thể. Kiểm tra request API trong LHR vì Nginx có thể trả HTML SPA thành công ngay cả khi API lỗi.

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

Sau khi đo xong, kiểm tra `$project` đúng là project tạm vừa tạo rồi dọn cả volume dữ liệu demo của project này. Giữ thư mục kết quả ngoài Git khi chỉ chạy đối chiếu.

```powershell
docker @dc down -v
Remove-Item -LiteralPath $override.FullName, $emptyEnv.FullName
```

## Minh chứng lưu kèm

SQL và HTTP dùng các JSON trong `performance/`. Lighthouse và bundle hiện hành dùng `performance-rerun/browser.json`, chín LHR và ba ảnh báo cáo trong cùng thư mục. Các tệp browser/LHR/ảnh cũ dưới `performance/` là dữ liệu lưu trữ, không dùng làm số liệu hiện hành của PDF.

- [database.json](../report/figures/thaonguyen/performance/database.json): SQL/bindings, mọi mẫu, plan/buffers, số dòng hai dataset và phiên bản PostgreSQL.
- [http.json](../report/figures/thaonguyen/performance/http.json): URL, mọi mẫu, tổng thời gian/TTFB từng request và decoded bytes.
- [browser.json](../report/figures/thaonguyen/performance/browser.json): môi trường, cấu hình, mọi điểm/metric, danh sách asset và gzip bytes.
- `*.lhr.json.gz`: 9 báo cáo Lighthouse nguyên bản nén gzip; giải nén để kiểm tra đầy đủ audit. Không sửa các giá trị report.
- `*-lighthouse.png`: ảnh báo cáo đại diện; `home.png`, `movie-csr.png`, `movie-ssr.png`: trang đã đo.
- Script cũng tạo HTML báo cáo; các tệp HTML lớn được bỏ qua Git vì đã giữ LHR gốc và screenshot.

Nguồn phương pháp: [PostgreSQL 17 EXPLAIN](https://www.postgresql.org/docs/17/using-explain.html), [Lighthouse performance scoring](https://developer.chrome.com/docs/lighthouse/performance/performance-scoring), [React lazy](https://react.dev/reference/react/lazy).
