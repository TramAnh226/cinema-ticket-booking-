import { SEAT_TYPES } from '@cinema/shared';
import { Check, Clock3, X } from 'lucide-react';
import { cn } from '@/lib/utils';

import { seatTypes, seatStates } from './seatLabels';

const marks = { selected: Check, held: Clock3, booked: X };

export function SeatIcon({ type = SEAT_TYPES.NORMAL, state = 'available', children }) {
  const double = type === SEAT_TYPES.COUPLE;
  const vip = type === SEAT_TYPES.VIP;
  const Mark = marks[state];
  // Extend the back and cushion together for multi-letter rows without scaling the text.
  const rowLength = typeof children === 'string' ? children.search(/\d/) : 0;
  const width = rowLength >= 3 ? 64 : rowLength === 2 ? 52 : double ? 48 : 36;
  const middle = width / 2;

  return (
    <span
      aria-hidden="true"
      className={cn(
        'relative mx-auto grid h-full place-items-center text-muted-foreground',
        rowLength <= 1 && (double ? 'max-w-12' : 'max-w-10'),
        vip && state === 'available' && 'text-[#69479b] dark:text-violet-300',
        double && state === 'available' && 'text-teal-800 dark:text-teal-300',
        state === 'selected' && 'text-primary',
        state === 'held' && 'text-warning',
        state === 'booked' && 'text-slate-500 dark:text-slate-400',
      )}
    >
      <svg
        className="absolute size-full"
        viewBox={`0 0 ${width} 34`}
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          d={
            double
              ? `M5 25V9q0-7 7-7H${middle - 7}q5 0 7 4q2-4 7-4H${width - 12}q7 0 7 7V25Z`
              : `M5 25V9q0-7 7-7H${width - 12}q7 0 7 7V25Z`
          }
          fillOpacity={state === 'selected' ? 1 : 0.14}
        />
        {vip && <path d={`M${middle - 6} 5.5h12`} />}
        <path
          d={`M2 18a2.5 2.5 0 0 1 5 0V${double ? 24 : 23}H${width - 7}V18a2.5 2.5 0 0 1 5 0v8q0 5-5 5H7q-5 0-5-5Z`}
          fillOpacity={state === 'selected' ? 0.8 : 0.35}
        />
        {double && <path d={`M${middle} 24v7`} />}
      </svg>
      <span
        className={cn(
          'relative -translate-y-0.5 text-xs font-bold tabular-nums tracking-tight',
          children?.length >= 3 && 'text-[11px]',
          state === 'selected' && 'text-primary-foreground',
        )}
      >
        {Mark && (state !== 'selected' || children == null) ? (
          <Mark size={14} strokeWidth={2.6} />
        ) : (
          children
        )}
      </span>
      {state === 'selected' && children != null && (
        <Check
          className="absolute top-0 right-0 size-3.5 rounded-full bg-foreground p-0.5 text-background ring-1 ring-card"
          strokeWidth={4}
        />
      )}
    </span>
  );
}

export function SeatButton({ label, type, state, onSelect, disabled = false }) {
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
      className="h-11 w-full scroll-m-1 rounded-lg px-0.5 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring enabled:cursor-pointer enabled:hover:aria-[pressed=false]:bg-brand/10 disabled:cursor-not-allowed motion-safe:transition-transform motion-safe:enabled:hover:-translate-y-0.5 sm:h-12"
    >
      <SeatIcon type={type} state={state}>
        {label}
      </SeatIcon>
    </button>
  );
}
