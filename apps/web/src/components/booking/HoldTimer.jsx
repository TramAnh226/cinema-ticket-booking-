import { useEffect, useState } from 'react';
import { Timer } from 'lucide-react';

export function HoldTimer({ deadline, pending, onExpire }) {
  const [seconds, setSeconds] = useState(() =>
    Math.max(0, Math.ceil((deadline - Date.now()) / 1000)),
  );
  useEffect(() => {
    let timer;
    function sync() {
      clearTimeout(timer);
      const remaining = deadline - Date.now();
      setSeconds(Math.max(0, Math.ceil(remaining / 1000)));
      if (remaining <= 0) {
        if (!pending) onExpire();
        return;
      }
      timer = setTimeout(sync, remaining % 1000 || 1000);
    }
    sync();
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('pageshow', sync);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('pageshow', sync);
    };
  }, [deadline, pending, onExpire]);

  const urgent = seconds <= 120;
  return (
    <div
      className={
        'flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium ' +
        (urgent
          ? 'bg-brand/10 text-brand dark:inset-ring dark:inset-ring-brand/30'
          : 'bg-muted text-foreground dark:bg-background/75 dark:inset-ring dark:inset-ring-border/45')
      }
    >
      <Timer aria-hidden="true" className="size-4 shrink-0" />
      {pending && !seconds ? (
        <span role="status">Đang chờ kết quả đặt vé…</span>
      ) : (
        <>
          <span>{urgent ? 'Sắp hết giờ giữ ghế' : 'Thời gian giữ ghế'}</span>
          <span
            role="timer"
            aria-label="Thời gian giữ ghế còn lại"
            className="ml-auto text-lg font-bold tabular-nums"
          >
            {String(Math.floor(seconds / 60)).padStart(2, '0')}:
            {String(seconds % 60).padStart(2, '0')}
          </span>
          <span role="status" className="sr-only">
            {urgent ? 'Còn tối đa hai phút giữ ghế.' : ''}
          </span>
        </>
      )}
    </div>
  );
}
