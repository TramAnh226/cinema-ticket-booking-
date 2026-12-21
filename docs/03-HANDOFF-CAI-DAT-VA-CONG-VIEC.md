# Handoff — Hướng dẫn Cài đặt Môi trường & Quy trình Làm việc cho Thành viên

Chào mừng các bạn đến với dự án **Cinema Ticket Booking System**! Tài liệu này giúp cả nhóm (Trâm Anh, Hoàng Nhi, Anh Thư, Trọng Hiếu, Thảo Nguyên) cài đặt môi trường trong **10–15 phút** và nắm rõ quy trình làm việc trên Git.

---

## 1. Yêu cầu phần mềm trên máy cá nhân

1. **Node.js `>= 22 LTS`** (nên dùng `v22` hoặc `v24`, đi kèm `npm >= 10`) — kiểm tra: `node -v`
2. **Git** — kiểm tra: `git --version`
3. **Docker Desktop** (đã bật Docker Compose v2) — kiểm tra: `docker compose version`
4. **VS Code** (khuyên dùng extension: ESLint, Prettier, Tailwind CSS IntelliSense)

---

## 2. Bước 1 — Clone Repo & Cài đặt ban đầu

```bash
# 1. Clone repository về máy
git clone https://github.com/TramAnh226/cinema-ticket-booking-.git
cd cinema-ticket-booking-

# 2. Kiểm tra đang ở nhánh main và cài toàn bộ dependencies của monorepo
git checkout main
npm install

# 3. Tạo file biến môi trường .env từ mẫu
# Windows PowerShell:
Copy-Item .env.example .env
# macOS / Linux:
# cp .env.example .env

# 4. Sinh cặp khóa Ed25519 dùng cho Service Token (Core API -> Notification Service)
npm run keys:ed25519
```
> **Quan trọng:** Copy 2 dòng `SERVICE_TOKEN_PRIVATE_KEY_PEM=...` và `SERVICE_TOKEN_PUBLIC_KEY_PEM=...` vừa in ra màn hình, dán thay vào 2 dòng tương ứng trong file `.env` của bạn. **Tuyệt đối không commit file `.env` lên Git.**

---

## 3. Bước 2 — Khởi chạy hệ thống bằng Docker hoặc Local Dev

### Cách A: Chạy toàn bộ bằng Docker Compose (giống môi trường chấm bài)
```bash
docker compose up --build
```
Sau khi các container `healthy`, kiểm tra nhanh các địa chỉ:
* **Front-end SPA:** http://localhost:5173
* **Core API Health:** http://localhost:4000/health
* **Swagger UI (OpenAPI 3.1):** http://localhost:4000/api-docs
* **SSR Trang chia sẻ:** http://localhost:4000/share/movies/demo-movie
* **Payment Service Health:** http://localhost:4001/health
* **Notification Service Health:** http://localhost:4002/health
* **Mailpit (hộp thư giả lập xem email & QR):** http://localhost:8025

### Cách B: Chạy Database + Mailpit bằng Docker, chạy Code bằng Node (`--watch`) để dev nhanh
```bash
# Terminal 1: Chỉ bật Postgres + Mailpit
docker compose up -d postgres mailpit

# Terminal 2..5 (chạy service bạn phụ trách):
npm run dev:api
npm run dev:payment
npm run dev:notification
npm run dev:web
```

---

## 4. Bước 3 — Các lệnh kiểm tra chất lượng trước khi tạo Pull Request

Mỗi thành viên **bắt buộc** chạy các lệnh sau ở local trước khi đẩy nhánh và mở PR:

```bash
# 1. Kiểm tra ESLint toàn bộ monorepo
npm run lint

# 2. Chạy toàn bộ Unit / Integration / RTL tests ở các workspace
npm test

# 3. Xuất và kiểm tra chuẩn OpenAPI 3.1 (bắt buộc nếu có sửa API hoặc Zod schema)
npm run openapi:export
npm run openapi:lint

# 4. Kiểm tra build Front-end SPA
npm run build
```

---

## 5. Quy trình Git, Tên nhánh chuẩn & Phân quyền Review/Merge

> **Quy tắc vàng:**
> * **KHÔNG push trực tiếp lên `main`**. Mọi thay đổi đều phải đi qua nhánh riêng + Pull Request.
> * **Trâm Anh (Leader)** điều phối tiến độ, kiến trúc và giải đáp kỹ thuật chung.
> * **Trọng Hiếu (PR Co-Reviewer)** kiểm tra chéo logic, test case và tiêu chuẩn code trên PR trước khi merge (riêng PR của Trọng Hiếu do Hoàng Nhi trực tiếp review).
> * **Hoàng Nhi (PR Maintainer chính)** review cuối cùng, kiểm tra GitHub Actions CI xanh và bấm **Squash and merge** (hoặc Merge) vào `main`.

### Quy định tên nhánh cố định của 5 thành viên:
Cấu trúc chung: `<loại>/<prefix-thành-viên>-<tên-ngắn-task>` (`<loại>` gồm: `feat`, `fix`, `test`, `docs`, `chore`). Mỗi tuần tách nhánh mới từ `main` mới nhất; sau khi PR được merge vào `main` thì xóa nhánh cũ để tránh xung đột.

| Thành viên | Prefix nhánh cố định | Nhánh Tuần 1 | Nhánh Tuần 2 | Nhánh Tuần 3 | Nhánh Tuần 4 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Trâm Anh** | `tramanh` | `feat/tramanh-auth-rbac` | `feat/tramanh-webhook-ed25519-users` | `test/tramanh-security-audit` | `docs/tramanh-report-final` |
| **Hoàng Nhi** | `hoangnhi` | `feat/hoangnhi-master-data` | `feat/hoangnhi-admin-showtime-ops` | `test/hoangnhi-openapi-integration` | `chore/hoangnhi-cloud-deploy` |
| **Anh Thư** | `anhthu` | `feat/anhthu-movies-search-be-fe` | `feat/anhthu-seat-hold-checkout` | `test/anhthu-seat-rtl-lighthouse` | `docs/anhthu-screenshots-demo` |
| **Trọng Hiếu** | `tronghieu` | `feat/tronghieu-showtime-seat-api` | `feat/tronghieu-booking-lookup-cancel` | `test/tronghieu-unit-playwright-e2e` | `test/tronghieu-autocannon-loadtest` |
| **Thảo Nguyên** | `thaonguyen` | `feat/thaonguyen-soa-services` | `feat/thaonguyen-checkin-qr-ssr` | `feat/thaonguyen-analytics-explain` | `feat/thaonguyen-seed-realtime` |

*(Nếu phát sinh task nhỏ hoặc sửa lỗi giữa tuần, dùng đúng prefix của mình, ví dụ: `fix/anhthu-seatmap-mobile`, `fix/tronghieu-seat-lock`).*

### Quy trình tạo nhánh & gửi PR chuẩn cho mỗi đầu việc:
```bash
# 1. Luôn cập nhật main mới nhất trước khi tách nhánh
git checkout main
git pull origin main

# 2. Tạo nhánh theo quy ước: <loại>/<ten-thanh-vien>-<ten-ngan-task>
# Ví dụ: feat/anhthu-seatmap-ui, fix/tronghieu-seat-lock, test/tramanh-security
git checkout -b feat/tenban-ten-task

# 3. Code và commit thường xuyên với commit message rõ ràng (Conventional Commits)
git add .
git commit -m "feat(api): implement seat hold ttl and locking"

# 4. Đồng bộ lại main nếu có người khác vừa merge trong lúc bạn đang code
git fetch origin
git rebase origin/main   # hoặc git merge origin/main

# 5. Chạy kiểm tra ở mục 4 (lint, test, openapi, build) rồi push nhánh
git push -u origin feat/tenban-ten-task
```
6. Mở **Pull Request** trên GitHub nhắm vào `main`, điền đầy đủ checklist trong template và tag **Trọng Hiếu** (kiểm chéo) cùng **Hoàng Nhi** (review & merge).

### Quy tắc kích thước và phạm vi PR
- Mỗi PR một mục tiêu có thể merge độc lập. Khi một chức năng gồm nhiều phần (BE, FE, test PG, OpenAPI), ưu tiên tách thành các PR nhỏ theo từng phần có thể kiểm riêng; nhánh phụ dùng đúng prefix của mình theo quy ước ở trên.
- Không thêm chức năng mới vào PR đã mở; việc mới đi vào nhánh và PR mới, tách từ `origin/main`.
- PR phụ thuộc PR khác: đặt base vào nhánh của PR trước, ghi `Phụ thuộc #<số>` trong mô tả và đổi base về `main` khi PR trước đã merge.
- Thay đổi dùng chung giữa các dịch vụ (tên trường, mã lỗi, tên template, định dạng ID) chốt trên hợp đồng API hoặc issue trước khi mở PR.
- Gộp `origin/main` vào nhánh thường xuyên để tránh xung đột lớn cuối kỳ.
- Nếu PR không thể tách, ghi lý do trong mô tả để người review biết trước.

---

## 6. Cấu trúc thư mục cần biết khi bắt tay vào code

```text
cinema-ticket-booking/
├── packages/shared/          # Dùng chung FE & BE (Zod schemas, formatters, quy tắc ghế lẻ)
├── apps/web/                 # React 19 SPA (Data Router, TanStack Query, Tailwind 4, Flux)
├── services/api/             # Core Express 5 API + Swagger UI + SSR /share
├── services/payment/         # Mock Payment Service + Webhook HMAC
├── services/notification/    # Notification Service + Ed25519 + QR + Mailpit
├── docker/postgres/          # Script init 3 database tách biệt
└── docs/                     # Tổng quan hệ thống, Phân công 4 tuần, Handoff
```

### Quy ước kiến trúc MVC trong `services/*/src` (theo slide Tuần 09 & 10)
```text
src/
├── server.js          # Đọc cấu hình cổng, gọi app.listen
├── app.js             # Lắp ráp middleware chung + mount routes + errorHandler
├── config/            # Biến môi trường, logger
├── db/                # Kết nối Knex (1 pool dùng chung), migrations, seeds
├── middlewares/       # Auth/RBAC, validate, security, errorHandler
├── routes/            # Ánh xạ URL -> middleware -> controller action (v1.routes.js, share.routes.js...)
├── controllers/       # Tiếp nhận req, gọi model/service, trả res (controllers/api/* cho REST JSON)
├── models/            # Truy vấn Knex & quy tắc thực thể (không đụng req/res/status)
└── services/          # (Tùy chọn) Nghiệp vụ phối hợp nhiều model hoặc gọi dịch vụ ngoài
```

---

## 7. Tài khoản Demo dự kiến (sẽ được Seed ở Tuần 1–2)

*(Trâm Anh và Hoàng Nhi cập nhật mật khẩu demo chuẩn vào bảng này ngay khi hoàn thành script `seed` ở Tuần 1 để giảng viên và cả nhóm dùng chung).*

| Vai trò | Email mẫu | Ghi chú phạm vi |
| :--- | :--- | :--- |
| `admin` | `admin@cinevn.local` | Toàn quyền hệ thống |
| `manager` | `manager.hcm@cinevn.local` | Quản lý cụm rạp TP.HCM |
| `staff` | `staff.hcm@cinevn.local` | Soát vé cụm rạp TP.HCM |
| `customer` | `customer@cinevn.local` | Đặt vé & xem lịch sử |
| `guest` | *(Không cần đăng nhập)* | Đặt vé trực tiếp & tra cứu bằng mã đặt chỗ |

---

## 8. Bảng tóm tắt nhiệm vụ khởi động ngay trong Tuần 1 (FE + BE)

* **Trâm Anh:** **BE** migrations Auth (`users`, `refresh_tokens`, `cinema_staff_assignments`) + API Auth/RBAC; **FE** trang Đăng nhập, Đăng ký, Xác thực email nối `AuthContext` (JWT lưu RAM).
* **Hoàng Nhi:** Bật Branch Protection trên GitHub (`main` requires PR + CI); **BE** migrations, CRUD API + Seed cho Cụm rạp, Phòng chiếu/Ghế, Bảng giá, Combo; **FE** khung Admin + trang Cụm rạp/Phòng chiếu cơ bản.
* **Anh Thư:** **BE** migrations, CRUD API + Seed cho Thể loại & Phim + API Tìm kiếm Autocomplete/Lọc phim; **FE** layout responsive mobile-first, bộ component shadcn/ui cơ bản, Trang chủ & Tìm kiếm phim.
* **Trọng Hiếu:** Kiểm chéo các PR Tuần 1 hỗ trợ Hoàng Nhi; **BE** migrations Suất chiếu & Đặt vé + API Lịch chiếu & Trạng thái ghế (`< 100ms`); **FE** trang Chi tiết phim hiển thị lịch chiếu.
* **Thảo Nguyên:** Hoàn thiện DB + giao diện giả lập `services/payment` (HMAC webhook) và DB + Nodemailer/Mailpit cho `services/notification` (Ed25519).
