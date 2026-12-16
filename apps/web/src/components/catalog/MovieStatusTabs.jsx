import { cn } from '@/lib/utils';

export function MovieStatusTabs({ options, value, onChange }) {
  return (
    <div role="group" aria-label="Trạng thái phim" className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-border sm:gap-x-7">
      {options.map(([status, label]) => (
        <button key={status} type="button" aria-pressed={value === status} onClick={() => onChange(status)}
          className={cn('relative min-h-11 flex-1 cursor-pointer rounded-sm px-1 pb-2 pt-1 text-center text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:flex-none sm:px-2 sm:text-base', value === status ? 'text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full after:bg-foreground' : 'text-muted-foreground hover:text-foreground')}>
          {label}
        </button>
      ))}
    </div>
  );
}
