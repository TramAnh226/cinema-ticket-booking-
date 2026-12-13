import { SEAT_TYPES } from '@cinema/shared';
import { Check, Clock3, X } from 'lucide-react';
import { cn } from '@/lib/utils';

import { seatTypes, seatStates } from './seatLabels';

const marks = { selected: Check, held: Clock3, booked: X };

export function SeatIcon({ type = SEAT_TYPES.NORMAL, state = 'available', children }) {
  const double = type === SEAT_TYPES.COUPLE;
  const vip = type === SEAT_TYPES.VIP;
  const Mark = marks[state];
  const width = double ? 72 : 36;

  return (
    <span
      aria-hidden="true"
      className={cn(
        'relative grid h-full place-items-center text-muted-foreground',
        vip && state === 'available' && 'text-violet-700 dark:text-violet-300',
        state === 'selected' && 'text-primary',
        state === 'held' && 'text-warning',
        state === 'booked' && 'text-muted-foreground',
      )}
    >
      <svg
        className="absolute size-full"
        viewBox={`0 0 ${width} 34`}
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      >
        <rect
          x="5"
          y="2"
          width={width - 10}
          height="26"
          rx="6"
          fillOpacity={state === 'selected' ? 1 : 0.12}
        />
        {vip && <path d="M11 5h14" strokeLinecap="round" />}
        {double && <path d="M36 3v3m0 15v3" />}
        <path d={`M2 16h4v8h${width - 12}v-8h4v11q0 4-4 4H6q-4 0-4-4Z`} fillOpacity="0.4" />
      </svg>
      <span
        className={cn(
          'relative -translate-y-0.5 text-xs font-semibold',
          state === 'selected' && 'text-primary-foreground',
        )}
      >
        {Mark ? <Mark size={14} strokeWidth={2.6} /> : children}
      </span>
    </span>
  );
}

export function SeatButton({ label, number, type, state, onSelect, disabled = false }) {
  return (
    <button
      type="button"
      aria-label={`Ghế ${label}, ${seatTypes[type]}, ${seatStates[state]}`}
      aria-pressed={state === 'selected'}
      disabled={disabled || (state !== 'available' && state !== 'selected')}
      onFocus={({ currentTarget }) => {
        if (currentTarget.matches(':focus-visible')) {
          currentTarget.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
        }
      }}
      onClick={onSelect}
      className="h-10 w-full scroll-m-1 rounded-lg px-0.5 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring enabled:cursor-pointer enabled:hover:aria-[pressed=false]:bg-brand/10 disabled:cursor-not-allowed motion-safe:transition-transform motion-safe:enabled:hover:-translate-y-0.5 sm:h-12 sm:px-1"
    >
      <SeatIcon type={type} state={state}>
        {number}
      </SeatIcon>
    </button>
  );
}
