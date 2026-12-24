import { useState } from 'react';
import {
  BOOKING_STATUSES,
  formatDateTimeVN,
  formatDateVN,
  formatTimeVN,
  formatVND,
} from '@cinema/shared';
import {
  Armchair,
  CalendarDays,
  Clock,
  CreditCard,
  ExternalLink,
  Info,
  MapPin,
  Popcorn,
  RefreshCw,
  ShieldCheck,
  Ticket,
  User,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { createBookingPaymentSession } from '@/lib/bookingApi';
import { BookingStatusBadge } from './BookingStatusBadge';
import { CancelBookingDialog } from './CancelBookingDialog';
import { TicketQrCode } from './TicketQrCode';
import {
  BOOKING_STATUS_META,
  formatBookingError,
  isMaskedCustomerInfo,
  SEAT_TYPE_LABELS,
  validatePaymentUrl,
} from './bookingStatus';

function defaultRedirectToPayment(url) {
  const checked = validatePaymentUrl(url);
  if (!checked.valid) {
    throw new Error('Đường dẫn thanh toán không hợp lệ hoặc không an toàn. Vui lòng thử lại.');
  }
  window.location.assign(checked.url);
}

export function BookingTicketDetail({
  booking,
  contact,
  omitAuth = false,
  onBookingUpdated,
  onRefresh,
  isRefreshing = false,
  onRedirectToPayment = defaultRedirectToPayment,
  compact = false,
}) {
  const [isCreatingPayment, setIsCreatingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState('');

  if (!booking) return null;

  const isPending = booking.status === BOOKING_STATUSES.PENDING_PAYMENT;
  const isConfirmed = booking.status === BOOKING_STATUSES.CONFIRMED;
  const isCheckedIn = booking.status === BOOKING_STATUSES.CHECKED_IN;
  const isCancelled = booking.status === BOOKING_STATUSES.CANCELLED;
  const isExpired = booking.status === BOOKING_STATUSES.EXPIRED;
  const hasActivePaymentSession = isPending && Boolean(booking.paymentUrl);
  const canCancelBooking = Boolean(booking.canCancel) && !hasActivePaymentSession;
  const cancelPolicyNotice =
    booking.cancelPolicyReason ||
    (hasActivePaymentSession
      ? 'Đơn đang có phiên thanh toán đang chờ xử lý, vui lòng hoàn tất thanh toán hoặc chờ phiên hết hạn.'
      : null);
  const maskedPii = isMaskedCustomerInfo(booking.customer);
  const pendingMeta = BOOKING_STATUS_META[BOOKING_STATUSES.PENDING_PAYMENT];

  const handleContinuePayment = async () => {
    setPaymentError('');
    setIsCreatingPayment(true);
    try {
      const session = await createBookingPaymentSession({
        bookingId: booking.bookingId,
        contact,
        omitAuth,
      });
      const checked = validatePaymentUrl(session?.paymentUrl);
      if (!checked.valid) {
        setPaymentError(
          checked.reason === 'EMPTY_URL'
            ? 'Chưa nhận được đường dẫn thanh toán. Vui lòng thử lại.'
            : 'Đường dẫn thanh toán không hợp lệ hoặc không an toàn. Vui lòng thử lại.',
        );
        return;
      }
      onRedirectToPayment(checked.url);
    } catch (err) {
      setPaymentError(formatBookingError(err));
      if (err?.status === 409) {
        onRefresh?.();
      }
    } finally {
      setIsCreatingPayment(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card size={compact ? 'sm' : 'default'}>
        <CardHeader className="gap-3 border-b border-border pb-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Mã đặt chỗ
              </p>
              <CardTitle className="flex flex-wrap items-center gap-2.5 text-xl font-extrabold tracking-wider">
                <Ticket className="size-5 text-brand" aria-hidden="true" />
                <span className="font-mono">{booking.bookingCode}</span>
              </CardTitle>
              {booking.createdAt && (
                <p className="text-xs text-muted-foreground">
                  Đặt lúc: {formatDateTimeVN(booking.createdAt)}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <BookingStatusBadge status={booking.status} />
              {onRefresh && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onRefresh}
                  disabled={isRefreshing}
                >
                  <RefreshCw
                    className={`size-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>{isRefreshing ? 'Đang tải...' : 'Làm mới trạng thái'}</span>
                </Button>
              )}
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          {isPending && (
            <div
              role="status"
              className="space-y-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm"
            >
              <div className="flex items-start gap-2.5">
                <Clock className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="font-semibold text-amber-900 dark:text-amber-200">
                    {pendingMeta.noticeTitle}
                  </p>
                  <p className="text-amber-900/80 dark:text-amber-200/80">
                    {pendingMeta.noticeDescription}
                  </p>
                  {booking.expiresAt && (
                    <p className="font-medium text-amber-900 dark:text-amber-200">
                      Hạn hoàn tất thanh toán: {formatDateTimeVN(booking.expiresAt)}
                    </p>
                  )}
                </div>
              </div>

              {paymentError && (
                <div
                  role="alert"
                  className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                >
                  {paymentError}
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  onClick={handleContinuePayment}
                  disabled={isCreatingPayment}
                >
                  <CreditCard className="size-4" aria-hidden="true" />
                  <span>{isCreatingPayment ? 'Đang tạo phiên thanh toán...' : 'Tiếp tục thanh toán'}</span>
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
          )}

          {isConfirmed && (
            <TicketQrCode
              payload={booking.qrPayload || booking.bookingCode}
              bookingCode={booking.bookingCode}
            />
          )}

          {isCheckedIn && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl border border-sky-500/35 bg-sky-500/10 p-4 text-sm text-sky-900 dark:text-sky-200"
            >
              <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-semibold">Vé đã được soát tại rạp</p>
                {booking.checkedInAt && (
                  <p className="text-xs opacity-90">
                    Thời gian soát vé: {formatDateTimeVN(booking.checkedInAt)}
                  </p>
                )}
              </div>
            </div>
          )}

          {isCancelled && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl border border-destructive/35 bg-destructive/10 p-4 text-sm text-destructive"
            >
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-semibold">Đơn đặt vé này đã bị hủy</p>
                {booking.cancelledAt && (
                  <p className="text-xs opacity-90">
                    Thời gian hủy: {formatDateTimeVN(booking.cancelledAt)}
                  </p>
                )}
              </div>
            </div>
          )}

          {isExpired && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl border border-border bg-muted/60 p-4 text-sm text-muted-foreground"
            >
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-semibold text-foreground">Đơn đặt vé đã hết hạn thanh toán</p>
                <p className="text-xs">
                  Ghế đã được giải phóng tự động. Bạn có thể chọn lại suất chiếu để đặt vé mới.
                </p>
              </div>
            </div>
          )}

          {/* Thông tin suất chiếu */}
          {booking.showtime && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h2 className="text-lg font-bold tracking-tight text-foreground">
                  {booking.showtime.movieTitle}
                </h2>
                <Badge variant="secondary">{booking.showtime.format}</Badge>
              </div>

              <div className="grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
                <p className="flex items-start gap-2">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-foreground/70" aria-hidden="true" />
                  <span>
                    <strong className="font-medium text-foreground">
                      {booking.showtime.cinemaName}
                    </strong>{' '}
                    · {booking.showtime.screenName}
                    {booking.showtime.cinemaAddress && (
                      <span className="block text-xs">{booking.showtime.cinemaAddress}</span>
                    )}
                  </span>
                </p>

                <p className="flex items-start gap-2">
                  <CalendarDays
                    className="mt-0.5 size-4 shrink-0 text-foreground/70"
                    aria-hidden="true"
                  />
                  <time dateTime={booking.showtime.startsAt}>
                    <strong className="font-medium text-foreground">
                      {formatTimeVN(booking.showtime.startsAt)}
                    </strong>{' '}
                    · {formatDateVN(booking.showtime.startsAt)}
                  </time>
                </p>
              </div>
            </div>
          )}

          <Separator />

          {/* Ghế & Bắp nước */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <Armchair className="size-4 text-brand" aria-hidden="true" />
                <span>Danh sách ghế ({booking.seats?.length || 0})</span>
              </h3>
              <ul className="space-y-1.5 text-sm">
                {(booking.seats || []).map((seat) => (
                  <li
                    key={seat.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/30 px-3 py-1.5 tabular-nums"
                  >
                    <span className="flex items-center gap-2">
                      <Badge className="rounded-md bg-brand/10 font-bold text-brand">
                        {seat.rowLabel}
                        {seat.colNumber}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {SEAT_TYPE_LABELS[seat.seatType] || seat.seatType}
                      </span>
                    </span>
                    <span className="font-medium">{formatVND(seat.seatPrice)}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <Popcorn className="size-4 text-brand" aria-hidden="true" />
                <span>Bắp nước & Combo</span>
              </h3>
              {booking.combos?.length > 0 ? (
                <ul className="space-y-1.5 text-sm">
                  {booking.combos.map((combo) => (
                    <li
                      key={combo.comboId}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/30 px-3 py-1.5 tabular-nums"
                    >
                      <span className="wrap-anywhere">
                        {combo.quantity} × {combo.name}
                      </span>
                      <span className="shrink-0 font-medium">
                        {formatVND(combo.quantity * combo.unitPrice)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
                  Không có combo bắp nước kèm theo.
                </p>
              )}
            </div>
          </div>

          <Separator />

          {/* Thông tin người đặt & Tổng tiền */}
          <div className="grid gap-4 sm:grid-cols-2">
            {booking.customer && (
              <div className="space-y-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <User className="size-4 text-muted-foreground" aria-hidden="true" />
                  <span>Thông tin khách hàng</span>
                </h3>
                <dl className="space-y-1 text-sm">
                  <div className="flex gap-2">
                    <dt className="text-muted-foreground">Họ tên:</dt>
                    <dd className="font-medium text-foreground">{booking.customer.fullName}</dd>
                  </div>
                  <div className="flex gap-2">
                    <dt className="text-muted-foreground">Email:</dt>
                    <dd className="font-medium text-foreground break-all">{booking.customer.email}</dd>
                  </div>
                  <div className="flex gap-2">
                    <dt className="text-muted-foreground">Số điện thoại:</dt>
                    <dd className="font-medium text-foreground">{booking.customer.phone}</dd>
                  </div>
                </dl>
                {maskedPii && (
                  <p className="text-xs text-muted-foreground">
                    Thông tin cá nhân được che một phần khi tra cứu bằng mã đặt chỗ để bảo vệ quyền riêng tư.
                  </p>
                )}
              </div>
            )}

            <div className="space-y-2 rounded-xl border border-border bg-muted/25 p-4 tabular-nums">
              <dl className="space-y-1.5 text-sm">
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Tiền ghế</dt>
                  <dd>{formatVND(booking.seatSubtotal)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Bắp nước</dt>
                  <dd>{formatVND(booking.comboSubtotal)}</dd>
                </div>
                <Separator className="my-2" />
                <div className="flex items-center justify-between gap-2 font-bold">
                  <dt className="text-base text-foreground">Tổng cộng</dt>
                  <dd className="text-xl text-brand">{formatVND(booking.totalAmount)}</dd>
                </div>
              </dl>
            </div>
          </div>

          {/* Chính sách & thao tác hủy vé */}
          {(canCancelBooking || ((isConfirmed || isPending) && cancelPolicyNotice)) && (
            <>
              <Separator />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-muted-foreground">
                  {canCancelBooking
                    ? 'Bạn có thể hủy vé trước giờ chiếu tối thiểu 2 giờ.'
                    : cancelPolicyNotice}
                </p>
                {canCancelBooking && (
                  <CancelBookingDialog
                    booking={booking}
                    contact={contact}
                    omitAuth={omitAuth}
                    onCancelled={onBookingUpdated}
                  />
                )}
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
