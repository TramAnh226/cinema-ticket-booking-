# Sườn Báo cáo LaTeX — Cinema Ticket Booking System

## 1. Cách biên dịch

- **Overleaf:** Nén toàn bộ thư mục `report/` thành `.zip` và tải lên Overleaf; chọn Compiler là `pdfLaTeX`, TeX Live mới nhất (hỗ trợ `biber`).
- **VS Code / terminal:** trong thư mục `report/`, chạy lần lượt `pdflatex main`, `bibtex main`, `pdflatex main`, `pdflatex main`.

## 2. Quy tắc cho tệp thành viên

- Mỗi thành viên chỉ chỉnh sửa tệp được phân công trong `sections/`, `figures/<prefix>/` và `refs/<prefix>.bib`.
- **Không** dùng `\documentclass` hay `\usepackage` trong các tệp `sections/*.tex`.
- **Không** để lộ mật khẩu, API key, JWT secret hoặc chuỗi kết nối thật trong ảnh chụp màn hình hay đoạn mã trích dẫn.

## 3. Bảng phân công 10 phần *(đề xuất, nhóm góp ý trên PR)*

| STT | Tệp | Người phụ trách | Nội dung chính (mục 4.1) |
|---:|---|---|---|
| 1 | `01_gioi-thieu-yeu-cau_tramanh.tex` | Trâm Anh | Giới thiệu, user story, use case chính |
| 2 | `02_kien-truc-soa-csr-ssr_thaonguyen.tex` | Thảo Nguyên | Kiến trúc SOA, so sánh CSR vs SSR có số liệu |
| 3 | `03_thiet-ke-api_hoangnhi.tex` | Hoàng Nhi | Thiết kế API, quy ước, trích đoạn OpenAPI |
| 4 | `04_thiet-ke-csdl_tronghieu.tex` | Trọng Hiếu | Thiết kế CSDL, ERD, bảng, ràng buộc, chỉ mục |
| 5 | `05_kien-truc-frontend_anhthu.tex` | Anh Thư | Cây route, sơ đồ component, Flux, quản lý state |
| 6 | `06_chuc-nang-man-hinh_anhthu.tex` | Anh Thư | Mô tả chức năng chính + ảnh desktop & mobile |
| 7 | `07_bao-mat-s2s_tramanh.tex` | Trâm Anh | Kết quả kiểm thử bảo mật 3.1, so sánh 3 kỹ thuật S2S |
| 8 | `08_kiem-thu_tronghieu.tex` | Trọng Hiếu | Kết quả kiểm thử 3.2, độ bao phủ coverage |
| 9 | `09_hieu-nang_thaonguyen.tex` | Thảo Nguyên | Hiệu năng (`EXPLAIN ANALYZE`, Lighthouse) |
| 10 | `10_trien-khai-quy-trinh_hoangnhi.tex` | Hoàng Nhi | Quy trình làm việc, thống kê commit/PR, triển khai, bài học |
| 11 | `11_tu-danh-gia-5-tieu-chi_tramanh.tex` | Trâm Anh (tổng hợp cả nhóm) | Tự đánh giá kết quả đồ án theo 5 tiêu chí đầu tiên + liên kết Contribution Report & Playlist |

## 4. Hồ sơ nộp bài đi kèm

Xem chi tiết quy định về **Project Contribution Report** (>= 10 task/thành viên), **Video cá nhân 1080p + YouTube Playlist** và **biểu mẫu nộp bài** tại `docs/05-YEU-CAU-NOP-BAI-VA-BAO-CAO.md`.
