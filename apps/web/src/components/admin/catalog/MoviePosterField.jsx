import { posterUploadSchema } from '@cinema/shared';
import { useEffect, useRef, useState } from 'react';
import { Crop, ImagePlus, Upload, Undo2, Trash2 } from 'lucide-react';
import { MoviePoster } from '@/components/MoviePoster';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import PosterCropDialog from './PosterCropDialog';
import { preparePoster } from '@/lib/preparePoster';

export default function MoviePosterField({ movie, draft, onChange, buttonRef }) {
  const input = useRef(null);
  const [source, setSource] = useState(null);
  const { values, method, busy, error } = draft;
  const current = movie?.posterUrl;
  const removing = method === 'DELETE';
  const action = current || values ? 'Thay ảnh' : 'Chọn ảnh';

  useEffect(() => {
    if (source) return () => URL.revokeObjectURL(source.url);
  }, [source]);

  function openCrop(file) {
    setSource({ file, url: URL.createObjectURL(file) });
  }

  function select(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = '';
    if (!posterUploadSchema.shape.mimeType.safeParse(file.type).success) {
      onChange({ error: 'Chọn ảnh JPG, PNG hoặc WebP.' });
      return;
    }
    openCrop(file);
  }

  async function applyCrop(area) {
    const { file } = source;
    setSource(null);
    onChange({ busy: true });
    try {
      const values = await preparePoster(file, area);
      onChange({ method: 'PUT', values, file, area });
    } catch (err) {
      onChange({
        error:
          err instanceof TypeError
            ? 'Không xử lý được ảnh. Vui lòng thử trình duyệt khác.'
            : err.message,
      });
    }
    buttonRef.current?.focus();
  }

  return (
    <section aria-labelledby="poster-title" className="space-y-3">
      <h2 id="poster-title" className="text-lg font-semibold">
        Poster phim
      </h2>
      <div className="flex flex-wrap items-center gap-3 sm:gap-4">
        <div className="w-24 shrink-0 sm:w-28">
          {values ? (
            <img
              src={`data:${values.mimeType};base64,${values.image}`}
              alt="Xem trước poster mới"
              className="aspect-[2/3] w-full rounded-lg object-cover"
            />
          ) : current && !removing ? (
            <MoviePoster posterUrl={current} title={movie.title} />
          ) : (
            <div className="flex aspect-[2/3] flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-muted/50 text-xs text-muted-foreground">
              <ImagePlus aria-hidden="true" className="size-6" />
              Chưa có ảnh
            </div>
          )}
        </div>
        <div className="flex min-w-0 max-w-44 flex-1 basis-28 flex-col gap-1.5">
          <input
            ref={input}
            hidden
            type="file"
            aria-label="Tệp poster"
            accept="image/jpeg,image/png,image/webp"
            onChange={select}
          />
          <Button
            ref={buttonRef}
            variant="outline"
            className="justify-start px-3"
            aria-describedby={error ? 'poster-error' : 'poster-help'}
            aria-disabled={busy || undefined}
            onClick={() => !busy && input.current.click()}
          >
            <Upload aria-hidden="true" /> {busy ? 'Đang nén…' : action}
          </Button>
          {values && (
            <Button
              variant="outline"
              className="justify-start px-3"
              onClick={() => openCrop(draft.file)}
            >
              <Crop aria-hidden="true" /> Cắt lại
            </Button>
          )}
          {(method || error) && !busy ? (
            <Button
              className="justify-start px-3 text-muted-foreground"
              variant="ghost"
              onClick={() => {
                onChange({});
                buttonRef.current.focus();
              }}
            >
              <Undo2 aria-hidden="true" /> {removing ? 'Hoàn tác' : 'Hủy chọn'}
            </Button>
          ) : current && !busy ? (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="ghost" className="justify-start px-3 text-destructive">
                  <Trash2 aria-hidden="true" /> Gỡ ảnh
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent
                onCloseAutoFocus={(event) => {
                  event.preventDefault();
                  buttonRef.current?.focus();
                }}
              >
                <AlertDialogHeader>
                  <AlertDialogTitle>Gỡ poster phim?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Ảnh sẽ được gỡ khi bạn lưu thay đổi. Bạn có thể hoàn tác trước khi lưu.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Giữ ảnh</AlertDialogCancel>
                  <AlertDialogAction onClick={() => onChange({ method: 'DELETE' })}>
                    Gỡ khi lưu
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          ) : null}
        </div>
      </div>
      <p
        id="poster-help"
        className={values || busy || removing ? 'sr-only' : 'text-sm text-muted-foreground'}
      >
        JPG, PNG hoặc WebP · Tỷ lệ 2:3
      </p>
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {busy
          ? 'Đang xử lý ảnh…'
          : removing
            ? 'Ảnh sẽ được gỡ khi lưu.'
            : values
              ? 'Ảnh mới sẽ được tải lên khi lưu.'
              : ''}
      </p>
      {error && (
        <p role="alert" id="poster-error" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
      {source && (
        <PosterCropDialog
          url={source.url}
          initialArea={source.file === draft.file ? draft.area : undefined}
          buttonRef={buttonRef}
          onCancel={() => setSource(null)}
          onApply={applyCrop}
          onError={() => {
            setSource(null);
            onChange({ error: 'Không đọc được ảnh. Vui lòng chọn ảnh khác.' });
          }}
        />
      )}
    </section>
  );
}
