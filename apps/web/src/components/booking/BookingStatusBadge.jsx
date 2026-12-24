import { BOOKING_STATUSES } from '@cinema/shared';
import { CheckCircle2, Clock, QrCode, XCircle, AlertCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { BOOKING_STATUS_META } from './bookingStatus';

const STATUS_ICONS = {
  [BOOKING_STATUSES.PENDING_PAYMENT]: Clock,
  [BOOKING_STATUSES.CONFIRMED]: CheckCircle2,
  [BOOKING_STATUSES.CHECKED_IN]: QrCode,
  [BOOKING_STATUSES.CANCELLED]: XCircle,
  [BOOKING_STATUSES.EXPIRED]: AlertCircle,
};

export function BookingStatusBadge({ status, className }) {
  const meta = BOOKING_STATUS_META[status] || {
    label: status || 'Không xác định',
    badgeClass: 'border-border bg-muted text-muted-foreground',
  };
  const Icon = STATUS_ICONS[status] || AlertCircle;

  return (
    <Badge
      variant="outline"
      className={cn('h-6 gap-1.5 rounded-full px-2.5 text-xs font-semibold', meta.badgeClass, className)}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
      <span>{meta.label}</span>
    </Badge>
  );
}
