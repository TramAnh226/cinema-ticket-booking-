## Mô tả thay đổi
<!-- Tóm tắt ngắn gọn chức năng hoặc lỗi đã xử lý, kèm link issue/task -->

## Phân loại
- [ ] Tính năng mới (`feat`)
- [ ] Sửa lỗi (`fix`)
- [ ] Bảo mật / Kiểm thử (`test` / `security`)
- [ ] Tài liệu / Cấu hình (`docs` / `chore`)

## Checklist trước khi gửi Trọng Hiếu kiểm chéo & Hoàng Nhi merge
- [ ] Đã kéo `main` mới nhất và không có conflict
- [ ] Chạy `npm run lint` và `npm test` ở local đều pass
- [ ] Không commit file `.env` hay bất kỳ secret/token/API key nào
- [ ] Nếu thay đổi API/schema: đã cập nhật OpenAPI (`npm run openapi:export` + `npm run openapi:lint`)
- [ ] Đã kiểm tra responsive (360px / 768px / 1280px) nếu có thay đổi UI
- [ ] PR chỉ có một mục tiêu; nếu phụ thuộc PR khác, đã ghi `Phụ thuộc #<số>`.
- [ ] Không có chức năng ngoài phạm vi mô tả ở trên.
