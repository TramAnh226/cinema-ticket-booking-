import { useEffect, useRef, useState } from 'react';
import { LoaderCircle, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { trailerEmbedUrl } from '@/lib/trailer';

const loadDialog = () => import('./TrailerDialog');

function preloadDialog() {
  // A speculative load must not interrupt keyboard navigation. Report errors on activation only.
  loadDialog().catch(() => {});
}

export function TrailerButton({ movie, className, compact = false, variant = 'outline' }) {
  const embed = trailerEmbedUrl(movie.trailerUrl);
  if (!embed) return null;
  return (
    <TrailerTrigger
      key={embed}
      embed={embed}
      title={movie.title}
      variant={variant}
      className={className}
      compact={compact}
    />
  );
}

function TrailerTrigger({ embed, title, variant, className, compact }) {
  const trigger = useRef(null);
  const [dialog, setDialog] = useState(null);
  const [status, setStatus] = useState('idle');
  const loading = status === 'loading';
  const open = status === 'open';

  useEffect(() => {
    if (!loading) return;
    // Cancel before the parent admin dialog handles Escape at document capture.
    function cancelPending(event) {
      if (event.key !== 'Escape' || event.target !== trigger.current || event.isComposing) return;
      event.preventDefault();
      setStatus('idle');
    }
    window.addEventListener('keydown', cancelPending, true);
    return () => window.removeEventListener('keydown', cancelPending, true);
  }, [loading]);

  async function showTrailer() {
    if (loading || open) return;
    if (dialog) return setStatus('open');
    trigger.current.focus({ preventScroll: true });
    setStatus('loading');
    try {
      setDialog(await loadDialog());
      // Do not steal focus if the user moved on while the chunk was loading.
      setStatus((current) => current === 'loading' ? 'open' : current);
    } catch {
      setStatus((current) => current === 'loading' ? 'error' : current);
    }
  }

  return (
    <>
      <Button
        ref={trigger}
        variant={variant}
        className={className}
        aria-label={`Xem trailer ${title}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-busy={loading}
        aria-disabled={loading}
        onMouseEnter={preloadDialog}
        onFocus={preloadDialog}
        onClick={showTrailer}
        onBlur={() => { if (loading) setStatus('idle'); }}
      >
        {loading
          ? <LoaderCircle aria-hidden="true" className="size-4 motion-safe:animate-spin" />
          : <Play aria-hidden="true" className="size-4" />}
        {compact ? 'Trailer' : 'Xem trailer'}
      </Button>
      <span role="status" className="sr-only">{loading ? 'Đang tải trình phát trailer…' : ''}</span>
      {status === 'error' && (
        <p role="alert" className="w-full text-sm">
          Không tải được trình phát trailer. Vui lòng kiểm tra kết nối và tải lại trang.
        </p>
      )}
      {dialog && (
        <dialog.TrailerDialog
          open={open}
          onClose={() => setStatus('idle')}
          trigger={trigger}
          title={title}
          embed={embed}
        />
      )}
    </>
  );
}
