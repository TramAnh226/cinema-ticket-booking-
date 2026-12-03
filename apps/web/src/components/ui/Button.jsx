import { cn } from '@/lib/utils';

const VARIANT_CLASSES = {
  primary: 'bg-rose-600 text-white hover:bg-rose-500 focus-visible:ring-rose-400',
  secondary: 'bg-slate-800 text-slate-100 hover:bg-slate-700 focus-visible:ring-slate-400',
  outline: 'border border-slate-700 bg-transparent text-slate-100 hover:bg-slate-800',
  ghost: 'bg-transparent text-slate-200 hover:bg-slate-800',
};

export function Button({
  className,
  variant = 'primary',
  type = 'button',
  children,
  ...props
}) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex items-center justify-center rounded-lg px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 disabled:pointer-events-none disabled:opacity-50',
        VARIANT_CLASSES[variant] ?? VARIANT_CLASSES.primary,
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}
