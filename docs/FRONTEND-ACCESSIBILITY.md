# Giao diện và khả năng sử dụng của CineVN

**Kết quả chính.** Ở chiều rộng 360 px, trung vị CLS của danh sách phim giảm từ 0,23141 xuống 0,00007. Trên tablet 768 × 512, người dùng có thể cuộn đến các nút thao tác khi biểu mẫu hiển thị lỗi. Sau khi sửa bộ lọc, cả 34 lượt mở Select đều không ghi nhận vi phạm trong phạm vi quét của axe.

[Đối chiếu CLS](#cls-trước-và-sau-khi-điều-chỉnh-khung-chờ) · [Hộp thoại](#hộp-thoại-và-thao-tác-bàn-phím) · [Trạng thái tương tác](#quét-lại-các-trạng-thái-tương-tác) · [Cách kiểm tra lại](#cách-kiểm-tra-lại)

## Hiện trạng trước khi sửa (Before)

Ngày 25/12/2026, nhóm đánh giá bố cục, khả năng sử dụng bàn phím và khả năng truy cập của CineVN theo mục 3.3 và 3.4 của đề bài. Phiên bản kiểm tra là [commit 942386c](https://github.com/TramAnh226/cinema-ticket-booking-/commit/942386c15a88cb646e47e42dd2fd48da619dfe38) thuộc [PR #100](https://github.com/TramAnh226/cinema-ticket-booking-/pull/100), trước khi tích hợp thay đổi về `loader` và `action` của [PR #105](https://github.com/TramAnh226/cinema-ticket-booking-/pull/105). Kết quả đánh giá được tổng hợp cho [issue #16](https://github.com/TramAnh226/cinema-ticket-booking-/issues/16).

Cả **164 lượt kiểm tra** đều không ghi nhận hiện tượng tràn ngang toàn trang. Hai cảnh báo của axe liên quan đến tên truy cập của thẻ phim và cấu trúc bảng tiền vé. Khi mở trực tiếp một số trang ở chiều rộng 360 px, nhóm còn ghi nhận hiện tượng dịch chuyển bố cục.

## Môi trường và phạm vi

| Thành phần | Điều kiện kiểm tra |
|---|---|
| Hệ thống | Windows, PowerShell, Node.js 24.22.0, npm 11.19.1, Vite 8.4.1 |
| Ứng dụng | Bản web production chạy bằng Vite Preview trên máy cục bộ. Core API kết nối PostgreSQL 17 Alpine riêng đã chạy 27 migration và 3 tệp seed. |
| Trình duyệt | Chrome 159 chạy headless, giao diện sáng và tối. Kích thước dưới đây tính bằng pixel CSS, mô phỏng bằng khung nhìn trình duyệt. |
| Khách hàng | 18 trạng thái × 3 chiều rộng (360, 768, 1280 px) × 2 giao diện = 108 lượt. Bao gồm tài khoản, tìm phim, chọn ghế, Checkout Guest và Customer, tra cứu và chi tiết vé. |
| Quản trị và nhân viên | 14 trạng thái × 2 chiều rộng (768, 1280 px) × 2 giao diện = 56 lượt. Một số màn hình được kiểm tra ở trạng thái ban đầu, ví dụ chưa chọn phòng trên trang quản lý sơ đồ ghế. |
| Tự động hóa | Playwright 1.59.1 điều khiển Chrome đã cài trên máy (`channel: 'chrome'`, `headless: true`), thay đổi kích thước khung nhìn, chuyển giao diện sáng/tối và đo độ tràn ngang. |
| Khả năng truy cập | Playwright nạp `axe.min.js` của axe-core 4.14.1 vào từng trang. Mỗi lượt chạy `axe.run` với bộ lọc `runOnly` theo bốn nhóm quy tắc `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` và ghi lại các lỗi trong `violations`. |

Mỗi lượt kiểm tra tự động ứng với một trạng thái màn hình, một chiều rộng và một giao diện. Ví dụ, biểu mẫu của khách vãng lai trước và sau khi hiển thị lỗi được tính là hai trạng thái. [Bảng 32 trạng thái](accessibility/before/checks.csv) tổng hợp đường dẫn, số lượt kiểm tra, độ tràn ngang lớn nhất và kết quả axe. Tổng số 164 lượt không bao gồm các phép thử bàn phím và đo dịch chuyển bố cục.

## Kết quả kiểm tra

### Bố cục và poster

| Màn hình | 360 px | 768 px | 1280 px |
|---|---|---|---|
| Danh sách phim | [Ảnh](accessibility/before/movies360.png) | [Ảnh](accessibility/before/movies768.png) | [Ảnh](accessibility/before/movies1280.png) |
| Chọn ghế | [Ảnh](accessibility/before/seat360.png) | [Ảnh](accessibility/before/seat768.png) | [Ảnh](accessibility/before/seat1280.png) |

Ảnh bổ sung ở 360 px gồm [trang chủ](accessibility/before/home360.png) và [chi tiết phim](accessibility/before/detail360.png). Ảnh chụp toàn trang ở giao diện tối sau khi nội dung hiển thị. Trên màn hình hẹp, sơ đồ ghế cuộn ngang trong vùng riêng và có chỉ báo cột. Phần còn lại của trang giữ nguyên chiều rộng.

[MoviePoster](../apps/web/src/components/MoviePoster.jsx) khai báo `loading="lazy"`, `width="400"`, `height="600"` và `alt` theo tên phim. Thẻ phim giữ tỉ lệ 2:3. Banner trang chủ dùng khung riêng. Khi thiếu ảnh, thành phần thay thế có tên truy cập.

### Độ tương phản, biểu mẫu và bàn phím

Trong 164 lượt ban đầu, axe chưa phát hiện lỗi `color-contrast` ở các trạng thái đã quét. [Phép đo độ tương phản bổ sung](#độ-tương-phản-wcag-aa) ghi nhận một số trường hợp dưới ngưỡng khi kiểm tra thêm trạng thái tương tác và dữ liệu mẫu.

| Thao tác kiểm tra | Kết quả quan sát |
|---|---|
| Nhấn Tab từ đầu trang, Enter ở liên kết bỏ qua điều hướng, sau đó Tab | Tiêu điểm bàn phím chuyển vào nội dung chính rồi đến liên kết phim nổi bật. |
| Nhập từ khóa, dùng phím mũi tên xuống, Escape và Enter | Gợi ý đang chọn được cập nhật. Escape đóng danh sách. Enter thực hiện tìm kiếm. |
| Mở hộp thoại trailer bằng Enter rồi nhấn Escape | Hộp thoại đóng và tiêu điểm trở về nút mở. Phép thử này chưa đánh giá khả năng phát video. |
| Dùng Tab đến ghế ngoài vùng nhìn, Space để chọn, Enter ở nút tiếp tục | Sơ đồ tự cuộn đến ghế nhận tiêu điểm. Sau khi chọn ghế, người dùng có thể chuyển sang bước chọn bắp nước. |
| Chuyển từ bước chọn bắp nước sang thông tin nhận vé rồi gửi biểu mẫu trống của khách vãng lai | Tiêu điểm chuyển tới bước mới. Khi gửi, ba trường hiển thị lỗi cạnh ô nhập và tiêu điểm trở về trường lỗi đầu tiên. |
| Gửi biểu mẫu đăng nhập, đăng ký, quên mật khẩu và tra cứu khi chưa nhập dữ liệu | Các trường có nhãn, được đánh dấu `aria-invalid` và liên kết với thông báo lỗi qua `aria-describedby`. |

### Hai cảnh báo của axe trước khi sửa

| Vị trí | Quy tắc axe | Nguyên nhân |
|---|---|---|
| [MovieCard](../apps/web/src/components/catalog/MovieCard.jsx) | `label-content-name-mismatch` | `aria-label` chỉ nêu tên phim và thao tác xem chi tiết, bỏ qua các thông tin khác hiển thị trên thẻ. |
| [BookingTicketDetail](../apps/web/src/components/booking/BookingTicketDetail.jsx) | `definition-list` | `Separator` nằm trực tiếp trong `dl`, xen giữa các nhóm `dt` và `dd`. |

Hai cảnh báo lặp lại ở cả ba chiều rộng và hai giao diện. [Trích xuất kết quả axe ở 360 px, giao diện tối](accessibility/before/axe-findings.json) lưu các phần tử liên quan, ví dụ HTML và thông báo gốc.

### Đối chiếu sau khi sửa khả năng truy cập (After)

Ngày 26/12/2026, nhóm kiểm tra các điều chỉnh trên bản dựng production dựa trên commit `7bd0887`. Môi trường gồm Chrome 159.0.8154.113, Playwright 1.59.1 và axe-core 4.14.1, với cùng bộ quy tắc như lần đầu. Đợt kiểm tra gồm **24 lượt đối chiếu** trên bốn màn hình và **12 lượt bổ sung** cho hai tình huống ảnh lỗi hoặc thiếu.

Mỗi trạng thái được quét 6 lần ở 360, 768 và 1280 px, với giao diện sáng và tối. Bảng ghi **số phần tử bị axe cảnh báo trong mỗi lượt**. Kết quả giống nhau ở cả 6 tổ hợp của từng trạng thái.

| Màn hình | Mã trong tệp After | [Before](accessibility/before/checks.csv) | [After](accessibility/after/accessibility-checks.json) |
|---|---|---:|---:|
| Trang chủ | `home` | 8 | 0 |
| Danh sách phim | `movies` | 6 | 0 |
| Kết quả tra cứu vé Guest | `lookupResult` | 1 | 0 |
| Chi tiết vé Customer | `ticket` | 1 | 0 |
| Trang chủ khi phim đầu tiên thiếu URL poster | `home-missing` | — | 0 |
| Trang chủ khi trình duyệt chặn ảnh phim đầu tiên | `home-blocked` | — | 0 |

Dấu “—” chỉ hai trạng thái chưa có trong 164 lượt Before. Mỗi trạng thái kiểm tra đồng thời banner và thẻ của cùng phim trên trang chủ.

- **Thẻ phim.** Liên kết lấy tên truy cập từ chữ hiển thị trên thẻ. Poster vẫn có `alt` và `loading="lazy"`. Trong liên kết, trình đọc màn hình bỏ qua poster để tránh đọc tên phim hai lần. Phím Enter vẫn mở trang chi tiết phim.
- **Phim nổi bật.** Khi ảnh lỗi hoặc thiếu, tên truy cập của liên kết cũ chỉ nêu thao tác và tên phim, bỏ qua dòng “Chưa có ảnh áp phích”. Liên kết mới lấy mô tả của ảnh hoặc nội dung thay thế, kèm thao tác “Xem chi tiết phim”. Khi đổi phim, tên và đường dẫn cùng cập nhật.
- **Bảng tiền vé.** Đường viền CSS trên dòng tổng cộng thay cho `Separator`. Danh sách `dl` giữ ba cặp nhãn và giá trị cho tiền ghế, bắp nước và tổng cộng. Cả hai lượt tra cứu Guest và xem vé Customer đều hiển thị mã QR của vé mẫu `DEMO0001` và tổng tiền 75.000 ₫.

Trong [36 lượt kiểm tra After](accessibility/after/accessibility-checks.json), mỗi dòng dữ liệu ghi trạng thái (`n`), chiều rộng theo px (`w`), giao diện (`theme`), độ tràn ngang theo px (`over`) và danh sách lỗi axe (`v`). Tất cả đều có `over = 0` và `v = []`. Đợt này chưa đo lại CLS hay toàn bộ 164 tổ hợp ban đầu.

#### Kiểm tra lại hai tình huống poster

1. Trên trang chủ, chọn phim đầu tiên đang chiếu có poster và một phim kế tiếp có ảnh hợp lệ. Với `home-missing`, dùng Playwright thay `posterUrl` của phim đầu tiên bằng `null` trong phản hồi danh sách phim tại trình duyệt. Với `home-blocked`, giữ nguyên URL và chặn riêng yêu cầu tải ảnh đó. Không thay đổi dữ liệu trong PostgreSQL.
2. Chờ cả banner và thẻ phim hiện “Chưa có ảnh áp phích”. Kiểm tra tên truy cập và quét axe ở ba chiều rộng trên cả hai giao diện. Tên phim chỉ xuất hiện một lần trong mỗi liên kết. Thẻ phim vẫn có phân loại tuổi và thời lượng nếu có dữ liệu.
3. Chuyển sang phim kế tiếp. Kiểm tra tiêu đề, đường dẫn, `alt`, `width="400"`, `height="600"` và `loading="lazy"`. Quay lại phim đầu, đưa tiêu điểm đến liên kết trên biểu ngữ rồi nhấn Enter để xác nhận đúng trang chi tiết.

Các ca hồi quy nằm trong [HomePage](../apps/web/src/test/HomePage.test.jsx), [MovieCard](../apps/web/src/test/MovieCard.test.jsx), [LookupPage](../apps/web/src/test/LookupPage.test.jsx) và [MyBookingsPage](../apps/web/src/test/MyBookingsPage.test.jsx). Chạy riêng bốn tệp từ thư mục gốc bằng lệnh sau.

```powershell
npm run test --workspace=@cinema/web -- src/test/HomePage.test.jsx src/test/MovieCard.test.jsx src/test/LookupPage.test.jsx src/test/MyBookingsPage.test.jsx
```

### Độ tương phản WCAG AA

Ngày 26/12/2026, nhóm đo độ tương phản trên bản dựng production tại commit `b53d894` theo mục 3.4 của đề bài và bài giảng Tuần 02, trang 5, 9 và 13. Phép đo tập trung vào trạng thái rê chuột, ghế đã tắt nhưng vẫn cho phép chỉnh sửa, trạng thái vé và biểu đồ có dữ liệu.

#### Kết quả trước khi sửa màu (Before)

[Bảng màu và tỷ lệ từng phép đo](accessibility/before/contrast/contrast.csv) ghi **56 trường hợp**. Trong đó, 37 trường hợp đạt ngưỡng, 17 trường hợp dưới ngưỡng và 2 trường hợp không hiển thị đường doanh thu. Mỗi dòng ứng với một phần tử, trạng thái và giao diện. Bốn biểu đồ dùng chung kiểu nhãn trục. Nút sắp xếp được đo bằng mẫu riêng.

Chữ trong mẫu có cỡ 12–16 px nên cần đạt 4,5:1 theo [WCAG 1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html). Đường và cột cần thiết để đọc dữ liệu cần đạt 3:1 theo [WCAG 1.4.11](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html). Bảng ghi tỷ lệ so với 1 theo thứ tự bình thường → rê chuột. Các giá trị **in đậm** dưới ngưỡng hoặc không hiển thị. Kết quả được đối chiếu trước khi làm tròn.

| Phần tử | Sáng | Tối |
|---|---:|---|
| DataTable, tên combo | 19,80 → 19,27 | 13,98 → 13,98 |
| Tiêu đề sắp xếp, mẫu riêng | 18,92 → **4,489** | 13,98 → **3,11** |
| Ghế Admin A2 đã tắt | **2,72 → 4,22** | 4,53 → 6,88 |
| Ghế Admin VIP C2 | **4,484 → 4,11** | 7,76 → 6,38 |
| Ghế Admin đôi E2 | 4,85 → **4,21** | 6,97 → 6,19 |
| Chọn ghế khách hàng, VIP C2 | 5,71 → 4,88 | 5,81 → 5,08 |
| Chọn ghế khách hàng, đôi E2 | 6,05 → 5,11 | 7,05 → 6,24 |
| Vé của tôi, Chờ thanh toán | **4,484** | 7,35 |
| Danh sách khán giả, Đã check-in | **3,65** | **4,00** |
| Dashboard nhân viên, liên kết Soát vé | 4,70 | **3,11** |
| Nhãn trục của cả bốn biểu đồ | 5,74 | **2,55** |
| Đường doanh thu theo ngày | **Không hiện** | **Không hiện** |
| Đường tỉ lệ lấp đầy | 3,30 | 4,44 |
| Cột doanh thu theo phim | 21,00 | **1,44** |
| Cột doanh thu theo cụm rạp | 5,70 | **2,57** |

Trước khi điều chỉnh, [Dashboard](../apps/web/src/pages/AdminDashboardPage.jsx) dùng `hsl(var(--primary))` trong khi [biến màu `--primary`](../apps/web/src/index.css) có giá trị dạng hex. Chrome trả về `stroke: none` cho đường doanh thu và `fill: rgb(0, 0, 0)` cho cột doanh thu theo phim. Các điểm dữ liệu vẫn hiển thị. Hai trường hợp `no-stroke` không có đường nối để đo độ tương phản.

#### Cách đo lại độ tương phản

1. Dùng [môi trường web production và Core API](#1-chuẩn-bị-ứng-dụng) trên Windows, Chrome 159, Playwright 1.59.1, khung nhìn 1280 × 940 px, tỉ lệ điểm ảnh 1. Dùng tài khoản thử Admin, Staff và Customer trong PostgreSQL riêng. Chuyển lần lượt sang giao diện sáng và tối.
2. Trên trang Combo, rê chuột vào tên combo và tiêu đề cột. Các trang sử dụng [DataTable](../apps/web/src/components/ui/DataTable.jsx) chưa bật chức năng sắp xếp. Để kiểm tra riêng trạng thái này, chèn tạm một nút vào ô tiêu đề đầu tiên trong DOM, sử dụng đúng lớp CSS của nút sắp xếp ở từng phiên bản. Kết quả `sort-probe` chỉ áp dụng cho mẫu thử này.
3. Mở sơ đồ ghế Admin, chọn Cinema Demo Quan 1 và Screen 1. Mô phỏng `isActive=false` cho A2 trong phản hồi tại trình duyệt. Kiểm tra nút vẫn mở hộp sửa nên chữ A2 cần đạt độ tương phản như nút đang hoạt động. Đo thêm C2 và E2, rồi đối chiếu với hai ghế còn trống trên trang chọn ghế khách hàng.
4. Dùng phản hồi mẫu tại trình duyệt cho vé `pending_payment` ở Vé của tôi, danh sách có cả `checked_in` và `confirmed` ở Soát vé, cùng Dashboard có bốn ngày, hai phim và hai rạp. Mở Dashboard bằng Staff để kiểm tra liên kết Soát vé và bằng Admin để kiểm tra biểu đồ. Các phản hồi mẫu chỉ phục vụ hiển thị, không cập nhật dữ liệu nghiệp vụ.
5. Trong DevTools, kiểm tra `color`, `background-color`, `opacity`, `fill` và `stroke` sau khi hiệu ứng chuyển màu kết thúc. Lần đo dùng màu tính toán của Chrome, ghép các lớp nền và độ mờ bằng mẫu màu trong trình duyệt, rồi đối chiếu với vùng nền phẳng trong ảnh. Với ghế khách hàng, lấy nền tựa ghế phía sau chữ, gồm lớp SVG có `fill-opacity="0.14"`. Tránh lấy màu ở mép chữ đã khử răng cưa.
6. Từ cặp sRGB trong CSV, tính tỷ lệ `(L_sáng + 0,05) / (L_tối + 0,05)` với độ chói tương đối theo WCAG. Số liệu chỉ phản ánh các mẫu đã đo, chưa đủ để đánh giá toàn bộ giao diện theo WCAG AA.

#### Kết quả sau khi sửa màu (After)

Ngày 26/12/2026, sau khi điều chỉnh màu trên bản dựng production dựa trên commit `e8e6e02`, **56/56 mẫu** đạt ngưỡng tương ứng trong [bảng kết quả sau điều chỉnh](accessibility/after/contrast/contrast.csv). Cả 17 trường hợp từng dưới ngưỡng đều đạt yêu cầu. Đường doanh thu hiển thị ở cả giao diện sáng và tối.

Trước khi chỉnh màu, mã nguồn `apps/web` tại `e8e6e02` giống với `b53d894`. Lần đo sau sử dụng dữ liệu mẫu của phiên bản `e8e6e02` trên PostgreSQL 17 Alpine riêng với 27 migration và 3 tệp seed. Nhóm giữ nguyên các trạng thái mẫu, Chrome 159, Playwright 1.59.1, khung nhìn 1280 × 940 px và tỷ lệ điểm ảnh bằng 1.

| Phần tử | Sáng | Tối |
|---|---:|---|
| Tên combo | 19,80 → 19,27 | 13,98 → 13,98 |
| Tiêu đề sắp xếp, mẫu riêng | 18,92 → 6,01 | 13,98 → 5,44 |
| Ghế Admin A2 đã tắt | 6,92 → 6,92 | 4,53 → 6,82 |
| Ghế Admin VIP C2 | 6,32 → 5,80 | 7,76 → 6,38 |
| Ghế Admin đôi E2 | 4,85 → 5,62 | 6,97 → 6,19 |
| Ghế khách VIP C2 | 5,71 → 4,88 | 5,85 → 5,12 |
| Ghế khách đôi E2 | 6,05 → 5,11 | 7,10 → 6,29 |
| Chờ thanh toán | 6,32 | 7,35 |
| Đã check-in | 7,13 | 8,40 |
| Liên kết Soát vé | 4,70 | 5,44 |
| Nhãn trục của bốn biểu đồ | 5,74 | 9,85 |
| Đường doanh thu ngày và cột phim | 6,29 | 5,44 |
| Đường tỉ lệ lấp đầy | 3,30 | 4,44 |
| Cột doanh thu theo cụm rạp | 5,70 | 5,38 |

#### Minh chứng trước và sau khi điều chỉnh độ tương phản

Hai bảng dữ liệu [trước điều chỉnh](accessibility/before/contrast/contrast.csv) và [sau điều chỉnh](accessibility/after/contrast/contrast.csv) ghi nhận 56 phép đo mỗi lần. Các ảnh dưới đây minh họa sáu trường hợp tiêu biểu. Trong cả hai lần chụp sơ đồ ghế quản trị, con trỏ chuột đặt tại ghế C2.

| Màn hình | Giao diện | Trước | Sau |
|---|---|---|---|
| Ghế Admin | Sáng | [Lưới ghế](accessibility/before/contrast/vip-light.png) | [Trang quản lý ghế](accessibility/after/contrast/vip-light.png) |
| Ghế Admin | Tối | [Lưới ghế](accessibility/before/contrast/vip-dark.png) | [Trang quản lý ghế](accessibility/after/contrast/vip-dark.png) |
| Vé của tôi | Sáng | [Chờ thanh toán](accessibility/before/contrast/pending-light.png) | [Chờ thanh toán](accessibility/after/contrast/pending-light.png) |
| Soát vé | Tối | [Đã check-in](accessibility/before/contrast/staff-dark.png) | [Đã check-in](accessibility/after/contrast/staff-dark.png) |
| Dashboard | Sáng | [Biểu đồ](accessibility/before/contrast/charts-light.png) | [Biểu đồ](accessibility/after/contrast/charts-light.png) |
| Dashboard | Tối | [Biểu đồ](accessibility/before/contrast/charts-dark.png) | [Biểu đồ](accessibility/after/contrast/charts-dark.png) |

Ở giao diện sáng, chữ trên ghế VIP đậm hơn ở cả hai trạng thái. Chữ trên ghế đôi chỉ đậm hơn khi rê chuột. Với ghế đã tắt, nút giữ nguyên độ rõ của chữ và đổi màu viền khi rê chuột. Giao diện tối giữ nguyên màu ghế. Các điều chỉnh này không thay đổi ghế thường, màu nền phân loại ghế, kích thước, bố cục hoặc cách mở hộp thoại chỉnh sửa.

Mẫu sắp xếp chuyển từ `hover:text-primary` sang `hover:text-brand`. Đường doanh thu và cột doanh thu theo phim dùng trực tiếp `var(--brand)`. Trên giao diện sáng, cột phim trước đây đạt ngưỡng với màu đen mặc định. Sau điều chỉnh, cột phim có cùng màu với đường doanh thu. Chú giải giữ nguyên màu chữ của thẻ.

Trong lần đo sau điều chỉnh, nhóm lấy màu nền xuất hiện nhiều nhất trong vùng phần tử trên ảnh chụp từ Chrome, dùng canvas để quy đổi màu chữ hoặc SVG sang sRGB và áp dụng độ mờ. Một số mẫu ghế trên giao diện tối chênh lệch một đơn vị ở từng kênh màu sau khi quy đổi. Lớp màu ghế khách và độ mờ của ghế đã tắt trên trang quản trị vẫn giữ nguyên. Cả hai lần đo đều đối chiếu tỷ lệ với ngưỡng trước khi làm tròn.

Ngoài 56 mẫu trên, nhãn “Chờ thanh toán” ở trang Chi tiết vé và Tra cứu vé đạt 6,32:1 trên nền sáng và 7,35:1 trên nền tối. Khi kiểm tra bằng bàn phím, nút sắp xếp trong mẫu thử, nút ghế A2 và liên kết Soát vé đều có chỉ báo tiêu điểm. Phím Enter mở hộp thoại chỉnh sửa A2 hoặc chuyển đến trang Soát vé tùy phần tử đang nhận tiêu điểm. Không ghi nhận hiện tượng tràn ngang toàn trang ở 768 px trên các màn hình đã kiểm tra. Các trang khách hàng cũng cho kết quả tương tự ở 360 px. Kết quả chỉ phản ánh các trạng thái đã đo.

### Dịch chuyển bố cục khi tải trực tiếp

Mỗi ô dưới đây ghi **từng sự kiện dịch chuyển** trong một lượt mở mới ở giao diện tối. Dấu “—” nghĩa là không ghi nhận sự kiện trong khoảng quan sát. [Dữ liệu gốc của 12 lượt](accessibility/before/layout-shifts.json) lưu giá trị làm tròn đến 4 chữ số thập phân và đoạn HTML của phần tử bị dịch chuyển trong trường `sh`.

| Trang | 360 × 800 | 768 × 1024 | 1280 × 800 |
|---|---:|---:|---:|
| Trang chủ | — | — | — |
| Danh sách phim | 0,2313 | — | — |
| Chi tiết phim | 0,1411 | 0,0295 | 0,0133 và 0,0003 |
| Chọn ghế | 0,0036 · 0,0852 · 0,0133 | 0,0006 | 0,0225 |

Ở 360 px, chân trang dịch xuống khi nội dung tải thay cho dòng “Đang tải…”. Trang chọn ghế còn ghi nhận dịch chuyển ở vùng trạng thái và thao tác. Khi mở lại ba lần, hiện tượng ở danh sách phim xuất hiện 2/3 lượt, ở chi tiết phim 1/3 lượt và ở chọn ghế 3/3 lượt. Chưa có bằng chứng quy nguyên nhân cho việc tải poster.

Các giá trị trên dùng để định vị phần tử bị dịch chuyển. Tệp gốc không lưu thời điểm của từng sự kiện nên không thể xác định chính xác cửa sổ tính CLS bằng cách cộng các giá trị. Kết quả Lighthouse Desktop của trang chủ được trình bày riêng trong [báo cáo hiệu năng](FRONTEND-PERFORMANCE.md#lighthouse-desktop).

### CLS trước và sau khi điều chỉnh khung chờ

Ngày 26/12/2026, nhóm đo lại bằng `PerformanceObserver` để có thời điểm của từng sự kiện. Bản trước dùng mã web tại `dccc89c`. Bản sau gồm thay đổi về khung chờ và chỉ báo cuộn ghế trong [LazyPages.jsx](../apps/web/src/routes/LazyPages.jsx), [CatalogSkeletons.jsx](../apps/web/src/components/catalog/CatalogSkeletons.jsx), [SeatSkeleton.jsx](../apps/web/src/components/booking/SeatSkeleton.jsx) và [SeatMap.jsx](../apps/web/src/components/booking/SeatMap.jsx). Trang chủ được giữ làm đối chứng.

Mỗi bản có **72 lượt tải mới** trên Chrome 159, giao diện tối, chưa đăng nhập. Nhóm kiểm tra bốn trang ở ba kích thước, với hai điều kiện phản hồi và ba lần lặp cho mỗi tổ hợp. Core API sử dụng PostgreSQL 17 với dữ liệu mẫu. Trang chi tiết dùng phim *Dune: Phần Hai*. Sơ đồ ghế dùng phòng 1 có 55 ghế.

Để đo lại, đăng ký bộ quan sát `layout-shift` trước khi điều hướng và ghi đến 2,6 giây sau sự kiện `load`. Loại các sự kiện có `hadRecentInput`. Bắt đầu một nhóm mới khi khoảng cách giữa hai sự kiện liên tiếp từ 1 giây hoặc thời gian tính từ sự kiện đầu nhóm đạt 5 giây. CLS của lượt đo là tổng lớn nhất trong các nhóm, bằng 0 nếu không có sự kiện. Với điều kiện API chậm, Playwright trì hoãn từng yêu cầu tới `/api/v1/` thêm 600 ms trước khi chuyển tiếp.

Mỗi ô ghi **trung vị trước → sau**. CLS càng thấp thì bố cục càng ổn định.

| Trang | Độ trễ bổ sung | 360 × 800 | 768 × 1024 | 1280 × 800 |
|---|---:|---:|---:|---:|
| Trang chủ | 0 và 600 ms | 0,03623 → 0,03623 | 0,02984 → 0,02984 | 0,01712 → 0,01712 |
| Danh sách phim | 0 và 600 ms | 0,23141 → 0,00007 | 0,11436 → 0,00002 | 0,14097 → 0,00027 |
| Chi tiết phim | 0 ms | 0,14720 → 0,00007 | 0,03584 → 0,00958 | 0,01760 → 0,00027 |
| Chi tiết phim | 600 ms | 0,14122 → 0,00007 | 0,03584 → 0,00958 | 0,01386 → 0,00027 |
| Chọn ghế | 0 ms | 0,10223 → 0,00007 | 0,00066 → 0,00087 | 0,02283 → 0,00027 |
| Chọn ghế | 600 ms | 0,10223 → 0,00007 | 0,00056 → 0,00066 | 0,02251 → 0,00027 |

Hai điều kiện được ghi chung khi có cùng trung vị ở cả ba kích thước. Ở 360 px, thay đổi rõ nhất nằm ở danh sách phim. Khung chờ dành sẵn chỗ cho bộ lọc và lưới phim trước khi tải xong mã trang. Ở 768 px, chân trang chi tiết phim vẫn dịch chuyển nhẹ và CLS trang chọn ghế tăng dưới 0,0003 trong cả hai điều kiện. Số liệu chỉ phản ánh giai đoạn tải trực tiếp với dữ liệu đã nêu.

### Hộp thoại và thao tác bàn phím

| Tình huống | Cách kiểm tra | Kết quả |
|---|---|---|
| Biểu mẫu quản trị ở 768 × 512 | Mở form thêm cụm rạp, tạo người dùng và thêm suất chiếu. Gửi form trống để hiện lỗi. | Trước khi sửa, ba form cao lần lượt 606, 568 và 548 px. Sau khi giới hạn chiều cao ở 90% khung nhìn, mỗi form cao khoảng 461 px. Có thể cuộn và dùng Tab đến nút gửi. |
| Đóng [Dialog](../apps/web/src/components/ui/dialog.jsx) | Mở bằng Enter, thử Tab, Shift+Tab và Escape trên 14 hộp thoại ở 768 × 512 sáng, tối và 1280 × 800 sáng. | Cả 42 lượt đều trả tiêu điểm về nút mở. Kiểm tra riêng nút Hủy, nút đóng, hai dòng khác nhau và trường hợp nút mở biến mất hoặc bị vô hiệu hóa. |
| [Xác nhận hủy vé](../apps/web/src/components/booking/CancelBookingDialog.jsx) | Dùng tên phim 255 ký tự, tên rạp 120 ký tự, 8 ghế và mô phỏng HTTP 409 `CANCEL_WINDOW_CLOSED`. Thử trên trang tra cứu, chi tiết vé và bên trong lịch sử đặt vé. | Với mẫu tên viết hoa, chiều cao sau lỗi giảm từ 826 xuống 576 px ở 360 × 640 và từ 566 xuống khoảng 461 px ở 768 × 512, trên cả hai giao diện. Phần giữa cuộn riêng. Hai nút vẫn hiện, tiêu điểm chuyển đến lỗi và lý do đã nhập được giữ lại. |

Hộp thoại hủy vé được kiểm tra trong 27 trường hợp với dữ liệu thường, dữ liệu dài và chuỗi không có khoảng trắng, cùng hai lượt bổ sung bỏ trống lý do. Phản hồi hủy vé được mô phỏng trong trình duyệt. Với trailer, nhóm kiểm tra việc mở, đóng và trả tiêu điểm.

### Quét lại các trạng thái tương tác

Trước khi sửa [Select](../apps/web/src/components/ui/select.jsx), nhóm thực hiện 70 lượt kiểm tra bổ sung trên bản web đã có các điều chỉnh về CLS và hộp thoại. Trong đó có 24 lượt trên bốn trang khách hàng, 12 lượt liên quan đến poster, 12 lượt về vé và hủy vé, 22 lượt về các thành phần giao diện. Các trạng thái gồm bảng đang tải, lỗi, thử lại, danh sách rỗng, có dữ liệu, thông báo thành công và lỗi cạnh trường nhập. Một số phản hồi được mô phỏng để tái hiện các trạng thái này.

Cả 70 lượt không có tràn ngang toàn trang. Trong 64 lượt, axe không ghi nhận vi phạm. Sáu lượt còn lại báo `aria-hidden-focus` khi mở bộ lọc ở danh sách phim và trang quản lý phim. Radix ẩn vùng nền khỏi cây trợ năng nhưng các vùng này vẫn chứa liên kết và nút có thể nhận tiêu điểm. Phiên bản `99f2684` bổ sung `inert` cho các vùng nền do Radix đánh dấu, giữ nguyên trạng thái `inert` đã có và khôi phục các vùng vừa thay đổi khi đóng.

| Phạm vi kiểm tra sau sửa | Khung nhìn | Số lượt sáng và tối |
|---|---|---:|
| Phim — thể loại, phân loại tuổi, sắp xếp | 360 × 640, 768 × 512, 1280 × 800 | 18 |
| Quản lý phim — trạng thái, thể loại, phân loại tuổi, sắp xếp | 768 × 512, 1280 × 800 | 16 |

Trong **34 lượt mở bộ lọc**, axe không ghi nhận vi phạm theo bốn nhóm quy tắc nêu trên. Trang không tràn ngang và Escape trả tiêu điểm về đúng bộ lọc. Nhóm kiểm tra thêm 21 tình huống với dữ liệu mô phỏng, gồm mở bằng Enter rồi thoát bằng Escape, mở bằng Space rồi chọn bằng Enter và bấm chuột ra ngoài. Khi kiểm tra lại, dùng phím mũi tên, Home, End, Tab và Shift+Tab trong danh sách. Sau khi đóng, kiểm tra có thể tương tác với nội dung nền, kể cả khi quay lại trang trước lúc danh sách đang mở.

Các lượt bổ sung tập trung vào trạng thái vừa sửa. Nhóm chưa kiểm tra trực tiếp bằng NVDA và chưa đánh giá toàn bộ tiêu chí WCAG AA.

## Cách kiểm tra lại

### 1. Chuẩn bị ứng dụng

Dùng bản mã nguồn sạch tại commit cần đối chiếu, Chrome và PostgreSQL riêng cho kiểm thử. Cấu hình Core API theo [hướng dẫn của dự án](../README.md#chạy-dev-không-cần-docker-cho-mã-nguồn). Kiểm tra `CORE_DATABASE_URL` trỏ đúng cơ sở dữ liệu thử trước khi chạy migration và seed. Các lệnh PowerShell dưới đây chạy từ thư mục gốc. Có thể đổi cổng nếu cập nhật đồng bộ địa chỉ ở cả hai cửa sổ.

**Cửa sổ 1 — Core API và dữ liệu mẫu**

```powershell
Remove-Item Env:NODE_ENV -ErrorAction SilentlyContinue
npm ci
$env:API_PORT = '15405'
$env:CLIENT_ORIGIN = 'http://127.0.0.1:4189'
npm run migrate --workspace=@cinema/api
npm run seed --workspace=@cinema/api
npm run dev:api
```

**Cửa sổ 2 — Web production**

Chạy sau khi cửa sổ 1 đã cài xong các gói và API sẵn sàng.

```powershell
Remove-Item Env:NODE_ENV -ErrorAction SilentlyContinue
$env:VITE_API_BASE_URL = 'http://127.0.0.1:15405/api/v1'
npm run build
npm run preview --workspace=@cinema/web -- --host 127.0.0.1 --port 4189 --strictPort
```

Mở `http://127.0.0.1:4189/` và kiểm tra hai danh sách phim đã có dữ liệu. Dùng phim **Con Mắt Thứ Ba** và chọn suất đang mở bán để vào sơ đồ ghế. Đường dẫn có `:id` trong bảng kiểm tra dùng ID do hệ thống tạo.

Tra cứu vé Guest bằng mã mẫu `DEMO0001` và email `demo@example.com` trước khi thay đổi dữ liệu mẫu. Các màn hình có phân quyền cần tài khoản thử đúng vai trò. Ba tệp seed chưa tạo sẵn các tài khoản này. Lần đo dùng tài khoản riêng trong cơ sở dữ liệu tạm và gắn vé mẫu cho Customer sau khi kiểm tra Guest. Khi kiểm tra lại có thể dùng một vé khác thuộc tài khoản Customer.

### 2. Chọn công cụ kiểm tra

**Kiểm tra thủ công.** Chrome DevTools có sẵn các công cụ kiểm tra bố cục, tên truy cập, độ tương phản và dịch chuyển bố cục. Có thể thực hiện các bước này mà không cần cài Playwright. Để quét thêm bằng axe trong Chrome, cài tiện ích axe DevTools, mở thẻ **axe DevTools** trong DevTools và quét toàn trang ở trạng thái cần kiểm tra. Phiên bản và bộ quy tắc của tiện ích có thể khác lần đo gốc.

**Chuẩn bị môi trường tự động như lần đo gốc.** Với Node.js và Google Chrome đã cài trên máy, mở một cửa sổ PowerShell riêng. Cài hai gói trong thư mục tạm ngoài dự án để giữ nguyên các tệp phụ thuộc của CineVN.

```powershell
$tools = Join-Path $env:TEMP ("cinevn-audit-" + (Get-Date -Format yyyyMMdd-HHmmss))
New-Item -ItemType Directory -Path $tools
Set-Location $tools
npm init -y
npm install --save-exact playwright@1.59.1 axe-core@4.14.1
```

Playwright sử dụng Google Chrome có sẵn trên máy qua `channel: 'chrome'`. Phép đo gốc sử dụng trực tiếp thư viện Playwright, không yêu cầu `playwright.config.ts`. Các lệnh trên chỉ cài đặt công cụ. Kho mã nguồn không bao gồm tập lệnh tự động thực hiện 164 lượt kiểm tra.

### 3. Đối chiếu từng màn hình

1. Trong Chrome DevTools, mở thanh công cụ thiết bị, chọn **Responsive** và đặt chiều rộng theo [bảng kiểm tra](accessibility/before/checks.csv). Dùng chiều cao 800 px ở 360 và 1280 px, 1024 px ở 768 px. Riêng các lượt bổ sung cho quản lý người dùng, sửa phim, hồ sơ Admin và soát vé dùng chiều cao 900 px.
2. Lần lượt bật giao diện tối và sáng. Kiểm tra nội dung, nút thao tác, khả năng cuộn và nhãn. Trong Console, so sánh `document.documentElement.scrollWidth - window.innerWidth` với 0. Kiểm tra riêng các vùng cuộn cục bộ như sơ đồ ghế và bảng quản trị.
3. Trong **Elements → Accessibility**, đối chiếu tên truy cập với chữ hiển thị. Dùng bộ chọn màu của DevTools kiểm tra thêm độ tương phản chữ thường tối thiểu 4,5:1 và chữ lớn 3:1. Khi dùng axe, so sánh mã quy tắc và phần tử bị báo với [kết quả Before](accessibility/before/axe-findings.json).
4. Trở lại trang bằng bàn phím, thực hiện các thao tác trong bảng trên. Kiểm tra thêm chiều ngược bằng Shift+Tab, khả năng nhìn thấy viền tiêu điểm và thông báo lỗi ngay cạnh trường nhập.
5. Để kiểm tra dịch chuyển, mở từng URL trực tiếp trong phiên mới. Trong **Performance**, chọn ghi và tải lại trang. Không cuộn hoặc nhấp trong lúc tải. Xem từng sự kiện **Layout shifts** và phần tử bị dịch chuyển. Lần đo gốc dùng `PerformanceObserver` từ đầu trang, loại các sự kiện có `hadRecentInput` và đọc kết quả khoảng 1,6 giây sau sự kiện `load`. Lặp lại ba lần ở 360 px để kiểm tra mức độ tái hiện.

Khi so sánh sau khi sửa, giữ cùng dữ liệu, trạng thái đăng nhập, giao diện và kích thước khung nhìn. Ghi riêng commit, trình duyệt và các điều kiện thay đổi giữa hai lần đo.
