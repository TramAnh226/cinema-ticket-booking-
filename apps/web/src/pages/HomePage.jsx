import { formatDateVN, formatTimeVN, formatVND } from '@cinema/shared';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';

export default function HomePage() {
  const sampleShowtime = '2026-12-20T12:30:00.000Z';

  return (
    <section className="space-y-6">
      <div className="rounded-2xl border border-border bg-gradient-to-br from-muted/50 to-background p-6 text-foreground sm:p-10 dark:from-muted">
        <p className="text-xs font-semibold uppercase tracking-wider text-brand">
          Hệ thống đặt vé trực tuyến
        </p>
        <h1 className="mt-2 text-2xl font-bold sm:text-4xl">
          Đặt vé xem phim nhanh chóng, chọn ghế trực quan
        </h1>
        <p className="mt-3 max-w-2xl text-sm text-muted-foreground sm:text-base">
          Hỗ trợ tìm kiếm phim tự động, lọc theo rạp, ngày và định dạng 2D / 3D / IMAX, đặt vé
          không cần tài khoản và nhận vé điện tử QR qua email.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button asChild>
            <Link to="/lookup">Tra cứu vé bằng mã đặt chỗ</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/admin">Khu vực vận hành & Quản trị</Link>
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <article className="rounded-xl border border-border bg-card p-5 text-card-foreground">
          <h2 className="font-semibold">Định dạng hiển thị chuẩn Việt Nam</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Giá vé từ <strong className="text-card-foreground">{formatVND(95000)}</strong> — Suất
            chiếu mẫu:{' '}
            <strong className="text-card-foreground">
              {formatDateVN(sampleShowtime)} · {formatTimeVN(sampleShowtime)}
            </strong>
          </p>
        </article>
        <article className="rounded-xl border border-border bg-card p-5 text-card-foreground">
          <h2 className="font-semibold">Kiến trúc SPA + 3 Dịch vụ SOA</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            React 19 + Data Router + TanStack Query 5 kết nối Core API, Payment Service và
            Notification Service.
          </p>
        </article>
        <article className="rounded-xl border border-border bg-card p-5 text-card-foreground">
          <h2 className="font-semibold">Bảo mật & Kiểm thử tự động</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Access token lưu trong memory, Refresh token rotation, kiểm thử Vitest, RTL và
            Playwright trên Docker Compose.
          </p>
        </article>
      </div>
    </section>
  );
}
