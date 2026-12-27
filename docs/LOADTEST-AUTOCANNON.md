# Báo cáo Load Test `autocannon` — API Lịch chiếu & Trạng thái ghế

- **Thời điểm đo:** 2026-12-26T12:55:33.345Z
- **Môi trường:** win32 (x64) · Node.js v24.21.0 · CPU 12 luồng
- **API Origin:** `http://127.0.0.1:4000`
- **Dữ liệu đo:** ngày `2026-12-28`, suất chiếu `51cd1ccd-61a7-4e1d-8c90-f92dd47ca40b` (55 ghế)
- **Cấu hình:** warm-up 3s, đo 15s/mức với các mức đồng thời `10, 25, 50` connections.

## Lệnh tái lập trên Docker Compose local

```powershell
$env:GLOBAL_RATE_LIMIT_MAX = "100000"
$env:SEAT_POLLING_RATE_LIMIT_MAX = "100000"
docker compose up -d
npm run loadtest:autocannon
```

## Kết quả đo chi tiết

### API Lịch chiếu (Showtimes List) (`/api/v1/showtimes?date=2026-12-28&pageSize=50` — mục tiêu < 200 ms)

| Connections | Tổng req | Req/s (avg) | Latency avg (ms) | p50 (ms) | p97.5 (ms) | p99 (ms) | Lỗi / 429 | Đạt mục tiêu (p97.5) |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |
| 10 | 10,034 | 668.9 | 14.5 | 14.0 | 24.0 | 28.0 | 0 (0) | Đạt |
| 25 | 8,257 | 550.5 | 44.9 | 41.0 | 74.0 | 78.0 | 0 (0) | Đạt |
| 50 | 9,478 | 631.9 | 78.5 | 74.0 | 122.0 | 140.0 | 0 (0) | Đạt |

### API Trạng thái ghế (Seat Status) (`/api/v1/showtimes/51cd1ccd-61a7-4e1d-8c90-f92dd47ca40b/seats` — mục tiêu < 100 ms)

| Connections | Tổng req | Req/s (avg) | Latency avg (ms) | p50 (ms) | p97.5 (ms) | p99 (ms) | Lỗi / 429 | Đạt mục tiêu (p97.5) |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |
| 10 | 12,927 | 861.8 | 11.1 | 11.0 | 16.0 | 18.0 | 0 (0) | Đạt |
| 25 | 13,824 | 921.6 | 26.6 | 26.0 | 36.0 | 39.0 | 0 (0) | Đạt |
| 50 | 10,709 | 713.9 | 69.5 | 67.0 | 108.0 | 112.0 | 0 (0) | Cần kiểm tra |

## Biểu đồ xuất cho báo cáo LaTeX

- Ảnh biểu đồ: `report/figures/tronghieu/autocannon-results.png`
- Dữ liệu JSON gốc: `docs/loadtest-autocannon-results.json`

