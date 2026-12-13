# Quản lý thể loại phim

`AdminGenresPage` hiển thị danh sách phân trang và mở hộp thoại thêm, sửa, xóa. Trang dùng React Router, TanStack Query và Toaster có sẵn của ứng dụng. Khi ghép với phần quản trị, đặt trang dưới `RequireAdmin` và `AdminLayout` tại `/admin/genres`, tải bằng lazy route. Hiện kiểm thử dùng router trong bộ nhớ.

- URL chứa `page` và `pageSize` (mặc định 1 và 10, tối đa 100 dòng).
- `GET /api/v1/genres` trả danh sách theo tên. Admin tự nhập slug tiếng Anh, ví dụ `martial-arts` cho Võ thuật. Đổi tên không tự đổi slug. Schema kiểm tra định dạng, không xác định ngôn ngữ.
- `POST /api/v1/genres` tạo thể loại. `PATCH /api/v1/genres/:id` chỉ gửi các trường đã đổi. Trùng slug trả 409.
- `DELETE /api/v1/genres/:id` trả 204 khi xóa thành công. Nếu bảng `movie_genres` còn tham chiếu tới dòng trong `genres`, API trả 409 và giữ dữ liệu.
- API yêu cầu quyền Admin khi ghi. Sau khi lưu, TanStack Query làm mới dữ liệu thể loại và các truy vấn phim liên quan.

Từ thư mục gốc, chạy `npm run test -w @cinema/web -- AdminGenresPage` để kiểm tra giao diện với API giả lập. Khi tích hợp, kiểm tra lại quyền truy cập, bố cục trên máy tính bảng và desktop, thao tác bàn phím và dữ liệu thật sau khi tải lại trang.
