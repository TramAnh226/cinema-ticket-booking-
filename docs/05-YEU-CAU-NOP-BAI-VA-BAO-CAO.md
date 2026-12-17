# Yêu cầu Nộp bài, Báo cáo Đóng góp & Video Cá nhân

Tài liệu này tổng hợp yêu cầu nộp bài cuối kỳ bổ sung của môn học, áp dụng song song với phân công kỹ thuật của nhóm.

- **Biểu mẫu nộp bài:** https://forms.gle/5GzU2mxo9L5jw7YS9
- **Mẫu Project Contribution Report:** https://docs.google.com/spreadsheets/d/1QmNKYdRQfenEnNSCCP6QiiE8zrneVNtaHLKDcc-Epl0/edit?usp=sharing
- **Mốc thời gian nội bộ:**
  - **26/12/2026:** Đóng băng `main` và hoàn tất triển khai Cloud (`#20`).
  - **27/12/2026:** Cả 5 thành viên điền đủ sheet `Tasks` (>= 10 task/người), hoàn thiện phần viết trong `report/sections/` và đăng video cá nhân 1080p lên YouTube (`#21`, `#22`, `#23`).
  - **28/12/2026:** Tổng hợp Playlist YouTube, biên tập hoàn chỉnh Báo cáo PDF (kèm mục Tự đánh giá 5 tiêu chí) và nộp qua biểu mẫu (`#19`, hạn cứng môn học **30/12/2026**).

---

## 1. Công việc cấp Nhóm

1. **Project Contribution Report (Google Sheets / Excel):**
   - Dùng đúng cấu trúc 2 sheet của mẫu: `Summary` và `Tasks`.
   - Sheet `Tasks` gồm 6 cột: `No`, `Student ID`, `Full name`, `Task Description`, `Hours`, `Evidence` (ảnh chụp hoặc liên kết Git commit, PR, Issue chứng minh hoàn thành).
   - Quy định bắt buộc trên sheet `Tasks`: **mỗi thành viên thực hiện tối thiểu 10 task**, mỗi task chỉ do 1–2 sinh viên thực hiện, **không trùng lặp task**.
   - Lưu ý kỹ thuật trên sheet `Summary`: file mẫu đang gõ cứng `0.25` ở hai ô `I20` và `I21` (cột `Git - Percent`), cần sửa lại thành `=IF($D$9=0, 0, H20/$D$9)` và `=IF($D$9=0, 0, H21/$D$9)` trước khi nộp. Không chỉnh sửa các ô công thức màu xám khác.
2. **Danh sách phát (Playlist) YouTube:**
   - Tổng hợp toàn bộ 5 video cá nhân của các thành viên thành **1 YouTube Playlist** công khai / không công khai (unlisted) xem được và điền đường dẫn Playlist vào biểu mẫu nộp bài.
3. **Báo cáo PDF (`report/`):**
   - Hoàn thành đủ 10 mục kỹ thuật và mục 11 **Tự đánh giá kết quả đồ án theo 5 tiêu chí đầu tiên**.
4. **Tự đánh giá 5 tiêu chí đầu tiên:**
   - Thực hiện tự đánh giá theo 5 tiêu chí đầu tiên trong mục "Tiêu chí đánh giá" của đề bài; trình bày kết quả trong `report/sections/11_tu-danh-gia-5-tieu-chi_tramanh.tex` và điền thống nhất lên biểu mẫu nộp bài.
5. **Nộp bài:**
   - Gửi đầy đủ hồ sơ qua biểu mẫu https://forms.gle/5GzU2mxo9L5jw7YS9 trước hạn.

---

## 2. Công việc từng Thành viên

1. **Quay video trình bày cá nhân (1080p, có khung hình webcam thấy rõ khuôn mặt):**
   - **Phần 1 — Demo luồng nghiệp vụ chính:** Trình diễn các chức năng do bản thân thực hiện, kèm **chú thích (caption) ngắn gọn ghi rõ số thứ tự `No` của task tương ứng** trong sheet `Tasks` của Project Contribution Report.
   - **Phần 2 — Minh chứng đóng góp trực tiếp trên GitHub:** Thao tác trực tiếp từ bước truy cập GitHub rồi lần lượt mở từng minh chứng (**không sử dụng hình chụp màn hình có sẵn**). Nội dung tối thiểu gồm:
     - Thống kê commit (Contributors / Commit activity);
     - Chi tiết một số commit quan trọng của từng tuần;
     - Các Pull Request liên quan;
     - Các Issue liên quan (nếu có).
2. **Đăng tải lên YouTube:**
   - Độ phân giải **1080p**.
   - Đặt tiêu đề đúng định dạng `<Mã nhóm> - <MSSV> - <Họ và tên>`:
     - `<Mã nhóm> - 24120019 - Nguyễn Ngọc Trâm Anh`
     - `<Mã nhóm> - 24120050 - Nguyễn Trọng Hiếu`
     - `<Mã nhóm> - 24120105 - Lý Thảo Nguyên`
     - `<Mã nhóm> - 24120113 - Trần Hoàng Nhi`
     - `<Mã nhóm> - 24120145 - Nguyễn Anh Thư`