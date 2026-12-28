import { formatDateTimeVN } from '@cinema/shared';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/contexts/AuthContext';
import { apiFetch } from '@/lib/apiClient';

export default function StaffCheckinPage() {
  const { user, isInitializing } = useAuth();
  const canCheckIn = useMemo(() => ['staff', 'manager', 'admin'].includes(user?.role), [user?.role]);
  const [showtimes, setShowtimes] = useState([]);
  const [selectedShowtime, setSelectedShowtime] = useState('');
  const [audience, setAudience] = useState(null);
  const [showtimeError, setShowtimeError] = useState('');
  const [bookingCode, setBookingCode] = useState('');
  const [checkinResult, setCheckinResult] = useState(null);
  const [checkinError, setCheckinError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!canCheckIn || isInitializing) return undefined;
    let active = true;
    apiFetch('/staff/showtimes')
      .then((response) => {
        if (active) setShowtimes(response.data ?? []);
      })
      .catch((error) => {
        if (active) setShowtimeError(error.message);
      });
    return () => { active = false; };
  }, [canCheckIn, isInitializing]);

  const loadAudience = useCallback(async (showtimeId = selectedShowtime) => {
    if (!showtimeId) {
      setAudience(null);
      return;
    }
    setBusy(true);
    setShowtimeError('');
    try {
      const response = await apiFetch(`/staff/showtimes/${encodeURIComponent(showtimeId)}/audience`);
      setAudience(response.data);
    } catch (error) {
      setShowtimeError(error.message);
    } finally {
      setBusy(false);
    }
  }, [selectedShowtime]);

  const submitCheckin = async (event) => {
    event.preventDefault();
    setBusy(true);
    setCheckinError('');
    setCheckinResult(null);
    try {
      const response = await apiFetch('/staff/bookings/check-in', {
        method: 'POST',
        body: JSON.stringify({ bookingCode: bookingCode.trim().toUpperCase() }),
      });
      setCheckinResult(response.data);
      setBookingCode('');
      if (selectedShowtime && response.data.showtime.id === selectedShowtime) {
        await loadAudience(selectedShowtime);
      }
    } catch (error) {
      const bookingCodeError = error.code === 'VALIDATION_ERROR'
        ? error.details?.fieldErrors?.bookingCode?.[0]
        : null;
      setCheckinError(bookingCodeError || error.message);
    } finally {
      setBusy(false);
    }
  };

  if (isInitializing) {
    return <p className="py-12 text-center text-sm text-muted-foreground">Đang kiểm tra phiên đăng nhập…</p>;
  }
  if (!user) {
    return (
      <Card className="mx-auto max-w-xl">
        <CardHeader><CardTitle>Cần đăng nhập</CardTitle><CardDescription>Đăng nhập bằng tài khoản nhân viên để soát vé.</CardDescription></CardHeader>
        <CardContent><Button asChild><Link to="/login">Đăng nhập</Link></Button></CardContent>
      </Card>
    );
  }
  if (!canCheckIn) {
    return <Card className="mx-auto max-w-xl"><CardHeader><CardTitle>Không có quyền truy cập</CardTitle><CardDescription>Chức năng này chỉ dành cho nhân viên, quản lý rạp và quản trị viên.</CardDescription></CardHeader></Card>;
  }

  return (
    <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
      <section className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Soát vé</CardTitle>
            <CardDescription>Quét QR hoặc nhập mã đặt chỗ. QR chứa mã bookingCode.</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="space-y-4" onSubmit={submitCheckin}>
              <label htmlFor="booking-code" className="text-sm font-medium">Mã đặt chỗ</label>
              <Input
                id="booking-code"
                autoFocus
                autoComplete="off"
                autoCapitalize="characters"
                placeholder="Ví dụ DEMO0001"
                value={bookingCode}
                onChange={(event) => setBookingCode(event.target.value.toUpperCase())}
                maxLength={16}
                required
                aria-invalid={Boolean(checkinError)}
                aria-describedby={checkinError ? 'booking-code-error' : undefined}
              />
              <Button type="submit" disabled={busy || !bookingCode.trim()} className="w-full">
                {busy ? 'Đang kiểm tra…' : 'Xác nhận vé'}
              </Button>
            </form>
            {checkinError && <p id="booking-code-error" role="alert" className="mt-4 rounded-md bg-destructive/10 p-3 text-sm text-destructive">{checkinError}</p>}
            {checkinResult && (
              <div role="status" className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm">
                <p className="font-semibold">Vé hợp lệ — đã check-in</p>
                <p className="mt-1">{checkinResult.bookingCode} · {checkinResult.showtime.movieTitle}</p>
                <p>{checkinResult.showtime.cinemaName} · {checkinResult.showtime.screenName} · {formatDateTimeVN(checkinResult.showtime.startsAt)}</p>
                <p>Ghế: {checkinResult.seats.join(', ')}</p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Khán giả theo suất chiếu</CardTitle>
            <CardDescription>Chỉ hiển thị các vé đã xác nhận hoặc đã check-in thuộc cụm rạp được gán.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <label htmlFor="staff-showtime" className="text-sm font-medium">Suất chiếu</label>
            <select
              id="staff-showtime"
              className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={selectedShowtime}
              onChange={(event) => setSelectedShowtime(event.target.value)}
            >
              <option value="">Chọn suất chiếu</option>
              {showtimes.map((showtime) => (
                <option key={showtime.id} value={showtime.id}>
                  {formatDateTimeVN(showtime.startsAt)} · {showtime.movieTitle} · {showtime.format} · {showtime.screenName}
                </option>
              ))}
            </select>
            <Button variant="outline" className="w-full" disabled={busy || !selectedShowtime} onClick={() => loadAudience()}>
              {busy ? 'Đang tải…' : 'Tải danh sách khán giả'}
            </Button>
            {showtimeError && <p role="alert" className="text-sm text-destructive">{showtimeError}</p>}
            {audience && (
              <div className="max-h-96 space-y-2 overflow-y-auto pt-2">
                {audience.audience.length === 0 && <p className="text-sm text-muted-foreground">Chưa có vé đã xác nhận cho suất chiếu này.</p>}
                {audience.audience.map((ticket) => (
                  <article key={ticket.bookingId} className="rounded-lg border border-border p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong>{ticket.customerName || 'Khách'}</strong>
                      <span className={ticket.status === 'checked_in' ? 'text-success' : 'text-muted-foreground'}>
                        {ticket.status === 'checked_in' ? 'Đã check-in' : 'Chưa check-in'}
                      </span>
                    </div>
                    <p className="mt-1">{ticket.bookingCode} · Ghế {ticket.seats.join(', ') || '—'}</p>
                  </article>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </section>
      <aside className="hidden self-start rounded-2xl border border-border bg-muted/30 p-6 text-sm text-muted-foreground lg:block">
        <h2 className="font-semibold text-foreground">Hướng dẫn</h2>
        <ol className="mt-3 list-inside list-decimal space-y-2">
          <li>Chọn suất chiếu để xem danh sách khán giả.</li>
          <li>Dùng máy quét QR ở chế độ bàn phím hoặc nhập mã đặt chỗ.</li>
          <li>Chỉ vé đã xác nhận và chưa soát mới được sử dụng.</li>
        </ol>
      </aside>
    </div>
  );
}
