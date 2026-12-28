import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { BookingTicketDetail } from '@/components/booking/BookingTicketDetail';
import { formatBookingError } from '@/components/booking/bookingStatus';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useOptionalAuth } from '@/contexts/AuthContext';
import { getMyBookingById } from '@/lib/bookingApi';

export default function BookingDetailPage({ onRedirectToPayment }) {
  const { id } = useParams();
  const auth = useOptionalAuth();
  const userId = auth?.user?.id ?? null;
  const canQueryBooking = auth ? Boolean(userId) : true;
  const queryClient = useQueryClient();

  const detailQuery = useQuery({
    queryKey: ['my-booking', userId, id],
    queryFn: ({ signal }) => getMyBookingById(id, { signal }),
    enabled: canQueryBooking && Boolean(id),
    staleTime: 0,
    gcTime: 0,
  });

  const handleBookingUpdated = (updated) => {
    if (updated?.bookingId) {
      queryClient.setQueryData(['my-booking', userId, updated.bookingId], updated);
    }
    queryClient.invalidateQueries({ queryKey: ['my-bookings', userId] });
  };

  return (
    <section className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button asChild variant="ghost" size="sm" className="-ml-2">
          <Link to="/my-bookings">
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>Quay lại lịch sử đặt vé</span>
          </Link>
        </Button>
      </div>

      {detailQuery.isPending ? (
        <Card>
          <CardContent className="space-y-4" aria-label="Đang tải chi tiết đơn đặt vé">
            <Skeleton className="h-7 w-52" />
            <Skeleton className="h-52 w-full" />
            <Skeleton className="h-28 w-full" />
          </CardContent>
        </Card>
      ) : detailQuery.isError ? (
        <div
          role="alert"
          className="space-y-3 rounded-xl border border-destructive/40 bg-destructive/10 p-5 text-sm text-destructive"
        >
          <p className="font-semibold">Không thể tải thông tin đơn đặt vé</p>
          <p>{formatBookingError(detailQuery.error)}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => detailQuery.refetch()}>
              Thử lại
            </Button>
            <Button asChild variant="secondary" size="sm">
              <Link to="/my-bookings">Về danh sách vé của tôi</Link>
            </Button>
          </div>
        </div>
      ) : detailQuery.data ? (
        <BookingTicketDetail
          booking={detailQuery.data}
          onBookingUpdated={handleBookingUpdated}
          onRefresh={() => detailQuery.refetch()}
          isRefreshing={detailQuery.isFetching}
          onRedirectToPayment={onRedirectToPayment}
        />
      ) : null}
    </section>
  );
}
