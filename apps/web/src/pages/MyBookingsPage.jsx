import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BOOKING_STATUSES,
  formatDateVN,
  formatTimeVN,
  formatVND,
} from '@cinema/shared';
import {
  Armchair,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Film,
  MapPin,
  QrCode,
  RefreshCw,
  Ticket,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { BookingStatusBadge } from '@/components/booking/BookingStatusBadge';
import { BookingTicketDetail } from '@/components/booking/BookingTicketDetail';
import {
  BOOKING_STATUS_FILTER_OPTIONS,
  formatBookingError,
} from '@/components/booking/bookingStatus';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useOptionalAuth } from '@/contexts/AuthContext';
import { getMyBookingById, listMyBookings } from '@/lib/bookingApi';

const VALID_STATUS_FILTERS = new Set(['all', ...Object.values(BOOKING_STATUSES)]);

export default function MyBookingsPage({ onRedirectToPayment }) {
  const auth = useOptionalAuth();
  const userId = auth?.user?.id ?? null;
  const canQueryBookings = auth ? Boolean(userId) : true;
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedBooking, setSelectedBooking] = useState(null);
  const selectedBookingId =
    selectedBooking && selectedBooking.userId === userId ? selectedBooking.bookingId : null;

  const rawStatus = searchParams.get('status') || 'all';
  const status = VALID_STATUS_FILTERS.has(rawStatus) ? rawStatus : 'all';
  const rawPage = Number(searchParams.get('page') || 1);
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1;

  const listQuery = useQuery({
    queryKey: ['my-bookings', userId, { page, status }],
    queryFn: ({ signal }) => listMyBookings({ page, pageSize: 10, status, signal }),
    enabled: canQueryBookings,
    staleTime: 0,
    gcTime: 0,
  });

  const detailQuery = useQuery({
    queryKey: ['my-booking', userId, selectedBookingId],
    queryFn: ({ signal }) => getMyBookingById(selectedBookingId, { signal }),
    enabled: canQueryBookings && Boolean(selectedBookingId),
    staleTime: 0,
    gcTime: 0,
  });

  const updateParams = ({ nextStatus = status, nextPage = page }) => {
    const next = new URLSearchParams();
    if (nextStatus && nextStatus !== 'all') {
      next.set('status', nextStatus);
    }
    if (nextPage > 1) {
      next.set('page', String(nextPage));
    }
    setSearchParams(next);
  };

  const handleStatusChange = (nextStatus) => {
    updateParams({ nextStatus, nextPage: 1 });
  };

  const handleBookingUpdated = (updated) => {
    if (updated?.bookingId) {
      queryClient.setQueryData(['my-booking', userId, updated.bookingId], updated);
    }
    queryClient.invalidateQueries({ queryKey: ['my-bookings', userId] });
  };

  const items = listQuery.data?.data ?? [];
  const pagination = listQuery.data?.pagination ?? {
    page,
    pageSize: 10,
    total: 0,
    totalPages: 0,
  };

  return (
    <section className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="flex items-center gap-2.5 text-2xl font-extrabold tracking-tight text-foreground">
            <Ticket className="size-6 text-brand" aria-hidden="true" />
            <span>Vé của tôi</span>
          </h1>
          <p className="text-sm text-muted-foreground">
            Quản lý lịch sử đặt vé, mở nhanh mã QR soát vé tại rạp hoặc hủy vé theo chính sách.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => listQuery.refetch()}
          disabled={listQuery.isFetching}
        >
          <RefreshCw
            className={`size-4 ${listQuery.isFetching ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>Làm mới</span>
        </Button>
      </div>

      {/* Bộ lọc trạng thái */}
      <div
        role="group"
        aria-label="Lọc theo trạng thái đơn đặt vé"
        className="flex flex-wrap gap-2"
      >
        {BOOKING_STATUS_FILTER_OPTIONS.map((option) => {
          const isActive = status === option.value;
          return (
            <Button
              key={option.value}
              type="button"
              size="sm"
              variant={isActive ? 'default' : 'outline'}
              aria-pressed={isActive}
              onClick={() => handleStatusChange(option.value)}
            >
              {option.label}
            </Button>
          );
        })}
      </div>

      {/* Danh sách đơn */}
      {listQuery.isPending ? (
        <div className="space-y-3" aria-label="Đang tải lịch sử đặt vé">
          {[1, 2, 3].map((idx) => (
            <Card key={idx} size="sm">
              <CardContent className="space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <Skeleton className="h-5 w-48" />
                  <Skeleton className="h-6 w-28 rounded-full" />
                </div>
                <Skeleton className="h-4 w-72" />
                <div className="flex items-center justify-between gap-4">
                  <Skeleton className="h-4 w-36" />
                  <Skeleton className="h-9 w-40" />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : listQuery.isError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive"
        >
          <span>{formatBookingError(listQuery.error)}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => listQuery.refetch()}>
            Thử lại
          </Button>
        </div>
      ) : items.length === 0 ? (
        <Card>
          <CardContent className="items-center py-10 text-center">
            <Film className="size-10 text-muted-foreground/60" aria-hidden="true" />
            <p className="text-base font-semibold text-foreground">
              {status === 'all'
                ? 'Bạn chưa có đơn đặt vé nào'
                : 'Không có đơn đặt vé nào ở trạng thái này'}
            </p>
            <p className="max-w-md text-sm text-muted-foreground">
              {status === 'all'
                ? 'Hãy chọn một bộ phim yêu thích và đặt vé ngay để trải nghiệm.'
                : 'Thử chuyển sang bộ lọc "Tất cả trạng thái" để xem toàn bộ lịch sử đặt vé.'}
            </p>
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              {status !== 'all' && (
                <Button type="button" variant="outline" onClick={() => handleStatusChange('all')}>
                  Xem tất cả trạng thái
                </Button>
              )}
              <Button asChild>
                <Link to="/movies">Khám phá phim ngay</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <Card key={item.bookingId} size="sm">
              <CardContent className="gap-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="rounded bg-muted px-2 py-0.5 font-mono text-xs font-bold tracking-wider text-foreground">
                        {item.bookingCode}
                      </code>
                      <BookingStatusBadge status={item.status} />
                      {item.showtime?.format && (
                        <Badge variant="secondary">{item.showtime.format}</Badge>
                      )}
                    </div>
                    <h2 className="text-base font-bold text-foreground">
                      {item.showtime?.movieTitle}
                    </h2>
                  </div>

                  <div className="text-right tabular-nums">
                    <p className="text-xs text-muted-foreground">Tổng cộng</p>
                    <p className="text-lg font-bold text-brand">{formatVND(item.totalAmount)}</p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-muted-foreground">
                  {item.showtime && (
                    <>
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="size-4 shrink-0" aria-hidden="true" />
                        <span>
                          {item.showtime.cinemaName} · {item.showtime.screenName}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarDays className="size-4 shrink-0" aria-hidden="true" />
                        <time dateTime={item.showtime.startsAt}>
                          {formatTimeVN(item.showtime.startsAt)} ·{' '}
                          {formatDateVN(item.showtime.startsAt)}
                        </time>
                      </span>
                    </>
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    <Armchair className="size-4 shrink-0" aria-hidden="true" />
                    <span>
                      {item.seatLabels?.length > 0
                        ? item.seatLabels.join(', ')
                        : `${item.seatCount} ghế`}
                    </span>
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setSelectedBooking({ userId, bookingId: item.bookingId })}
                  >
                    <QrCode className="size-4" aria-hidden="true" />
                    <span>Xem vé &amp; QR</span>
                  </Button>
                  <Button asChild variant="outline" size="sm">
                    <Link to={`/my-bookings/${item.bookingId}`}>
                      <span>Chi tiết</span>
                      <ExternalLink className="size-3.5" aria-hidden="true" />
                    </Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Phân trang */}
      {pagination.totalPages > 1 && (
        <nav
          aria-label="Phân trang lịch sử đặt vé"
          className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4"
        >
          <p className="text-xs text-muted-foreground">
            Trang {pagination.page} / {pagination.totalPages} ({pagination.total} đơn)
          </p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pagination.page <= 1}
              onClick={() => updateParams({ nextPage: pagination.page - 1 })}
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
              <span>Trang trước</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => updateParams({ nextPage: pagination.page + 1 })}
            >
              <span>Trang sau</span>
              <ChevronRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </nav>
      )}

      {/* Dialog xem nhanh chi tiết vé & mã QR */}
      <Dialog
        open={Boolean(selectedBookingId)}
        onOpenChange={(open) => {
          if (!open) setSelectedBooking(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Chi tiết vé điện tử</DialogTitle>
            <DialogDescription>
              Thông tin suất chiếu, mã QR soát vé tại rạp và trạng thái thanh toán mới nhất.
            </DialogDescription>
          </DialogHeader>

          {detailQuery.isPending ? (
            <div className="space-y-3 py-4" aria-label="Đang tải chi tiết vé">
              <Skeleton className="h-8 w-48" />
              <Skeleton className="h-44 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : detailQuery.isError ? (
            <div
              role="alert"
              className="space-y-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive"
            >
              <p>{formatBookingError(detailQuery.error)}</p>
              <Button type="button" variant="outline" size="sm" onClick={() => detailQuery.refetch()}>
                Thử lại
              </Button>
            </div>
          ) : detailQuery.data ? (
            <div className="space-y-3">
              <BookingTicketDetail
                booking={detailQuery.data}
                onBookingUpdated={handleBookingUpdated}
                onRefresh={() => detailQuery.refetch()}
                isRefreshing={detailQuery.isFetching}
                onRedirectToPayment={onRedirectToPayment}
                compact
              />
              <div className="flex justify-end">
                <Button asChild variant="link" size="sm">
                  <Link to={`/my-bookings/${detailQuery.data.bookingId}`}>
                    Mở ở trang chi tiết riêng →
                  </Link>
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}
