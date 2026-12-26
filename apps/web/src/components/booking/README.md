# Chọn ghế, đặt vé và thanh toán

Chọn ghế trên sơ đồ chỉ cập nhật lựa chọn trong trình duyệt. Khi khách bấm **Tiếp tục chọn bắp nước**, trang yêu cầu máy chủ giữ ghế. Checkout sử dụng lượt giữ đã xác nhận để tạo đơn. Các đường dẫn API bên dưới dùng tiền tố `/api/v1`.

## Luồng dữ liệu

`BookingSeat` và `SeatSelectionSummary` trong [SeatSelection.jsx](SeatSelection.jsx) cùng đọc lựa chọn qua `useBooking()` từ `BookingProvider` trong [main.jsx](../../main.jsx). `SeatMapPage` truyền các hàng ghế và phần tóm tắt vào `SeatMap` qua `children` và `summary`. Mỗi `BookingSeat` nhận `seat` gồm `id` ổn định, `label` (ví dụ A1), `row` (A), `col` (1), `type` và hai prop riêng là `status` (available, held hoặc booked) và `locked`.

1. Click, Enter hoặc Space trên nút ghế khả dụng phát `TOGGLE_SEAT` với payload là `seat`.
2. `bookingReducer` thêm hoặc bỏ theo ID. Sơ đồ và danh sách cùng đọc `state.selectedSeats` từ Context. Trạng thái selected được suy ra khi hiển thị.
3. Khi đạt `MAX_SEATS_PER_BOOKING`, chỉ có thể bỏ chọn. Khi luồng cha gửi `INIT_SHOWTIME` cho suất mới, reducer xóa lựa chọn cũ.

## Trang chọn ghế

Từ lịch chiếu hoặc link trực tiếp, route `/showtimes/:showtimeId/seats` tải riêng `SeatMapPage`. TanStack Query dùng ID trong URL để lấy `GET /showtimes/:id`, sau đó gọi `GET /showtimes/:showtimeId/seats` khi suất còn bán và chưa bắt đầu. Khi đến giờ chiếu, trang đóng sơ đồ theo đồng hồ thiết bị. Dữ liệu đến từ API, trình duyệt không truy cập bảng trực tiếp.

`selectSeats` chuyển `rowLabel/colNumber/seatType` thành `row/col/type` cho cả sơ đồ và quy tắc ghế lẻ. Mọi hàng dùng cùng số cột, đặt ghế tại cột gốc kể cả sau lối đi và ghế tắt. Ghế đôi dùng một ID và một vị trí trong giới hạn 8. Trạng thái `held` không cho biết chủ lượt giữ. Chỉ `GET /seat-holds/active` xác nhận lượt giữ hiện tại của khách.

### Trạng thái tải và cuộn

[SeatSkeleton.jsx](SeatSkeleton.jsx) cung cấp ba khung chờ. Mỗi khung giữ chỗ cho phần sắp hiển thị để hạn chế chân trang dịch chuyển.

| Khi nào | Khung chờ | Nơi sử dụng |
|---|---|---|
| Đang tải mã trang chọn ghế | `SeatPageSkeleton` | [LazyPages.jsx](../../routes/LazyPages.jsx) |
| Đang lấy thông tin suất chiếu | `ShowtimeSkeleton` | [SeatMapPage.jsx](../../pages/SeatMapPage.jsx) |
| Đang lấy sơ đồ hoặc khởi tạo lựa chọn cho suất mới | `SeatGridSkeleton` | [SeatMap.jsx](SeatMap.jsx) |

Năm hàng trong khung chờ chỉ minh họa bố cục. Số hàng và cột thực tế lấy từ API. Với hàng dài, `ScrollableRows` tính phạm vi cột nhìn thấy trước khi trình duyệt vẽ sơ đồ và cập nhật khi cuộn hoặc đổi kích thước. Nhãn hàng bám bên trái. Khi sơ đồ trống, `SeatMapPage` truyền `null` vào `children` của `SeatMap`. Nếu tải lỗi và chưa có dữ liệu, `SeatMap` hiển thị nút thử lại khi có hàm `onRetry`.

### Cập nhật trạng thái và giá vé

TanStack Query chỉ tải lại danh sách ghế mỗi 5 giây khi tab đang hiển thị. Khi trở về tab hoặc kết nối lại, trang cập nhật ghế, tôn trọng `Retry-After` khi gặp 429. Lỗi tạm thời giữ nguyên sơ đồ gần nhất kèm cảnh báo. Khi API trả 404, trang dừng polling.

Sau phản hồi thành công, `SYNC_SEAT_AVAILABILITY` bỏ các ghế không còn khả dụng của đúng suất. Thông báo liệt kê mã ghế bị bỏ, cập nhật khi ghế trống lại và xóa khi người dùng thay đổi lựa chọn. Giá và cảnh báo ghế lẻ được tính lại từ lựa chọn còn lại.

Khi chọn ghế, `SeatSelectionSummary` gọi `validateSeatSelection` từ shared để báo mã ghế lẻ mới phát sinh. Người dùng vẫn có thể điều chỉnh lựa chọn. Ví dụ trên Screen 3 khi hàng C còn trống, chọn C3 và C4 sẽ để lẻ C5 cạnh lối đi. Chọn thêm C5 để xóa cảnh báo.

Hàm `ticketSubtotal` dùng `calculateBookingTotal` và `pricing` của suất để tính tạm tiền vé. Mỗi ghế đôi tính một lần. Component `TicketSubtotal` hiển thị số tiền hoặc thông báo thiếu bảng giá. Giá chính thức do Booking tính lại.

## API giữ ghế dùng chung cho SeatMap và Checkout

[SeatSelectionSummary](SeatSelection.jsx) hiển thị nút tiếp tục khi nhận `checkout` từ trang chọn ghế. Khách vãng lai (Guest) hoặc khách hàng đã đăng nhập (Customer) cần có kết nối mạng, lựa chọn hợp lệ và giá tạm tính. [useSeatHold](useSeatHold.js) kiểm tra phiên, suất và thời điểm bắt đầu trước khi gửi yêu cầu qua [seatHoldApi.js](../../lib/seatHoldApi.js).

Trong lúc gửi `POST /seat-holds`, nút hiển thị **Đang giữ ghế…**. Trang khóa lựa chọn, tạm dừng polling và hủy yêu cầu lấy sơ đồ đang chạy. Khi server xác nhận, gửi `SET_HOLD` và chỉ chuyển trang sau khi Context đã nhận đúng lượt giữ. Reducer bỏ qua `SYNC_SEAT_AVAILABILITY` khi có Hold. Nếu tranh ghế, tải lại sơ đồ để cập nhật lựa chọn và tổng tiền.

- Tạo `const createSeatHold = prepareSeatHold({ showtimeId, seatIds })` một lần cho mỗi thao tác. Khi khách xác nhận, Customer dùng `createSeatHold(auth)`. Với Guest, `useSeatHold` gọi `createSeatHold(auth, { trackGuestHold, selectedSeats, beforePost: cancelPoll })` để xử lý cả trường hợp khách đăng nhập giữa chừng. Chỉ khi đó Guest chưa có token mới cần phiên Guest. Body không chứa giá hoặc người dùng.
- Nếu mất phản hồi, giữ nguyên hàm để thử lại cùng UUID và body. Hai lần gọi đồng thời dùng chung một Promise. Khi thử lại sau POST, đối chiếu kết quả với `GET /seat-holds/active` vì phản hồi cũ không gia hạn lượt giữ. Tạo thao tác mới khi đổi ghế, đổi chủ hoặc sau lỗi nghiệp vụ. Tôn trọng `retryAfter` trước khi thử lại.
- Dùng `activeSeatHoldOptions(auth)` với TanStack Query để chia sẻ GET theo chủ. Chỉ dùng kết quả vừa xác minh để tiếp tục. `getActiveSeatHold(auth, signal)` trả về Hold hoặc `null` khi người gọi không có lượt giữ. Không tạo Guest để tra cứu. Khi đổi phiên, hủy và xóa truy vấn cũ bằng `clearActiveSeatHold(queryClient)`.
- Kết quả Hold gồm `holdId`, `showtimeId`, `seatIds`, `expiresAt`. Backend quản lý `seat_holds` và `seat_hold_items`. `BookingContext` lưu lượt giữ trong bộ nhớ. `HoldTimer` hiển thị thời gian còn lại theo `expiresAt`.

`SeatHoldBoundary` kiểm tra lượt giữ theo phiên khi vào SeatMap, khi POST chưa rõ kết quả hoặc gặp `ACTIVE_HOLD_EXISTS`. Nếu GET đầu tiên chưa thấy lượt giữ và polling sau đó báo ghế vừa chọn là `held`, xác minh thêm một lần trước khi bỏ ghế. Chỉ GET active xác nhận chủ. Khi khách bấm Back, giữ nguyên hạn và chỉ về Checkout khi khách bấm **Tiếp tục đặt vé** và lượt giữ vẫn hợp lệ. Nếu GET lỗi, cho thử lại và tôn trọng `Retry-After`.

[BookingProvider](../../contexts/BookingContext.jsx) cung cấp `state.holdTransfer`. Khi trạng thái là `pending`, sơ đồ chờ chuyển lượt giữ. Khi có `conflict`, khách chọn **Kiểm tra lượt giữ** để giải quyết tại Checkout. Ở trạng thái `idle`, trang có thể xác minh lại lượt giữ theo phiên hiện tại.

### Guest đăng nhập trong lúc gửi yêu cầu giữ ghế

`useSeatHold` gọi đồng bộ `trackGuestHold({ showtimeId, selectedSeats, promise, recover })` từ BookingProvider trước khi hủy polling hoặc gửi POST. Provider giữ thao tác trong ref và trả `false` nếu đã có thao tác chưa giải quyết. Khi đó `useSeatHold` không gửi thêm yêu cầu.

- Khi khách vẫn là Guest, `useSeatHold` xử lý kết quả. Nếu khách đăng nhập trong lúc gửi, [useHoldTransfer](../../contexts/useHoldTransfer.js) tiếp quản thao tác, giữ token Guest trong bộ nhớ và đặt trạng thái chuyển chủ thành `pending`. Kết quả phải khớp thao tác và tài khoản đích để tránh cập nhật trùng.
- `promise` trả Hold đã kiểm tra phiên Guest gốc, suất, ghế và hạn. Nếu đăng nhập trước khi gửi, lỗi `HOLD_NOT_SENT` cho biết chưa có POST. Nếu phiên Guest gốc thay đổi, dừng xử lý kết quả cũ.
- Khi mất phản hồi, `await recover()` chỉ đọc GET active bằng token Guest gốc. Kết quả `null` có thể đến trước khi POST hoàn tất. Nếu khách yêu cầu thử lại, `await recover({ retry: true })` kiểm tra lại trước, chỉ phát lại POST chưa rõ kết quả với đúng key và body khi cần, rồi đối chiếu GET active. Không dùng JWT, refresh hoặc tạo Guest mới để phục hồi.

## Kiểm thử chọn và giữ ghế

Từ thư mục gốc, chạy các nhóm kiểm thử sau với HTTP hoặc API mô phỏng.

```powershell
npm run test -w @cinema/web -- SeatMap.test.jsx SeatSelection.test.jsx SeatMapPage.test.jsx SeatPolling.test.jsx bookingReducer.test.js
npm run test -w @cinema/web -- seatHoldApi.test.js SeatHoldFlow.test.jsx GuestHoldHandoff.test.jsx SeatMapCheckout.test.jsx CheckoutHold.test.jsx
```

Khi kiểm tra trên trình duyệt, mở hai phiên Guest riêng và cùng chọn một ghế. Nếu hai phiên tiếp tục trước lần cập nhật sơ đồ tiếp theo, chỉ một phiên được giữ ghế. Từ Checkout, quay lại sơ đồ rồi tiếp tục với cùng lượt giữ. Đối chiếu `holdId` và `expiresAt` trong Network, kiểm tra không phát sinh yêu cầu tạo lượt giữ mới.

Kiểm tra trong trình duyệt với một hàng mẫu 30 ghế ở 360, 768 và 1280 px. Dùng Tab đến ghế cuối rồi Shift+Tab trở về đầu. Viền focus phải nằm trọn trong vùng cuộn và không bị nhãn hàng che. Chọn đủ 8 ghế, kiểm tra danh sách xuống dòng và trang không tràn ngang. RTL kiểm tra tên nhóm hàng, còn vị trí thực tế cần trình duyệt.

Với dữ liệu mẫu Screen 3, kiểm tra cột 6, B3 và D9 được chừa trống. Dùng Tab để chuyển qua các ghế khả dụng, Enter hoặc Space để chọn và bỏ chọn. Đổi suất và kiểm tra lựa chọn cũ đã được xóa.

## Giữ ghế trong Checkout

Tại `/showtimes/:showtimeId/checkout`, Checkout đọc lượt giữ từ `BookingContext` và đếm ngược theo `expiresAt` của máy chủ. Quay lại sơ đồ ghế không gia hạn hay tự nhả ghế.

- Khi tải lại trang, Customer chờ khôi phục đăng nhập rồi gọi `GET /seat-holds/active` và đối chiếu ghế với sơ đồ. Guest mất token khi tải lại trang nên cần chọn lại ghế.
- Khi Guest đăng nhập, `useHoldTransfer` gọi `PUT /seat-holds/:id/owner` với cả JWT và token Guest. Nếu tài khoản đã có lượt giữ khác, khách chọn lượt muốn dùng và phải xác nhận trước khi nhả lượt của tài khoản.
- Khi khách xác nhận đổi ghế, Checkout gọi `DELETE /seat-holds/:id`. Nếu mất phản hồi, Checkout kiểm tra lại lượt giữ hiện tại.

## Tạo đơn và thanh toán

### Chọn bắp nước

[CheckoutShowtimePage](../../pages/CheckoutShowtimePage.jsx) tải từng trang combo đang bán qua `GET /combos` rồi truyền dữ liệu cho [CheckoutPage](../../pages/CheckoutPage.jsx). [ComboSelection](ComboSelection.jsx) đọc số lượng từ `state.combos` nên khách vẫn thấy lựa chọn khi quay lại trang trước. Khách có thể chọn tối đa 20 phần mỗi loại, giảm về 0 để bỏ món hoặc chọn **Tiếp tục không chọn bắp nước**.

Nếu giá thay đổi, [CheckoutSummary](CheckoutSummary.jsx) hiển thị giá cũ và giá mới để khách xem trước khi chọn **Tiếp tục với giá mới**. Món ngừng bán được loại khỏi tạm tính. Khách cần bỏ món đó khỏi đơn để tiếp tục.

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

## Xác nhận hủy vé

[BookingTicketDetail](BookingTicketDetail.jsx) hiển thị **Hủy vé** khi `booking.canCancel` cho phép và đơn không có phiên thanh toán đang hoạt động. [CancelBookingDialog](CancelBookingDialog.jsx) đặt tiêu điểm ban đầu ở **Giữ lại vé**. Tiêu đề và hai nút nằm ngoài vùng cuộn chứa thông tin vé, lý do và thông báo lỗi. Dùng Tab hoặc Shift+Tab để đến vùng này rồi dùng Home hoặc End để cuộn.

Khi khách xác nhận, giao diện khóa các nút trong lúc chờ `POST /bookings/:id/cancel`. Nếu Core trả lỗi, hộp thoại giữ nội dung đã nhập, cuộn đến thông báo và đưa tiêu điểm vào đó. Khi đóng rồi mở lại, lý do và lỗi cũ được xóa.

## Kiểm thử đặt vé, tra cứu và hủy vé

Từ thư mục gốc, chạy các nhóm kiểm thử với HTTP hoặc API mô phỏng.

```powershell
npm run test -w @cinema/web -- CheckoutShowtimePage.test.jsx ComboSelection.test.jsx CheckoutSummary.test.jsx
npm run test -w @cinema/web -- checkoutBookingApi.test.js CheckoutFlow.test.jsx LookupPage.test.jsx MyBookingsPage.test.jsx
```

Để kiểm tra tích hợp, chuẩn bị một suất đang mở bán và một tài khoản Customer đã xác thực email. Dùng hai phiên trình duyệt riêng cho Guest và Customer. Chọn ghế, tiếp tục đặt vé và mô phỏng thanh toán thất bại. Tại Tra cứu, Guest nhập lại email hoặc số điện thoại, hệ thống tự tra cứu cho Customer đã đăng nhập. Có thể thử thêm **Phiên hết hạn** trên trang Payment. Khi phiên hết hạn mà đơn vẫn còn hạn, khách vẫn có thể xin phiên mới. Chọn **Tiếp tục thanh toán**, mô phỏng thành công rồi kiểm tra cùng mã đặt chỗ và mã QR sau khi Core xác nhận.
