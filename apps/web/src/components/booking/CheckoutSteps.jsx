import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

const steps = [
  ['seats', 'Chọn ghế'],
  ['combos', 'Bắp nước'],
  ['checkout', 'Thông tin'],
  ['confirmed', 'Xác nhận'],
];

export function CheckoutSteps({ step }) {
  const current = steps.findIndex(([id]) => id === step);

  return (
    <ol aria-label="Tiến trình đặt vé" className="mx-auto grid max-w-3xl grid-cols-4">
      {steps.map(([id, label], index) => (
        <li
          key={id}
          aria-current={index === current ? 'step' : undefined}
          className={cn(
            'relative flex flex-col items-center gap-2 text-center text-xs font-medium sm:text-sm',
            index === current ? 'font-bold text-brand' : 'text-muted-foreground',
          )}
        >
          {index > 0 && (
            <span
              aria-hidden="true"
              className={cn(
                'absolute top-4 right-[calc(50%+1.5rem)] h-px w-[calc(100%-3rem)]',
                index <= current ? 'bg-brand' : 'bg-muted-foreground/50',
              )}
            />
          )}
          <span
            className={cn(
              'grid size-8 place-items-center rounded-full font-bold',
              index < current && 'bg-brand/10 text-brand',
              index === current && 'bg-primary text-primary-foreground ring-4 ring-brand/15',
              index > current && 'bg-muted',
            )}
          >
            {index < current ? (
              <>
                <Check aria-hidden="true" className="size-4" />
                <span className="sr-only">Đã hoàn thành</span>
              </>
            ) : (
              index + 1
            )}
          </span>
          {label}
        </li>
      ))}
    </ol>
  );
}
