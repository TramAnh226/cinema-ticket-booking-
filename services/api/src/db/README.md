# Catalog database — Phim và thể loại

Module quản lý migration và seed của `genres`, `movies`, `movie_genres`. Đặc tả endpoint: [API catalog](../../README.md#catalog-phim-và-thể-loại).

## Schema

| Bảng           | Cột                                                                                                                                                                                                                                                | Ràng buộc và chỉ mục                                                                       |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `genres`       | `id`, `name`, `slug`, `created_at`, `updated_at`                                                                                                                                                                                                   | UUID PK; slug unique; name không rỗng                                                      |
| `movies`       | `id`, `title`, `original_title`, `slug`, `description`, `duration_minutes`, `director`, `cast_members`, `country`, `language`, `age_rating`, `release_date`, `poster_url`, `poster_public_id`, `trailer_url`, `status`, `created_at`, `updated_at` | UUID PK; slug unique; title không rỗng; thời lượng > 0; index `(status, release_date, id)` |
| `movie_genres` | `movie_id`, `genre_id`                                                                                                                                                                                                                             | PK ghép; FK phim CASCADE, FK thể loại RESTRICT; index `(genre_id, movie_id)`               |

UUID do PostgreSQL sinh. Slug sử dụng chữ thường, số và dấu gạch ngang. `release_date` có kiểu DATE; `status` thuộc `coming_soon`, `now_showing`, `ended`. `age_rating` nhận `P`, `K`, `T13`, `T16`, `T18` hoặc null; phim `now_showing` bắt buộc có phân loại. CRUD kiểm tra ít nhất một thể loại và ghi quan hệ trong transaction; điều kiện tối thiểu một thể loại không được bảo đảm riêng bằng FK.

Migration `202612200001_add_movie_poster_public_id.js` thêm ID nội bộ của ảnh Cloudinary, cho phép null với phim chưa có ảnh và ảnh cục bộ. API chỉ trả `posterUrl`. Khi thay ảnh, API khóa hàng phim và cập nhật URL cùng ID trong một transaction. Nếu ghi thất bại, API thử dọn ảnh mới. Sau khi thay, gỡ hoặc xóa phim thành công, API mới dọn ảnh Cloudinary cũ. Nếu dọn ảnh thất bại, kiểm tra ID trong log và đối chiếu với DB trước khi dọn thủ công. Các tệp SVG cục bộ được giữ nguyên.

## Migration và seed

Từ thư mục gốc repo, với PostgreSQL phát triển đang chạy và `CORE_DATABASE_URL` trỏ tới DB phù hợp:

```bash
npm run migrate --workspace=@cinema/api
npm run seed --workspace=@cinema/api
```

- Migration: `migrations/202612080001_create_movie_catalog.js`.
- Migration tìm kiếm: `migrations/202612080002_add_movie_search_indexes.js` (GIN trigram trên tên phim/tên gốc đã chuẩn hóa, B-tree cho ngày, tên và phân loại tuổi). PostgreSQL cần extension `pg_trgm` trong schema `public`; nếu tài khoản migration không có quyền tạo extension, quản trị DB cần cài đặt trước.
- Seed: `seeds/020_catalog.js`.
- Fixture: `fixtures/catalog.seed.json` (chứa 15 phim, 18 thể loại, 45 liên kết trên DB catalog mới).

Seed kiểm chứng fixture bằng Zod trước khi ghi. Trong transaction, seed thêm thể loại và phim chưa tồn tại theo slug, tra ID thể loại trong DB, rồi tạo liên kết cho phim vừa thêm. Không ghi đè dữ liệu hoặc quan hệ đã được chỉnh sửa. Nếu slug mẫu bị đổi hoặc phim bị xóa, chạy seed lại có thể tạo bản ghi theo slug cũ với UUID mới. Không hardcode UUID hoặc dùng seed để đồng bộ lại dữ liệu đã tồn tại.

Trạng thái phim là lịch lập trình demo, không phải lịch chiếu thực tế. Poster là SVG minh họa local tại `apps/web/public/images/movies/`, không phải poster chính thức. Trailer là URL YouTube; playback/embedding chưa được kiểm thử. Nguồn tham khảo nằm trong fixture. Tạo lại poster từ gốc repo:

```bash
node scripts/generate-movie-posters.mjs
```

## Tích hợp suất chiếu

Migration suất chiếu chạy sau migration catalog; `showtimes.movie_id` tham chiếu `movies.id` (UUID, `ON DELETE RESTRICT`). Seed suất chiếu chạy sau seed catalog, tra phim theo slug để lấy ID thực tế. Ví dụ:

```js
const movie = await knex('movies')
  .select('id', 'duration_minutes')
  .where({ slug: 'bat-ca-ba-tay-2026' })
  .first();
if (!movie) throw new Error('Catalog movie not found');
```

Thời lượng lấy từ `movies.duration_minutes`; rạp, phòng, giờ chiếu và định dạng thuộc module suất chiếu. API chi tiết theo slug trả `data.id` để dùng với API suất chiếu.

## Kiểm thử

```bash
npm test --workspace=@cinema/api
```

Bộ integration gồm 25 test Vitest + Supertest, sử dụng PostgreSQL 17 riêng. Biến `CATALOG_TEST_DATABASE_URL` phải trỏ tới DB kiểm thử có tên kết thúc `_test`. Test tạo/dọn schema ngẫu nhiên, chỉ chạy các migration auth, catalog và tìm kiếm cần thiết; không chạy trên DB phát triển hoặc production.

Ví dụ PowerShell với PostgreSQL test đang chạy tại cổng 55432 (thay mật khẩu bằng mật khẩu của container test):

```powershell
$env:CATALOG_TEST_DATABASE_URL = 'postgresql://postgres:<test-password>@127.0.0.1:55432/cinema_catalog_test'
npm run test:catalog:db --workspace=@cinema/api
npm run test:coverage:db --workspace=@cinema/api
```

Bộ test kiểm tra seed chạy lại, constraint, rollback, CRUD, tìm kiếm/lọc/gợi ý, phân trang, DATE/timezone, RBAC và lỗi HTTP. Kiểm thử riêng của catalog tạo bảng `showtimes` giả lập tối giản để cô lập module; migration `showtimes` và ràng buộc FK thực tế giữa các bảng được kiểm chứng trực tiếp trong các suite tích hợp toàn hệ thống (như `booking.integration.js`).

Trên mỗi PR vào `main`, CI tự khởi động PostgreSQL 17 riêng, đặt `CATALOG_TEST_DATABASE_URL` và chạy `test:catalog:db`. Khi chạy local, dùng URL database test riêng và lệnh ở trên. Dùng `test:coverage:db` để đo coverage chung của API.
