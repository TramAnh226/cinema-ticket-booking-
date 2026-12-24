# Khôi phục idempotency Payment và Notification

## Triển khai

Dừng nhận request và dừng các instance Payment/Notification cũ trước khi chạy migration
rồi khởi động phiên bản mới. Không chạy lẫn hai phiên bản: bản cũ chưa biết lease/fencing.
Chạy `npm run migrate --workspace=@cinema/payment` và
`npm run migrate --workspace=@cinema/notification` với database tương ứng.

Payment đặt claim, tạo session và lưu response trong một transaction PostgreSQL.
Khóa advisory theo key trả `409 REQUEST_IN_PROGRESS` nếu có transaction cùng key đang chạy.
Crash trước commit rollback cả ba bước; sau commit request cùng key replay kết quả.
Lease 60 giây cho phép tiếp quản bản ghi `processing` từ phiên bản cũ, giữ payload hash
và khôi phục session đã tạo kể từ lúc claim. Key `processing` không bị xóa bởi TTL.
Kết quả hoàn tất được giữ 24 giờ kể từ khi lưu/recover.

## Notification

`pending` là đã giữ chỗ nhưng chưa gọi SMTP. Lease 60 giây hết hạn cho phép đúng một
request cùng key/payload tiếp quản. `lock_token` mới chặn tiến trình cũ bắt đầu gửi
hoặc ghi đè kết quả. Trước SMTP phải chuyển nguyên tử sang `sending` với lease 120 giây.

- `sent`: replay `202`, không gửi lại, giữ key 24 giờ kể từ khi hoàn tất.
- `failed`: chỉ dùng khi chắc chắn SMTP từ chối/chưa nhận thư; có thể retry cùng key.
- `sending` còn hạn: `409 REQUEST_IN_PROGRESS`.
- `sending` hết hạn hoặc timeout không rõ kết quả: chuyển `uncertain`.
- `uncertain`: `409 EMAIL_DELIVERY_UNCERTAIN` khi retry; giữ key kể cả quá 24 giờ.
- Request gặp lỗi mơ hồ lần đầu trả `502 EMAIL_DELIVERY_UNCERTAIN`; caller giữ nguyên
  key khi retry. Không đổi key để vượt qua trạng thái này.

Migration chuyển các bản ghi `pending` và `failed` cũ sang `uncertain`: bản cũ có thể đã
gửi thư nhưng lỗi lúc lưu kết quả. SMTP không có transaction chung với PostgreSQL;
không thể bảo đảm vừa tự động retry mọi crash vừa không bao giờ gửi trùng.

## Đối chiếu email chưa xác định

1. Dừng instance đang xử lý thư liên quan, bảo đảm không còn lệnh SMTP đang chạy.
2. Tra `email_logs.id`, `request_id`, recipient và thời điểm với log SMTP/Mailpit.
   Bản mới gửi Message-ID `<cinema-{email_logs.id}@notifications.local>` để tra cứu;
   đây không phải cơ chế SMTP tự khử trùng. Thư từ bản cũ có thể không có ID này.
3. Chỉ khi có bằng chứng SMTP đã nhận, đổi `uncertain` sang `sent` và đặt `sent_at`.
   Chỉ khi xác nhận SMTP chưa nhận, đổi sang `failed` rồi retry cùng key/payload.
   Nếu không xác minh được thì giữ `uncertain`, không xóa key hoặc gửi lại tự động.

Ví dụ cập nhật có điều kiện sau khi đã đối chiếu (thay `:id` bằng tham số UUID):

```sql
UPDATE email_logs
SET status = 'sent', sent_at = CURRENT_TIMESTAMP, error_message = NULL,
    lock_expires_at = NULL, updated_at = CURRENT_TIMESTAMP,
    idempotency_expires_at = CURRENT_TIMESTAMP + INTERVAL '24 hours'
WHERE id = :id AND status = 'uncertain';
```

Nếu xác nhận chưa gửi, dùng `status = 'failed', sent_at = NULL` với cùng điều kiện.
Ghi bằng chứng đối chiếu vào biên bản vận hành. Migration rollback từ chối khi còn
`sending`/`uncertain`; phải đối chiếu trước, không ép đổi sang `pending`.

## Kiểm thử PostgreSQL

Đặt `PAYMENT_TEST_DATABASE_URL` và `NOTIFICATION_TEST_DATABASE_URL` trỏ tới database
riêng có tên kết thúc `_test`, rồi chạy:

```bash
npm test --workspace=@cinema/payment --workspace=@cinema/notification
```

Mỗi suite tạo schema riêng, chạy migration thật và xóa schema sau test. CI chạy bước
SOA PostgreSQL Recovery Tests với hai biến này; chạy unit test không có URL sẽ skip
các test database.
