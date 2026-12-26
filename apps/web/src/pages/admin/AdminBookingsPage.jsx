import {
  BOOKING_STATUSES,
  ROLES,
  formatDateTimeVN,
  formatVND,
} from '@cinema/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import {
  BOOKING_STATUS_FILTER_OPTIONS,
  BOOKING_STATUS_META,
  SEAT_TYPE_LABELS,
} from '@/components/booking/bookingStatus';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/DataTable';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/contexts/AuthContext';
import {
  cancelAdminBooking,
  fetchAdminBookingDetail,
  fetchAdminBookings,
  fetchAllAdminCinemas,
  getAdminBookingErrorMessage,
  getPaymentSessionStatusLabel,
} from '@/lib/adminBookingsApi';

const PAGE_SIZE = 10;

const SELECT_CLASS =
  'h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50';

const TEXTAREA_CLASS =
  'min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive';

const adminCancelReasonSchema = z
  .string()
  .trim()
  .min(3, 'Vui lòng nhập lý do hủy tối thiểu 3 ký tự')
  .max(255, 'Lý do hủy tối đa 255 ký tự');

function canAdminCancelBooking(booking) {
  if (!booking) return false;
  if (typeof booking.canAdminCancel === 'boolean') {
    return booking.canAdminCancel;
  }
  const allowedStatus =
    booking.status === BOOKING_STATUSES.PENDING_PAYMENT ||
    booking.status === BOOKING_STATUSES.CONFIRMED;
  if (!allowedStatus) return false;
  if (booking.status === BOOKING_STATUSES.PENDING_PAYMENT && booking.paymentSessionStatus === 'pending') {
    return false;
  }
  const startsAtMs = Date.parse(booking.showtime?.startsAt);
  if (Number.isFinite(startsAtMs) && startsAtMs <= Date.now()) {
    return false;
  }
  return true;
}

function StatusBadge({ status }) {
  const meta = BOOKING_STATUS_META[status] || {
    label: status || 'Không rõ',
    badgeClass: 'border-border bg-muted text-muted-foreground',
  };
  return (
    <Badge variant="outline" className={meta.badgeClass}>
      {meta.label}
    </Badge>
  );
}

export default function AdminBookingsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isAdmin = user?.role === ROLES.ADMIN;

  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [cinemaFilter, setCinemaFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);

  const [detailId, setDetailId] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelFieldError, setCancelFieldError] = useState('');
  const [cancelServerError, setCancelServerError] = useState('');

  const searchInputId = useId();
  const statusSelectId = useId();
  const cinemaSelectId = useId();
  const fromDateId = useId();
  const toDateId = useId();
  const cancelReasonId = useId();

  const cinemaScopeKey = [...(Array.isArray(user?.cinemaIds) ? user.cinemaIds : [])]
    .sort()
    .join(',');

  const isInvalidDateRange = Boolean(fromDate && toDate && fromDate > toDate);

  const { data: allCinemas = [] } = useQuery({
    queryKey: ['admin-cinemas-for-bookings', user?.id ?? null, user?.role ?? null, cinemaScopeKey],
    queryFn: fetchAllAdminCinemas,
  });

  const assignedCinemaIds = Array.isArray(user?.cinemaIds) ? user.cinemaIds : [];
  const managerHasNoAssignedCinemas =
    user?.role === ROLES.MANAGER && assignedCinemaIds.length === 0;
  const cinemas =
    user?.role === ROLES.MANAGER
      ? allCinemas.filter((cinema) => assignedCinemaIds.includes(cinema.id))
      : allCinemas;

  const listQueryKey = [
    'admin-bookings',
    user?.id ?? null,
    user?.role ?? null,
    cinemaScopeKey,
    page,
    PAGE_SIZE,
    statusFilter,
    cinemaFilter,
    fromDate,
    toDate,
    appliedQuery,
  ];

  const {
    data: bookingsResp,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: listQueryKey,
    enabled: !isInvalidDateRange,
    queryFn: () =>
      fetchAdminBookings({
        page,
        pageSize: PAGE_SIZE,
        status: statusFilter,
        cinemaId: cinemaFilter,
        q: appliedQuery,
        from: fromDate,
        to: toDate,
      }),
  });

  const bookings = bookingsResp?.data ?? [];
  const rawPagination = bookingsResp?.pagination;
  const pagination = rawPagination
    ? {
        page: rawPagination.page ?? page,
        pageSize: rawPagination.pageSize ?? PAGE_SIZE,
        total: rawPagination.total ?? 0,
        totalPages: Math.max(1, rawPagination.totalPages ?? 1),
      }
    : undefined;

  const {
    data: detailResp,
    isLoading: isDetailLoading,
    isError: isDetailError,
    error: detailError,
    refetch: refetchDetail,
  } = useQuery({
    queryKey: [
      'admin-booking-detail',
      user?.id ?? null,
      user?.role ?? null,
      cinemaScopeKey,
      detailId,
    ],
    enabled: Boolean(detailId),
    queryFn: () => fetchAdminBookingDetail(detailId),
  });
  const detailBooking = detailResp?.data ?? null;

  const cancelMutation = useMutation({
    mutationFn: ({ bookingId, reason }) => cancelAdminBooking({ bookingId, reason }),
    onSuccess: () => {
      setCancelTarget(null);
      setCancelReason('');
      setCancelFieldError('');
      setCancelServerError('');
      queryClient.invalidateQueries({ queryKey: ['admin-bookings'] });
      queryClient.invalidateQueries({ queryKey: ['admin-booking-detail'] });
      toast.success('Đã hủy đơn đặt chỗ và giải phóng ghế');
    },
    onError: (err) => {
      const msg = getAdminBookingErrorMessage(err, 'Không thể hủy đơn đặt chỗ');
      setCancelServerError(msg);
    },
  });

  function handleSearchSubmit(event) {
    event.preventDefault();
    setAppliedQuery(searchInput.trim());
    setPage(1);
  }

  function handleResetFilters() {
    setSearchInput('');
    setAppliedQuery('');
    setStatusFilter('all');
    setCinemaFilter('');
    setFromDate('');
    setToDate('');
    setPage(1);
  }

  function openCancelDialog(booking) {
    setCancelTarget(booking);
    setCancelReason('');
    setCancelFieldError('');
    setCancelServerError('');
  }

  function handleCancelSubmit(event) {
    event.preventDefault();
    setCancelFieldError('');
    setCancelServerError('');

    const parsed = adminCancelReasonSchema.safeParse(cancelReason);
    if (!parsed.success) {
      setCancelFieldError(parsed.error.issues[0]?.message || 'Lý do hủy không hợp lệ');
      return;
    }

    cancelMutation.mutate({
      bookingId: cancelTarget.bookingId,
      reason: parsed.data,
    });
  }

  const hasActiveFilters = Boolean(
    appliedQuery || (statusFilter && statusFilter !== 'all') || cinemaFilter || fromDate || toDate,
  );

  const columns = [
    {
      key: 'bookingCode',
      header: 'Mã đơn',
      cell: (row) => (
        <div className="space-y-0.5">
          <div className="font-mono font-semibold text-foreground">{row.bookingCode}</div>
          <div className="text-xs text-muted-foreground">{formatDateTimeVN(row.createdAt)}</div>
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Khách hàng',
      cell: (row) => (
        <div className="space-y-0.5">
          <div className="font-medium text-foreground">{row.customer?.fullName || 'Khách'}</div>
          <div className="text-xs text-muted-foreground">{row.customer?.email || '—'}</div>
          <div className="text-xs text-muted-foreground">{row.customer?.phone || '—'}</div>
        </div>
      ),
    },
    {
      key: 'showtime',
      header: 'Suất chiếu',
      cell: (row) => (
        <div className="space-y-0.5">
          <div className="font-medium text-foreground">{row.showtime?.movieTitle || '—'}</div>
          <div className="text-xs text-muted-foreground">
            {row.showtime?.cinemaName} · {row.showtime?.screenName}
          </div>
          <div className="text-xs text-muted-foreground">
            {row.showtime?.startsAt ? formatDateTimeVN(row.showtime.startsAt) : '—'}
          </div>
        </div>
      ),
    },
    {
      key: 'seats',
      header: 'Ghế',
      cell: (row) => (
        <div className="text-sm text-foreground">
          {Array.isArray(row.seatLabels) && row.seatLabels.length > 0
            ? row.seatLabels.join(', ')
            : `${row.seatCount ?? 0} ghế`}
        </div>
      ),
    },
    {
      key: 'totalAmount',
      header: 'Tổng tiền',
      align: 'right',
      cell: (row) => (
        <span className="font-medium tabular-nums text-foreground">
          {formatVND(row.totalAmount)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      cell: (row) => (
        <div className="space-y-1">
          <StatusBadge status={row.status} />
          {row.status === BOOKING_STATUSES.PENDING_PAYMENT && row.paymentSessionStatus && (
            <div className="text-xs text-muted-foreground">
              {getPaymentSessionStatusLabel(row.paymentSessionStatus)}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'right',
      cell: (row) => (
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setDetailId(row.bookingId)}
          >
            Chi tiết
          </Button>
          {isAdmin && canAdminCancelBooking(row) && (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => openCancelDialog(row)}
            >
              Hủy đơn
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Quản lý đặt chỗ</h1>
          <p className="text-sm text-muted-foreground">
            {isAdmin
              ? 'Tra cứu đơn đặt vé toàn hệ thống, xem chi tiết và hỗ trợ hủy đơn sự cố.'
              : 'Xem danh sách và chi tiết đặt chỗ thuộc các cụm rạp bạn quản lý.'}
          </p>
        </div>
        {rawPagination && (
          <Badge variant="secondary" className="tabular-nums">
            Tổng: {rawPagination.total ?? 0} đơn
          </Badge>
        )}
      </div>

      <form
        onSubmit={handleSearchSubmit}
        className="grid gap-3 rounded-xl border border-border bg-muted/20 p-4 md:grid-cols-2 xl:grid-cols-6"
      >
        <div className="space-y-1.5 xl:col-span-2">
          <Label htmlFor={searchInputId}>Tìm kiếm</Label>
          <div className="flex gap-2">
            <Input
              id={searchInputId}
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Mã đơn, email hoặc SĐT"
            />
            <Button type="submit" variant="secondary">
              Tìm kiếm
            </Button>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={statusSelectId}>Trạng thái</Label>
          <select
            id={statusSelectId}
            className={SELECT_CLASS}
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
          >
            {BOOKING_STATUS_FILTER_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={cinemaSelectId}>Cụm rạp</Label>
          <select
            id={cinemaSelectId}
            className={SELECT_CLASS}
            value={cinemaFilter}
            onChange={(e) => {
              setCinemaFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Tất cả cụm rạp</option>
            {cinemas.map((cinema) => (
              <option key={cinema.id} value={cinema.id}>
                {cinema.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={fromDateId}>Từ ngày</Label>
          <Input
            id={fromDateId}
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(1);
            }}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={toDateId}>Đến ngày</Label>
          <div className="flex gap-2">
            <Input
              id={toDateId}
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPage(1);
              }}
            />
            {hasActiveFilters && (
              <Button type="button" variant="outline" onClick={handleResetFilters}>
                Đặt lại
              </Button>
            )}
          </div>
        </div>
      </form>

      {isInvalidDateRange && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          Ngày bắt đầu không được lớn hơn ngày kết thúc.
        </div>
      )}

      {managerHasNoAssignedCinemas && (
        <div className="rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
          Tài khoản Manager hiện chưa được gán cụm rạp nào.
        </div>
      )}

      <DataTable
        ariaLabel="Danh sách đặt chỗ quản trị"
        columns={columns}
        data={bookings}
        rowKey="bookingId"
        isLoading={isLoading}
        error={
          isError
            ? getAdminBookingErrorMessage(error, 'Không thể tải danh sách đặt chỗ')
            : null
        }
        onRetry={() => refetch()}
        emptyMessage="Không có đơn đặt chỗ nào phù hợp."
        pagination={pagination}
        onPageChange={(nextPage) => setPage(nextPage)}
      />

      <Dialog
        open={Boolean(detailId)}
        onOpenChange={(open) => {
          if (!open) setDetailId(null);
        }}
      >
        <DialogContent className="max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {detailBooking
                ? `Chi tiết đơn đặt chỗ ${detailBooking.bookingCode}`
                : 'Chi tiết đơn đặt chỗ'}
            </DialogTitle>
            <DialogDescription>
              Thông tin vé, suất chiếu, khách hàng và trạng thái thanh toán.
            </DialogDescription>
          </DialogHeader>

          <div
            role="region"
            aria-label="Thông tin chi tiết đơn đặt chỗ"
            tabIndex={0}
            className="-m-1 min-w-0 overflow-y-auto overscroll-contain p-1"
          >
            {isDetailLoading ? (
              <div role="status" className="py-8 text-center text-sm text-muted-foreground">
                Đang tải chi tiết đơn đặt chỗ...
              </div>
            ) : isDetailError ? (
              <div role="alert" className="space-y-3 rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
                <p>{getAdminBookingErrorMessage(detailError, 'Không thể tải chi tiết đơn đặt chỗ')}</p>
                <Button type="button" variant="outline" size="sm" onClick={() => refetchDetail()}>
                  Thử lại
                </Button>
              </div>
            ) : detailBooking ? (
              <div className="space-y-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 p-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-base font-bold">
                      {detailBooking.bookingCode}
                    </span>
                    <StatusBadge status={detailBooking.status} />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Thanh toán: {getPaymentSessionStatusLabel(detailBooking.paymentSessionStatus)}
                  </p>
                </div>
                <div className="text-right text-xs text-muted-foreground">
                  <p>Tạo lúc: {formatDateTimeVN(detailBooking.createdAt)}</p>
                  {detailBooking.checkedInAt && (
                    <p>Soát vé: {formatDateTimeVN(detailBooking.checkedInAt)}</p>
                  )}
                  {detailBooking.cancelledAt && (
                    <p>Hủy lúc: {formatDateTimeVN(detailBooking.cancelledAt)}</p>
                  )}
                </div>
              </div>

              {(detailBooking.cancelReason || detailBooking.adminCancelReason) && (
                <div className="rounded-lg border border-border bg-muted/20 p-3">
                  <p className="font-medium text-foreground">Lý do hủy đơn</p>
                  <p className="mt-1 text-muted-foreground">
                    {detailBooking.adminCancelReason || detailBooking.cancelReason}
                  </p>
                </div>
              )}

              {detailBooking.status === BOOKING_STATUSES.CANCELLED && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-foreground">
                  Lưu ý: Đơn đã hủy và giải phóng ghế; hệ thống chưa hỗ trợ hoàn tiền tự động qua cổng thanh toán.
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-border p-3 space-y-1">
                  <p className="font-semibold text-foreground">Thông tin khách hàng</p>
                  <p>{detailBooking.customer?.fullName || '—'}</p>
                  <p className="text-muted-foreground">{detailBooking.customer?.email || '—'}</p>
                  <p className="text-muted-foreground">{detailBooking.customer?.phone || '—'}</p>
                </div>

                <div className="rounded-lg border border-border p-3 space-y-1">
                  <p className="font-semibold text-foreground">Suất chiếu</p>
                  <p className="font-medium">{detailBooking.showtime?.movieTitle}</p>
                  <p className="text-muted-foreground">
                    {detailBooking.showtime?.cinemaName} · {detailBooking.showtime?.screenName} (
                    {detailBooking.showtime?.format})
                  </p>
                  <p className="text-muted-foreground">
                    {detailBooking.showtime?.startsAt
                      ? formatDateTimeVN(detailBooking.showtime.startsAt)
                      : '—'}
                  </p>
                </div>
              </div>

              <div className="space-y-2 rounded-lg border border-border p-3">
                <p className="font-semibold text-foreground">Chi tiết ghế & bắp nước</p>
                <div className="space-y-1">
                  {(detailBooking.seats ?? []).map((seat) => (
                    <div key={seat.id} className="flex items-center justify-between gap-2">
                      <span>
                        Ghế {seat.rowLabel}
                        {seat.colNumber} ({SEAT_TYPE_LABELS[seat.seatType] || seat.seatType})
                      </span>
                      <span className="tabular-nums">{formatVND(seat.seatPrice)}</span>
                    </div>
                  ))}
                  {(detailBooking.combos ?? []).map((combo) => (
                    <div key={combo.comboId} className="flex items-center justify-between gap-2">
                      <span>
                        {combo.name} × {combo.quantity}
                      </span>
                      <span className="tabular-nums">
                        {formatVND(combo.unitPrice * combo.quantity)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between border-t border-border pt-2 font-semibold">
                  <span>Tổng thanh toán</span>
                  <span className="text-base text-brand tabular-nums">
                    {formatVND(detailBooking.totalAmount)}
                  </span>
                </div>
              </div>
            </div>
          ) : null}
          </div>

          <DialogFooter>
            {isAdmin && detailBooking && canAdminCancelBooking(detailBooking) && (
              <Button
                type="button"
                variant="destructive"
                onClick={() => {
                  const target = detailBooking;
                  setDetailId(null);
                  openCancelDialog(target);
                }}
              >
                Hủy đơn đặt chỗ
              </Button>
            )}
            <Button type="button" variant="outline" onClick={() => setDetailId(null)}>
              Đóng
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(cancelTarget)}
        onOpenChange={(open) => {
          if (!open && !cancelMutation.isPending) {
            setCancelTarget(null);
          }
        }}
      >
        <DialogContent
          showCloseButton={!cancelMutation.isPending}
          className="max-h-[90dvh] overflow-y-auto"
        >
          <DialogHeader>
            <DialogTitle>
              Hủy đơn đặt chỗ {cancelTarget?.bookingCode}
            </DialogTitle>
            <DialogDescription>
              Thao tác này chỉ dành cho Quản trị viên để xử lý sự cố và giải phóng ghế ngay lập tức.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCancelSubmit} className="space-y-4">
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-foreground">
              Lưu ý: Hủy đơn không đồng nghĩa với hoàn tiền tự động. Nếu đơn đã thanh toán, vui lòng thực hiện đối soát hoàn tiền thủ công riêng.
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={cancelReasonId}>Lý do hủy đơn (bắt buộc)</Label>
              <textarea
                id={cancelReasonId}
                className={TEXTAREA_CLASS}
                value={cancelReason}
                onChange={(e) => {
                  setCancelReason(e.target.value);
                  if (cancelFieldError) setCancelFieldError('');
                }}
                placeholder="Nhập lý do xử lý (ví dụ: Khách báo chuyển nhầm suất chiếu, sự cố rạp...)"
                aria-invalid={Boolean(cancelFieldError)}
                aria-describedby={cancelFieldError ? `${cancelReasonId}-error` : undefined}
                disabled={cancelMutation.isPending}
              />
              {cancelFieldError && (
                <p id={`${cancelReasonId}-error`} role="alert" className="text-xs text-destructive">
                  {cancelFieldError}
                </p>
              )}
            </div>

            {cancelServerError && (
              <div
                role="alert"
                className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
              >
                {cancelServerError}
              </div>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={cancelMutation.isPending}
                onClick={() => setCancelTarget(null)}
              >
                Giữ lại đơn
              </Button>
              <Button type="submit" variant="destructive" disabled={cancelMutation.isPending}>
                {cancelMutation.isPending ? 'Đang hủy...' : 'Xác nhận hủy đơn'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
