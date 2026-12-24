# Chọn ghế

`SeatMap` hiển thị màn hình rạp, chú thích và nội dung hàng ghế do component cha cung cấp. Khi tải, lỗi hoặc không có nội dung, hiển thị phản hồi tương ứng. Truyền `null` khi sơ đồ trống.

## Luồng dữ liệu

Đặt `SeatSelectionSummary` và `SeatMap` trong cùng `BookingProvider` đã có ở `main.jsx`. Mỗi `BookingSeat` nhận `seat` gồm `id` ổn định, `label` (ví dụ A1), `row` (A), `col` (1), `type` và prop `status` riêng (available, held hoặc booked). Đây là dữ liệu hiển thị nội bộ.

1. Click, Enter hoặc Space trên nút ghế khả dụng phát `TOGGLE_SEAT` với payload là `seat`.
2. `bookingReducer` thêm hoặc bỏ theo ID. Sơ đồ và danh sách cùng đọc `state.selectedSeats` từ Context. Trạng thái selected được suy ra khi hiển thị.
3. Khi đạt `MAX_SEATS_PER_BOOKING`, chỉ có thể bỏ chọn. Khi luồng cha gửi `INIT_SHOWTIME` cho suất mới, reducer xóa lựa chọn cũ.

## Trang chọn ghế

Từ lịch chiếu hoặc link trực tiếp, route `/showtimes/:showtimeId/seats` tải riêng `SeatMapPage`. TanStack Query dùng ID trong URL để lấy `GET /api/v1/showtimes/:id`, sau đó gọi `GET /api/v1/showtimes/:showtimeId/seats` khi suất còn bán và chưa bắt đầu. Khi đến giờ chiếu, trang đóng sơ đồ theo đồng hồ thiết bị. Dữ liệu đến từ API, trình duyệt không truy cập bảng trực tiếp.

`selectSeats` chuyển `rowLabel/colNumber/seatType` thành `row/col/type` cho cả sơ đồ và quy tắc ghế lẻ. Mọi hàng dùng cùng số cột, đặt ghế tại cột gốc kể cả sau lối đi và ghế tắt. Ghế đôi dùng một ID và một vị trí trong giới hạn 8. Trạng thái `held` không cho biết chủ lượt giữ. Trang chưa tạo lượt giữ.

TanStack Query chỉ tải lại danh sách ghế mỗi 5 giây khi tab đang hiển thị. Khi trở về tab hoặc kết nối lại, trang cập nhật ghế, tôn trọng `Retry-After` khi gặp 429. Lỗi tạm thời giữ nguyên sơ đồ gần nhất kèm cảnh báo. Khi API trả 404, trang dừng polling.

Sau phản hồi thành công, `SYNC_SEAT_AVAILABILITY` bỏ các ghế không còn khả dụng của đúng suất. Thông báo liệt kê mã ghế bị bỏ, cập nhật khi ghế trống lại và xóa khi người dùng thay đổi lựa chọn. Giá và cảnh báo ghế lẻ được tính lại từ lựa chọn còn lại.

Khi chọn ghế, `SeatSelectionSummary` gọi `validateSeatSelection` từ shared để báo mã ghế lẻ mới phát sinh. Người dùng vẫn có thể điều chỉnh lựa chọn. Ví dụ trên Screen 3 khi hàng C còn trống, chọn C3 và C4 sẽ để lẻ C5 cạnh lối đi. Chọn thêm C5 để xóa cảnh báo.

`TicketSubtotal` dùng `calculateBookingTotal` và `pricing` của suất để tính tạm tiền vé. Mỗi ghế đôi tính một lần. Thiếu bảng giá thì hiện thông báo. Giá chính thức do Booking tính lại.

## API giữ ghế dùng chung cho SeatMap và Checkout

Trong `lib/seatHoldApi.js`, truyền trạng thái xác thực hiện tại sau khi khôi phục đăng nhập. Nút **Tiếp tục chọn bắp nước** cần API Hold của A và nhánh Checkout có `state.hold` cùng route `/showtimes/:showtimeId/checkout` của C2d. Khi reducer chưa hỗ trợ Hold, SeatMap không hiển thị nút để tránh tạo lượt giữ không thể tiếp tục.

`useSeatHold` dùng mutation khi khách xác nhận lựa chọn hợp lệ và đã có giá. Trong lúc gửi, khóa nút ghế, tạm dừng polling và hủy GET ghế đang chạy. Khi server xác nhận, gửi `SET_HOLD` và chỉ chuyển trang sau khi Context đã nhận đúng lượt giữ. Reducer bỏ qua `SYNC_SEAT_AVAILABILITY` khi có Hold. Nếu tranh ghế, tải lại sơ đồ để cập nhật lựa chọn và tổng tiền.

- Tạo `const createSeatHold = prepareSeatHold({ showtimeId, seatIds })` một lần cho mỗi thao tác. Gọi `await createSeatHold(auth)` khi khách xác nhận. Chỉ khi đó Guest chưa có token mới cần phiên Guest. Body không chứa giá hoặc người dùng.
- Nếu mất phản hồi, giữ nguyên hàm để thử lại cùng UUID và body. Hai lần gọi đồng thời dùng chung một Promise. Khi thử lại sau POST, đối chiếu kết quả với `GET /seat-holds/active` vì phản hồi cũ không gia hạn lượt giữ. Tạo thao tác mới khi đổi ghế, đổi chủ hoặc sau lỗi nghiệp vụ. Tôn trọng `retryAfter` trước khi thử lại.
- Dùng `activeSeatHoldOptions(auth)` với TanStack Query để chia sẻ GET theo chủ. Chỉ dùng kết quả vừa xác minh để tiếp tục. `getActiveSeatHold(auth, signal)` trả về Hold hoặc `null` khi người gọi không có lượt giữ. Không tạo Guest để tra cứu. Khi đổi phiên, hủy và xóa truy vấn cũ bằng `clearActiveSeatHold(queryClient)`.
- Kết quả Hold gồm `holdId`, `showtimeId`, `seatIds`, `expiresAt`. Backend quản lý `seat_holds` và `seat_hold_items`. Phần ghi vào BookingContext và đếm ngược thuộc C2d.

`SeatHoldBoundary` kiểm tra lượt giữ theo phiên khi vào SeatMap, khi POST chưa rõ kết quả hoặc gặp `ACTIVE_HOLD_EXISTS`. Nếu GET đầu tiên chưa thấy lượt giữ và polling sau đó báo ghế vừa chọn là `held`, xác minh thêm một lần trước khi bỏ ghế. Chỉ GET active xác nhận chủ. Khi khách bấm Back, giữ nguyên hạn và chỉ về Checkout khi khách bấm **Tiếp tục đặt vé** và lượt giữ vẫn hợp lệ. Nếu GET lỗi, cho thử lại và tôn trọng `Retry-After`.

C2e quản lý `state.holdTransfer` tại BookingProvider. SeatMap chờ khi `pending`, cho quay lại Checkout giải quyết khi `conflict` và xác minh khi `idle`. Nếu thiếu dữ liệu ghế trong Context, Checkout khôi phục từ API theo đúng suất. C phụ trách xác nhận nhả, chuyển chủ và kiểm tra lại combo. Guest mất token sau F5 cần chọn lại.

### Guest đăng nhập trong lúc gửi yêu cầu giữ ghế

`useSeatHold` gọi đồng bộ `trackGuestHold({ showtimeId, selectedSeats, promise, recover })` từ BookingProvider trước khi hủy polling hoặc gửi POST. Provider giữ thao tác trong ref và trả `false` nếu đã có thao tác chưa giải quyết. Khi đó B không gửi thêm yêu cầu. Khi chưa ghép Provider của C, SeatMap vẫn xử lý theo luồng cũ.

- Khi Guest vẫn chọn ghế trên SeatMap, B xử lý kết quả. Khi đăng nhập, C giữ token Guest trong RAM, đặt `holdTransfer` thành `pending` và tiếp quản thao tác. Chỉ xử lý kết quả còn khớp thao tác và tài khoản đích. Không dispatch trùng với B.
- `promise` trả Hold đã kiểm tra phiên Guest gốc, suất, ghế và hạn. Nếu đăng nhập trước khi gửi, lỗi `HOLD_NOT_SENT` cho biết chưa có POST. Nếu phiên Guest gốc thay đổi, dừng xử lý kết quả cũ.
- Khi mất phản hồi, `await recover()` chỉ đọc GET active bằng token Guest gốc. Kết quả `null` có thể đến trước khi POST hoàn tất. Nếu khách yêu cầu thử lại, `await recover({ retry: true })` kiểm tra lại trước, chỉ phát lại POST chưa rõ kết quả với đúng key và body khi cần, rồi đối chiếu GET active. Không dùng JWT, refresh hoặc tạo Guest mới để phục hồi.
- C dùng PUT chuyển chủ với cả hai token, quản lý xung đột và dọn ref sau khi giải quyết. B không nhả ghế hoặc tự chuyển chủ.

## Kiểm thử

Trong `SeatHoldFlow.test.jsx`, kiểm tra Back, mất phản hồi POST, polling đến sau, đổi phiên và chuyển chủ với API và phần C mô phỏng. Khi ghép A/B/C, thử Back rồi tiếp tục và đối chiếu cùng holdId, expiresAt, một POST duy nhất. Giả lập mất phản hồi 201 sau khi server lưu thành công, sau đó thử lỗi GET active và kiểm tra nút thử lại.

Chạy `npm run test -w @cinema/web -- seatHoldApi.test.js` để kiểm tra API giữ ghế qua apiClient thật và HTTP mô phỏng. `SeatHoldFlow.test.jsx` mô phỏng API và phần nhận Hold của C2d, kiểm tra điều kiện tiếp tục, khóa ghế, hủy polling, retry và chuyển trang. Để kiểm tra thực tế, ghép A/B/C, mở hai phiên Guest riêng, cùng chọn một ghế rồi tiếp tục trước lần polling kế tiếp. Chỉ một phiên được chuyển sang Checkout.

Với hàng dài, dùng `SeatRow` nhận `label` và nội dung hàng do component cha bố trí. Đặt chiều rộng tối thiểu cho khung chung các hàng để sơ đồ cuộn ngang trong SeatMap. Nhãn hàng bám bên trái khi cuộn.

Kiểm tra trong trình duyệt với một hàng mẫu 30 ghế ở 360, 768 và 1280 px. Dùng Tab đến ghế cuối rồi Shift+Tab trở về đầu. Viền focus phải nằm trọn trong vùng cuộn và không bị nhãn hàng che. Chọn đủ 8 ghế, kiểm tra danh sách xuống dòng và trang không tràn ngang. RTL kiểm tra tên nhóm hàng, còn vị trí thực tế cần trình duyệt.

Từ thư mục gốc chạy `npm run test -w @cinema/web -- SeatMap.test.jsx SeatSelection.test.jsx SeatMapPage.test.jsx SeatPolling.test.jsx bookingReducer.test.js`. RTL mock `apiFetch`. Khi chạy với seed Screen 3, kiểm tra cột 6, B3 và D9 được chừa trống. Dùng Tab để chuyển qua các ghế khả dụng, Enter hoặc Space để chọn và bỏ chọn. Đổi suất và kiểm tra lựa chọn cũ đã được xóa.

## C · Giữ ghế trong Checkout

Tại `/showtimes/:showtimeId/checkout`, Checkout đọc lượt giữ từ `BookingContext` và đếm ngược theo `expiresAt` của máy chủ. Quay lại sơ đồ ghế không gia hạn hay tự nhả ghế.

- Khi tải lại trang, Customer chờ khôi phục đăng nhập rồi gọi `GET /seat-holds/active` và đối chiếu ghế với sơ đồ. Guest mất token khi tải lại trang nên cần chọn lại ghế.
- Khi Guest đăng nhập, `useHoldTransfer` gọi `PUT /seat-holds/:id/owner` với cả JWT và token Guest. Nếu tài khoản đã có lượt giữ khác, khách chọn lượt muốn dùng và phải xác nhận trước khi nhả lượt của tài khoản.
- Khi khách xác nhận đổi ghế, Checkout gọi `DELETE /seat-holds/:id`. Nếu mất phản hồi, Checkout kiểm tra lại lượt giữ hiện tại.

Từ thư mục gốc, chạy `npm run test -w @cinema/web -- CheckoutHold.test.jsx SeatMapCheckout.test.jsx bookingReducer.test.js`. Các test dùng HTTP mô phỏng để kiểm tra bàn giao ghế, khôi phục, chuyển chủ và nhả ghế. Test reducer kiểm tra các thay đổi trạng thái trong bộ nhớ.

## C · Tạo đơn và thanh toán

Checkout gọi Core qua `/api/v1`. Trình duyệt không truy cập trực tiếp các bảng `seat_holds`, `bookings`, `booking_seats`, `booking_combos` và `idempotency_keys`. Xem [hợp đồng V22, mục 4](../../../../../docs/HOLD-CHECKOUT-API-CONTRACT.md).

### Từ lượt giữ ghế đến đơn vé

Khi khách xác nhận, `CheckoutBooking` gửi `POST /bookings` với `holdId`, danh sách combo và `expectedTotalAmount`. Guest gửi `X-Guest-Token` và thông tin liên hệ trong `guest`. Customer dùng JWT của tài khoản đang giữ ghế.

- Mỗi lần tạo đơn dùng một `Idempotency-Key` riêng, khác khóa giữ ghế. Nếu mất phản hồi, chọn **Kiểm tra lại đơn** trong cùng phiên để gửi lại đúng khóa và nội dung đã lưu trong bộ nhớ. Với lỗi 429, chờ theo `Retry-After`.
- Khi giá thay đổi, khách xem lại giá và xác nhận trước khi gửi yêu cầu mới. Lỗi 422 của Guest hiển thị tại ô tương ứng nếu Core trả về tên trường.
- Phản hồi 201 cho biết đơn đã tạo và đang chờ thanh toán. Checkout bỏ lượt giữ đã dùng và giữ lại mã đặt chỗ, kể cả khi chưa có link thanh toán.

### Mở và thử lại phiên thanh toán

`CheckoutPayment` kiểm tra `bookingId` và hạn phiên trước khi chuyển trang. Checkout và Tra cứu cùng dùng `validatePaymentUrl` để kiểm tra URL. Khi build web, đặt `VITE_PAYMENT_ORIGIN` trùng giao thức, tên máy và cổng của `PUBLIC_PAYMENT_URL` bên Payment. Mặc định local là `http://localhost:4001`. Khi triển khai lên cloud, dùng HTTPS.

Nếu đơn mới có link hợp lệ, Checkout mở ngay. Khi thiếu link, link không hợp lệ, nhận lại kết quả cũ hoặc khách quay lại và chọn tiếp tục, Checkout gọi `POST /bookings/:id/payment-sessions` với `:id` là `bookingId` của đơn hiện tại. Core trả 200 khi dùng lại phiên hoặc 201 khi tạo phiên mới. Bước này không gửi `Idempotency-Key` và không tạo lại đơn.

- Guest gửi email đã nhập trong `contact`. `omitAuth` ngăn tự gắn JWT, token Guest và tự làm mới JWT cho yêu cầu này.
- Customer dùng JWT. Sau khi làm mới JWT, Checkout chỉ xử lý kết quả nếu khách vẫn ở trang và đúng chủ đơn. Nếu đơn hết hạn hoặc không còn được thanh toán, khách có thể tra cứu trạng thái.

Payment đưa khách về `/lookup?bookingCode=...`. Trang Tra cứu gọi `POST /bookings/lookup` với mã đặt chỗ và thông tin liên hệ của Guest hoặc JWT của Customer. Chỉ kết quả từ Core mới xác nhận trạng thái vé.

### Kiểm thử

Từ thư mục gốc, chạy `npm run test -w @cinema/web -- checkoutBookingApi.test.js CheckoutHold.test.jsx LookupPage.test.jsx`. Các test dùng HTTP hoặc API mô phỏng để kiểm tra tạo đơn, gửi lại yêu cầu, xác thực, chuyển hướng và tra cứu.

Để kiểm tra tích hợp, chuẩn bị một suất đang mở bán và một tài khoản Customer đã xác thực email. Dùng hai phiên trình duyệt riêng cho Guest và Customer. Chọn ghế, tiếp tục đặt vé và mô phỏng thanh toán thất bại. Tại Tra cứu, Guest nhập lại email hoặc số điện thoại, hệ thống tự tra cứu cho Customer đã đăng nhập. Có thể thử thêm **Phiên hết hạn** trên trang Payment. Khi phiên hết hạn mà đơn vẫn còn hạn, khách vẫn có thể xin phiên mới. Chọn **Tiếp tục thanh toán**, mô phỏng thành công rồi kiểm tra cùng mã đặt chỗ và mã QR sau khi Core xác nhận.
