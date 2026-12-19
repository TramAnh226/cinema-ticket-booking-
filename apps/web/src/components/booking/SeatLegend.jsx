import { SEAT_TYPES } from '@cinema/shared';
import { cn } from '@/lib/utils';
import { SeatIcon } from './SeatButton';
import { seatStates, seatTypes } from './seatLabels';

export function SeatLegend() {
  return (
    <div className="flex flex-col gap-4 bg-background/40 p-4 sm:items-center lg:flex-row lg:justify-center lg:gap-12">
      {[seatTypes, seatStates].map((items) => {
        const isType = items === seatTypes;
        const title = isType ? 'Loại ghế' : 'Trạng thái';
        return (
          <div
            key={title}
            className="space-y-2 sm:flex sm:items-center sm:gap-5 sm:space-y-0 lg:block lg:space-y-2"
          >
            <h3 className="text-xs font-semibold text-muted-foreground">{title}</h3>
            <ul
              aria-label={title}
              className={cn(
                'grid gap-x-4 gap-y-2 text-xs font-medium sm:flex sm:text-sm',
                isType ? 'grid-cols-3' : 'grid-cols-2',
              )}
            >
              {Object.entries(items).map(([key, label]) => (
                <li key={key} className="flex items-center gap-1.5">
                  <span className={cn('h-6 w-6', key === SEAT_TYPES.COUPLE && 'w-8')}>
                    <SeatIcon type={isType ? key : undefined} state={isType ? undefined : key} />
                  </span>
                  {label}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
