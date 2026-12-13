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

## Thêm và sửa phim

- Khi ghép router, tải `pages/admin/AdminMovieFormPage.jsx` bằng lazy route cho cả `/admin/movies/new` và `/admin/movies/:id/edit` dưới quyền Admin. Giữ tên tham số `id`. Nút Hủy và thao tác lưu thành công quay về danh sách với bộ lọc cũ.
- Form đọc đủ trang thể loại từ `GET /api/v1/genres` và lấy phim bằng `GET /api/v1/movies/:id` khi sửa. Tên phim gợi ý slug đến khi người dùng chỉnh slug thủ công. Đổi tên phim đã lưu giữ nguyên slug.
- `POST /api/v1/movies` gửi JSON theo schema dùng chung. Phim đang chiếu bắt buộc có phân loại tuổi. `PATCH /api/v1/movies/:id` chỉ gửi trường thay đổi, gửi `null` khi xóa giá trị tùy chọn và thay cả mảng `genreIds` khi đổi thể loại. Form không gửi `posterUrl`. Ảnh hiện có được giữ nguyên.
- Khi slug trùng hoặc server trả lỗi theo trường, form giữ nội dung đang nhập. Sau khi lưu, danh sách, chi tiết và gợi ý được làm mới qua TanStack Query.

## Kiểm tra

Từ thư mục gốc, chạy `npm run test -w @cinema/web -- AdminGenresPage AdminMoviesPage AdminMovieFormPage` để kiểm tra giao diện với API giả lập. Khi tích hợp, kiểm tra lại quyền truy cập, bố cục trên máy tính bảng và desktop, thao tác bàn phím và dữ liệu thật sau khi tải lại trang.
