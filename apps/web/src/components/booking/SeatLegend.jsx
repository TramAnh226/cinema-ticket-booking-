import { SEAT_TYPES } from '@cinema/shared';
import { cn } from '@/lib/utils';
import { SeatIcon } from './SeatButton';
import { seatStates, seatTypes } from './seatLabels';

export function SeatLegend() {
  return (
    <div className="flex flex-wrap justify-evenly gap-5 border-t px-3 py-5 sm:px-6">
      {[seatTypes, seatStates].map((items) => {
        const isType = items === seatTypes;
        const title = isType ? 'Loại ghế' : 'Trạng thái';
        return (
          <ul
            key={title}
            aria-label={title}
            className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs font-medium first:grid-cols-3 sm:flex sm:text-sm"
          >
            {Object.entries(items).map(([key, label]) => (
              <li key={key} className="flex items-center gap-1.5">
                <span className={cn('h-6 w-6', key === SEAT_TYPES.COUPLE && 'w-12')}>
                  <SeatIcon type={isType ? key : undefined} state={isType ? undefined : key} />
                </span>
                {label}
              </li>
            ))}
          </ul>
        );
      })}
    </div>
  );
}
