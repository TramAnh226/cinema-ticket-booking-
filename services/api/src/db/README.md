# Catalog database — bàn giao cho module suất chiếu

Phạm vi PR này: migration và seed `genres`, `movies`, `movie_genres`.
Chưa thêm API catalog, autocomplete hoặc frontend. Không thay đổi OpenAPI vì chưa có endpoint mới.

## Schema

```mermaid
erDiagram
    movies ||--|{ movie_genres : has
    genres ||--o{ movie_genres : categorizes
    movies {
        uuid id PK
        varchar title
        varchar slug UK
        integer duration_minutes
        date release_date
        varchar age_rating
        varchar status
    }
    genres {
        uuid id PK
        varchar name
        varchar slug UK
    }
    movie_genres {
        uuid movie_id PK,FK
        uuid genre_id PK,FK
    }
```

Một phim trong seed có ít nhất một thể loại. FK không tự bảo đảm điều kiện tối thiểu này; CRUD sau này phải kiểm tra và ghi trong transaction.

- UUID do PostgreSQL tự sinh, không có ID cố định trong fixture.
- `movies`: 17 cột; `cast_members` nhận từ `cast` trong fixture. Thông tin bổ sung gồm `original_title`, `description`, `director`, `country`, `language`, `poster_url`, `trailer_url` và timestamps.
- `release_date`: DATE, không phải năm hay giờ chiếu. API sau này trả `YYYY-MM-DD` hoặc null.
- `status`: `coming_soon`, `now_showing`, `ended`; không tự suy ra từ ngày phát hành.
- `age_rating`: null hoặc `P`, `K`, `T13`, `T16`, `T18`. Quy tắc catalog: phim `now_showing` phải có nhãn, đây không phải xác minh độ tuổi của khách hay chứng nhận metadata.
- Tên bắt buộc không được rỗng; slug chữ thường/số/gạch ngang, duy nhất; thời lượng nguyên dương.
- Xóa phim cascade **chỉ liên kết movie_genres**; xóa thể loại đang dùng bị RESTRICT.
- `updated_at` có giá trị khi tạo; CRUD phải cập nhật nó khi sửa, không có trigger tự cập nhật.
- Unique slug và PK tạo index; thêm `(status, release_date, id)` và index ngược `(genre_id, movie_id)`. Tối ưu tìm kiếm sẽ theo truy vấn thực tế.

## Chạy migration và seed

Từ gốc repo, dùng cấu hình DB phát triển của API:

```bash
npm run migrate --workspace=@cinema/api
npm run seed --workspace=@cinema/api
```

Không chạy seed thử hoặc rollback trên DB production/DB chung. Các lệnh cần PostgreSQL đang chạy và cấu hình `CORE_DATABASE_URL` phù hợp.

Fixture được đọc tương đối với file module nên không phụ thuộc thư mục Downloads hoặc máy Thư.

DB mới có 18 thể loại, 30 phim, 86 liên kết. DB đã có dữ liệu có thể khác số này.

### Hành vi seed chạy lại

1. Zod kiểm tra toàn bộ fixture trước khi ghi, gồm các slug và tham chiếu thể loại.
2. Trong một transaction, chèn thể loại chưa có theo slug.
3. Đọc lại ID của **tất cả thể loại cần dùng**, bao gồm hàng có sẵn. `returning()` sau `ignore()` chỉ trả hàng vừa chèn nên không đủ làm bảng ánh xạ.
4. Chèn phim chưa có theo slug; DB cấp UUID.
5. Chỉ gán thể loại cho những phim vừa chèn, không sửa liên kết của phim có sẵn.

Seed chỉ thêm bản ghi chưa tồn tại theo slug. Không cập nhật metadata, không ghi đè chỉnh sửa Admin, không xóa dữ liệu module khác. Lỗi ghi DB rollback cả lần seed.

**Giới hạn:** nếu Admin đổi slug hoặc xóa phim mẫu, lần seed sau có thể tạo lại bản ghi theo slug gốc với UUID mới. Không có cơ chế đồng bộ hoặc theo dõi đổi slug. Vì thế giữ slug phim fixture ổn định khi làm seed liên module. UUID có thể khác giữa các DB; không hardcode ID lấy từ máy Thư.

### Nguồn catalog và media

`fixtures/cinevn-catalog-30-release-date.json` là file do Thư cung cấp, được giữ nguyên các nguồn/ghi chú. Seed chỉ chọn các trường nghiệp vụ đã qua schema; không ghi các trường nghiên cứu vào DB.

- Dữ liệu chưa được xác minh lại từng trường với website nguồn. Một số mục có ghi chú mâu thuẫn hoặc thông tin tạm thời.
- Trạng thái là chương trình demo CineVN, không phải xác nhận phim đang được rạp thật bán vé.
- 30 poster đang null. `poster_candidate_url` và `poster_source_page` không được tự dùng thay poster.
- Trailer là liên kết HTTPS trong fixture, có thể là trang đích bên ngoài; chưa xác nhận phát/nhúng. Không dùng trực tiếp làm iframe tùy ý.
- API/frontend về sau có thể dùng ảnh fallback và kiểm tra media riêng; thiếu ảnh không chặn migration/seed.

## Hiếu sử dụng như thế nào?

Migration suất chiếu phải chạy **sau** `202612080001_create_movie_catalog.js`. Thêm khóa ngoại:

```js
table.uuid('movie_id').notNullable()
  .references('id').inTable('movies').onDelete('RESTRICT');
```

Seed suất chiếu chạy sau `020_catalog.js`, tìm ID bằng slug trong chính DB đang dùng:

```js
const movie = await knex('movies')
  .select('id', 'duration_minutes')
  .where({ slug: 'bat-ca-ba-tay-2026' })
  .first();
if (!movie) throw new Error('Chạy seed catalog trước seed suất chiếu');
// Dùng movie.id trong showtimes.movie_id; không hardcode UUID từ DB khác.
```

Thời lượng nằm ở phim; rạp, phòng, giờ chiếu, định dạng và phiên bản phụ đề/lồng tiếng nằm ở module suất chiếu. Phim được suất chiếu tham chiếu phải bị chặn xóa. PR này chưa truy vấn hoặc tạo bảng `showtimes` vì module đó chưa tích hợp.

## Kiểm thử

Unit validation (19 trường hợp) chạy cùng test API:

```bash
npm test --workspace=@cinema/api
```

Integration dùng PostgreSQL thật, database tên kết thúc `_test`. Test tạo schema ngẫu nhiên riêng, chạy toàn bộ migration hiện có, rồi dọn đúng schema đó; không xóa DB.

PowerShell, ví dụ PostgreSQL kiểm thử đang chạy ở cổng 55432:

```powershell
$env:CATALOG_TEST_DATABASE_URL = 'postgresql://postgres:catalog_test_local@127.0.0.1:55432/cinema_catalog_test'
npm run test:catalog:db --workspace=@cinema/api
```

Bảy ca integration kiểm tra: số lượng và ID sau seed lại; giữ chỉnh sửa Admin; đổi slug; rollback; unique/FK/cascade/restrict; CHECK; down/up catalog không xóa bảng auth.

CI có job PostgreSQL 17 riêng chạy bộ này. `npm test` thông thường không ngầm kết nối DB local. Bộ integration được gọi rõ bằng `test:catalog:db` và báo lỗi nếu chưa cấu hình DB kiểm thử.
