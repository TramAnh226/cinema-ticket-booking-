import { useState } from 'react';
import { Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { trailerEmbedUrl } from '@/lib/trailer';

export function TrailerButton({ movie, className, compact = false, variant = 'outline' }) {
  const [open, setOpen] = useState(false);
  const embed = trailerEmbedUrl(movie.trailerUrl);
  if (!embed) return null;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={variant} className={className} aria-label={`Xem trailer ${movie.title}`}>
          <Play aria-hidden="true" className="size-4" />{compact ? 'Trailer' : 'Xem trailer'}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] gap-3 overflow-y-auto p-4 sm:max-w-4xl sm:p-6">
        <DialogTitle className="pr-10 text-lg leading-snug">Trailer — {movie.title}</DialogTitle>
        <DialogDescription className="sr-only">Trình phát trailer phim trong trang.</DialogDescription>
        <div className="aspect-video overflow-hidden rounded-lg bg-black">
          {open && <iframe src={embed} title={`Trailer ${movie.title}`} className="h-full w-full border-0" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />}
        </div>
      </DialogContent>
    </Dialog>
  );
}
