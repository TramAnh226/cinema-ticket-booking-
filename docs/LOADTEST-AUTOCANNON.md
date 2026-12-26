# Hướng dẫn Load Test `autocannon` & Chạy lại Playwright E2E (Issue #22)

Tài liệu này mô tả quy trình chạy **Load Test `autocannon`** (tính năng mở rộng +10%) cho 2 API trọng tâm của Core API và chạy lại bộ **Playwright E2E** trên bản release cuối bằng Docker Compose local.

## 1. Mục tiêu hiệu năng

| API | Endpoint | Ngưỡng mục tiêu (mục 3.3) |
| :--- | :--- | :---: |
| Lịch chiếu theo ngày | `GET /api/v1/showtimes?date=YYYY-MM-DD&pageSize=50` | `< 200 ms` |
| Trạng thái ghế suất chiếu | `GET /api/v1/showtimes/:showtimeId/seats` | `< 100 ms` |

## 2. Chạy Load Test `autocannon` trên Docker Compose local

Do Core API mặc định bật rate limit (`GLOBAL_RATE_LIMIT_MAX=120`, `SEAT_POLLING_RATE_LIMIT_MAX=240` mỗi phút/IP), khi chạy load test cần nâng tạm ngưỡng bằng biến môi trường của `docker-compose.yml` (không sửa code production):

```powershell
# 1. Khởi động stack với ngưỡng rate limit dành riêng cho load test
$env:GLOBAL_RATE_LIMIT_MAX = "100000"
$env:SEAT_POLLING_RATE_LIMIT_MAX = "100000"
docker compose up -d --build

# 2. Chạy kịch bản load test (tự phát hiện suất chiếu on_sale, đo 10 / 25 / 50 connections x 15s)
npm run loadtest:autocannon
```

### Đầu ra tự động sinh
Sau khi chạy xong `npm run loadtest:autocannon`, script tự động cập nhật:
- `docs/loadtest-autocannon-results.json` — số liệu JSON đầy đủ (`req/s`, `avg`, `p50`, `p97.5`, `p99`, `errors`, `non2xx`).
- `docs/LOADTEST-AUTOCANNON.md` — bảng kết quả Markdown kèm thông số môi trường.
- `report/figures/tronghieu/autocannon-results.png` — biểu đồ cột độ trễ & throughput độ phân giải 2x sẵn sàng chèn vào LaTeX (`08_kiem-thu_tronghieu.tex`).

### Biến môi trường tùy chọn
- `API_ORIGIN` (mặc định `http://127.0.0.1:4000`)
- `LOADTEST_CONNECTIONS` (mặc định `10,25,50`)
- `LOADTEST_DURATION` (mặc định `15` giây/mức)
- `LOADTEST_WARMUP_SECONDS` (mặc định `3` giây)
- `LOADTEST_DATE`, `LOADTEST_SHOWTIME_ID` (bỏ trống để tự tìm suất `on_sale` từ seed)

## 3. Chạy lại Playwright E2E xác nhận bản release cuối

Sau khi chạy xong load test, khởi động lại stack với cấu hình rate limit chuẩn (hoặc đủ rộng cho 8 ca E2E) và chạy:

```powershell
Remove-Item Env:GLOBAL_RATE_LIMIT_MAX -ErrorAction SilentlyContinue
Remove-Item Env:SEAT_POLLING_RATE_LIMIT_MAX -ErrorAction SilentlyContinue
docker compose up -d --force-recreate api

npm run test:e2e
```

Bộ E2E sẽ chạy đủ **8 test cases / 5 spec files** (`01` đến `05`) phủ toàn bộ 5 luồng nghiệp vụ chính trên bản release cuối.
