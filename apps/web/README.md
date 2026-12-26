# @cinema/web

Front-end SPA của hệ thống đặt vé xem phim (React 19 + Vite + React Router 8 Data Router + TanStack Query 5 + Tailwind CSS 4).

## Chức năng
* Giao diện khách hàng mobile-first (360 / 768 / 1280px).
* Lưu JWT Access Token chỉ trong bộ nhớ RAM (`AuthContext`).
* Luồng đặt vé theo mẫu Flux (`BookingContext` + `useReducer`).
* Code-splitting theo route bằng `React.lazy()`.
* Trang chủ (`/`) hiển thị một phim nổi bật có điều khiển thủ công tối đa 4 phim và hai khu vực riêng, mỗi khu tối đa 4 phim (đang chiếu dạng lưới poster 2/4 cột; sắp chiếu dạng danh sách ngang 1/2 cột) từ Core API; danh sách (`/movies`) tìm theo tên, lọc thể loại/trạng thái/phân loại tuổi, sắp xếp và phân trang. Ba tab Đang chiếu / Sắp chiếu / Tất cả phim (bao gồm phim đã kết thúc); dùng Select shadcn/ui hiện có, mặc định ngày khởi chiếu tăng dần với phim sắp chiếu, giảm dần với các nhóm còn lại.
* Tìm kiếm lưu bộ lọc trong URL; TanStack Query cache danh sách, thể loại và gợi ý tên phim (debounce 300 ms). Chọn một gợi ý đi thẳng đến chi tiết phim; gửi từ khóa thì mở danh sách kết quả. Lưới danh mục phim 2/3/4 cột (360/768/1280px), skeleton có tỷ lệ poster và vùng nội dung tương ứng. Poster dùng `MoviePoster` với kích thước cố định, lazy-load và fallback; ảnh phim nổi bật trong màn hình đầu được ưu tiên tải.
* Trang tổng quan phim (`/movies/:slug`) lấy metadata từ `GET /api/v1/movies/by-slug/:slug`. Mỗi thẻ phim là một liên kết duy nhất đến `/movies/:slug`, gồm poster không chữ, tên phim, phân loại tuổi (nếu có) và thời lượng hoặc ngày khởi chiếu; chỉ hiện nhãn trạng thái trên poster trong danh sách nhiều trạng thái. CTA Chọn suất chiếu trên banner trang chủ dẫn tới `/movies/:slug#lich-chieu`; trailer được giữ trên trang chi tiết và banner nổi bật. Module suất chiếu sẽ tích hợp lịch chiếu thực vào section `id="lich-chieu"`; không tạo lịch chiếu giả.
* Trailer YouTube phát nhúng trong Dialog, iframe chỉ được gắn khi mở và bị gỡ khi đóng; URL nhúng được tạo từ video ID hợp lệ.

## Chạy & Kiểm thử
```bash
npm run dev --workspace=@cinema/web
npm run test --workspace=@cinema/web
npm run build --workspace=@cinema/web
```

Để kiểm tra ngưỡng 250 KB gzip của trang chủ, xem [hướng dẫn đo bản production và kiểm tra `NODE_ENV`](../../docs/FRONTEND-PERFORMANCE.md#cách-đo-lại). Tính cả các tệp JS/CSS tải thêm khi mở Home.

## Quy ước giao diện dùng chung
- `src/index.css` là nguồn design token duy nhất. Giữ tên và giá trị token hiện có; dùng `bg-background`, `text-foreground`, `text-muted-foreground`, `bg-primary`, `text-primary-foreground`, `text-brand` và `border-control-border` (alias của `input` cho viền điều khiển). Dùng `brand` cho chữ thương hiệu, không mặc định dùng `primary` làm màu chữ trên mọi nền.
- Giữ thang khoảng cách Tailwind (đơn vị cơ sở 4px), các kích thước `Button`, `Input`, `Badge` và `Label` chung. Không thêm variant chỉ dùng cho phim vào Shared UI. Button outline dùng `border-input`, Badge link dùng `text-brand` để tăng độ tương phản.
- `src/layouts/cinema-shell.css` chỉ chứa nền artwork nhẹ và focus đặc thù của vùng phim nổi bật. Bố cục dùng Grid/Flexbox và utility Tailwind mobile-first. `MovieStatusTabs` dùng cho trang danh sách phim.
- Đối chiếu đề mục 3.3–3.4: kiểm tra responsive 360/768/1280, giao diện sáng/tối, trạng thái tải/lỗi/rỗng, điều hướng bàn phím, nhãn, alt, contrast. Kiểm tra thêm trang đăng nhập/đăng ký/quản trị khi sửa giao diện chung.
- Route `/movies/:slug` hiện mới trình bày metadata phim; cần thống nhất với thành viên phụ trách lịch chiếu để tích hợp API thật, không tạo route chi tiết trùng lặp.

## Dữ liệu hình ảnh
- Poster SVG minh họa: chạy `node scripts/generate-movie-posters.mjs` từ root khi cần tái tạo ảnh; giữ nguyên URL và dữ liệu seed. Banner chỉ hiển thị ảnh của phim đang chọn với lớp chuyển sắc tĩnh.
