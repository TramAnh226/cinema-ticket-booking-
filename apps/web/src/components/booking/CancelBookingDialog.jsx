import { useEffect, useId, useRef, useState } from 'react';
import { formatDateTimeVN } from '@cinema/shared';
import { Ban } from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cancelBooking } from '@/lib/bookingApi';
import { formatBookingError } from './bookingStatus';

export function CancelBookingDialog({ booking, contact, omitAuth = false, onCancelled }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const reasonId = useId();
  const errorRef = useRef(null);

  useEffect(() => {
    if (!errorMessage) return;
    errorRef.current?.focus({ preventScroll: true });
    errorRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
  }, [errorMessage]);

  if (!booking?.canCancel) {
    return null;
  }

  const seatLabels = Array.isArray(booking.seats)
    ? booking.seats.map((seat) => `${seat.rowLabel}${seat.colNumber}`).join(', ')
    : '';

  const handleOpenChange = (nextOpen) => {
    if (isSubmitting) return;
    setOpen(nextOpen);
    if (!nextOpen) {
      setErrorMessage('');
      setReason('');
    }
  };

  const handleConfirmCancel = async () => {
    setErrorMessage('');
    setIsSubmitting(true);
    try {
      const updated = await cancelBooking({
        bookingId: booking.bookingId,
        contact,
        reason,
        omitAuth,
      });
      toast.success('Đã hủy vé thành công và giải phóng ghế');
      setOpen(false);
      setReason('');
      onCancelled?.(updated);
    } catch (err) {
      setErrorMessage(formatBookingError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="destructive">
          <Ban className="size-4" aria-hidden="true" />
          <span>Hủy vé</span>
        </Button>
      </AlertDialogTrigger>

      <AlertDialogContent className="max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)_auto]">
        <AlertDialogHeader>
          <AlertDialogTitle>Xác nhận hủy đơn đặt vé {booking.bookingCode}?</AlertDialogTitle>
          <AlertDialogDescription>
            Hành động này không thể hoàn tác. Ghế đã đặt sẽ được giải phóng ngay để khách khác có thể đặt.
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div
          role="region"
          aria-label="Thông tin vé và lý do hủy"
          tabIndex={0}
          className="-m-1 min-w-0 space-y-3 overflow-y-auto overscroll-contain p-1 text-sm wrap-anywhere"
        >
          <div className="rounded-lg border border-border bg-muted/40 p-3 space-y-1">
            <p className="font-semibold text-foreground">{booking.showtime?.movieTitle}</p>
            {booking.showtime?.startsAt && (
              <p className="text-muted-foreground">
                Suất chiếu: {formatDateTimeVN(booking.showtime.startsAt)} · {booking.showtime.cinemaName}
              </p>
            )}
            {seatLabels && <p className="text-muted-foreground">Ghế: {seatLabels}</p>}
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor={reasonId}>Lý do hủy vé (không bắt buộc)</Label>
            <Input
              id={reasonId}
              type="text"
              maxLength={255}
              placeholder="Ví dụ: Thay đổi lịch cá nhân..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              disabled={isSubmitting}
            />
          </div>

          {errorMessage && (
            <div
              ref={errorRef}
              role="alert"
              tabIndex={-1}
              className="scroll-my-1 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {errorMessage}
            </div>
          )}
        </div>

        <AlertDialogFooter>
          <AlertDialogCancel disabled={isSubmitting}>Giữ lại vé</AlertDialogCancel>
          <Button
            type="button"
            variant="destructive"
            onClick={handleConfirmCancel}
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Đang hủy vé...' : 'Xác nhận hủy vé'}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
