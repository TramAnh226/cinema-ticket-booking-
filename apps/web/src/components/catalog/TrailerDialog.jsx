import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';

export function TrailerDialog({ open, onClose, trigger, title, embed }) {
  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent
        className="max-h-[90dvh] gap-3 overflow-y-auto p-4 sm:max-w-4xl sm:p-6"
        showCloseButton={false}
        onCloseAutoFocus={(event) => {
          if (!trigger.current?.isConnected) return;
          event.preventDefault();
          trigger.current.focus({ preventScroll: true });
        }}
      >
        <DialogTitle className="pr-10 text-lg leading-snug">Trailer — {title}</DialogTitle>
        <DialogDescription className="sr-only">Trình phát trailer phim trong trang.</DialogDescription>
        {/* Focus the close button before entering the cross-origin player. */}
        <DialogClose asChild>
          <Button variant="ghost" size="icon" className="absolute top-2 right-2" aria-label="Đóng">
            <X aria-hidden="true" />
          </Button>
        </DialogClose>
        <div className="aspect-video overflow-hidden rounded-lg bg-black">
          {open && (
            <iframe
              src={embed}
              title={`Trailer ${title}`}
              className="h-full w-full border-0"
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
