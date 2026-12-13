# Quản lý phim và thể loại

## Thể loại

`AdminGenresPage` hiển thị danh sách phân trang và mở hộp thoại thêm, sửa, xóa. Trang dùng React Router, TanStack Query và Toaster có sẵn của ứng dụng. Khi ghép với phần quản trị, đặt trang dưới `RequireAdmin` và `AdminLayout` tại `/admin/genres`, tải bằng lazy route. Hiện kiểm thử dùng router trong bộ nhớ.

- URL chứa `page` và `pageSize` (mặc định 1 và 10, tối đa 100 dòng).
- `GET /api/v1/genres` trả danh sách theo tên. Admin tự nhập slug tiếng Anh, ví dụ `martial-arts` cho Võ thuật. Đổi tên không tự đổi slug. Schema kiểm tra định dạng, không xác định ngôn ngữ.
- `POST /api/v1/genres` tạo thể loại. `PATCH /api/v1/genres/:id` chỉ gửi các trường đã đổi. Trùng slug trả 409.
- `DELETE /api/v1/genres/:id` trả 204 khi xóa thành công. Nếu bảng `movie_genres` còn tham chiếu tới dòng trong `genres`, API trả 409 và giữ dữ liệu.
- API yêu cầu quyền Admin khi ghi. Sau khi lưu, TanStack Query làm mới dữ liệu thể loại và các truy vấn phim liên quan.

## Phim

`AdminMoviesPage` dự kiến nằm tại `/admin/movies` trong cùng layout quản trị. Trang dùng `MovieTable` để xem thông tin phim, `CatalogPagination` và `DeleteCatalogDialog` dùng chung với trang thể loại.

- `GET /api/v1/movies` đọc `movies`, `movie_genres` và `genres`. Mặc định gửi `status=all`, 10 phim mỗi trang, ngày khởi chiếu mới nhất trước. Bộ lọc trên URL gồm `q`, `status`, `genreId`, `ageRating`, `sort` và `page`.
- `GET /api/v1/movies/suggest` gợi ý tên phim. Chọn gợi ý để tìm theo tên. Bấm biểu tượng mắt để xem thông tin từ dòng đã tải.
- `DELETE /api/v1/movies/:id` cần quyền Admin. Khi nhận 204, trang làm mới cache danh sách, chi tiết và gợi ý. Khi nhận 409 do phim đang được tham chiếu, trang giữ nguyên phim và báo lý do.
- Form thêm, sửa phim và chức năng upload poster chưa có trong 2A.

## Kiểm tra

Từ thư mục gốc, chạy `npm run test -w @cinema/web -- AdminGenresPage AdminMoviesPage` để kiểm tra giao diện với API giả lập. Khi tích hợp, kiểm tra lại quyền truy cập, bố cục trên máy tính bảng và desktop, thao tác bàn phím và dữ liệu thật sau khi tải lại trang.
