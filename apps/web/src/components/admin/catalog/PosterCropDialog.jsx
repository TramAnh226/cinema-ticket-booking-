import { lazy, Suspense, useState } from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';

const Cropper = lazy(() => import('react-easy-crop'));
const center = { x: 0, y: 0 };
const maxZoom = 4;

export default function PosterCropDialog({
  url,
  initialArea,
  onCancel,
  onApply,
  onError,
  buttonRef,
}) {
  const [crop, setCrop] = useState(center);
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState(null);

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <DialogContent
        className="max-h-[94dvh] gap-4 overflow-y-auto p-4 sm:max-w-xl sm:p-6 data-open:animate-none data-closed:animate-none"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          buttonRef.current?.focus();
        }}
      >
        <DialogHeader className="pr-7">
          <DialogTitle>Điều chỉnh poster</DialogTitle>
          <DialogDescription>
            Kéo ảnh hoặc dùng phím mũi tên để chọn vùng dọc 2:3.
          </DialogDescription>
        </DialogHeader>
        <div className="relative h-[clamp(12rem,48dvh,26rem)] overflow-hidden rounded-lg bg-slate-950">
          <Suspense
            fallback={
              <p role="status" className="p-4 text-white">
                Đang mở ảnh…
              </p>
            }
          >
            <Cropper
              image={url}
              crop={crop}
              aspect={2 / 3}
              zoom={zoom}
              maxZoom={maxZoom}
              initialCroppedAreaPixels={initialArea}
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onCropAreaChange={(_, pixels) => setArea(pixels)}
              mediaProps={{ alt: 'Ảnh gốc để cắt poster', onError }}
              cropperProps={{ 'aria-label': 'Vùng cắt poster', role: 'group' }}
              classes={{
                cropAreaClassName: 'focus-visible:outline-2 focus-visible:outline-white',
              }}
            />
          </Suspense>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label="Thu nhỏ"
            disabled={zoom <= 1}
            onClick={() => setZoom(Math.max(1, zoom - 0.1))}
          >
            <Minus />
          </Button>
          <input
            type="range"
            aria-label="Độ phóng ảnh"
            min="1"
            max={maxZoom}
            step="0.01"
            value={zoom}
            onChange={(event) => setZoom(event.target.valueAsNumber)}
            className="h-9 min-w-0 flex-1 cursor-pointer accent-primary"
          />
          <Button
            variant="outline"
            size="icon"
            aria-label="Phóng to"
            disabled={zoom >= maxZoom}
            onClick={() => setZoom(Math.min(maxZoom, zoom + 0.1))}
          >
            <Plus />
          </Button>
          <span className="w-11 text-right tabular-nums">{Math.round(zoom * 100)}%</span>
        </div>
        <DialogFooter className="flex-row items-center justify-end">
          <Button
            variant="ghost"
            className="mr-auto px-2"
            onClick={() => {
              setZoom(1);
              setCrop(center);
            }}
          >
            <RotateCcw aria-hidden="true" /> Đặt lại
          </Button>
          <Button variant="outline" onClick={onCancel}>
            Hủy
          </Button>
          <Button disabled={!area?.width || !area.height} onClick={() => onApply(area)}>
            Áp dụng
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
