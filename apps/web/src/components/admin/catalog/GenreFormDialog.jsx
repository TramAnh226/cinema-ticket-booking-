import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { createGenreSchema, updateGenreSchema } from '@cinema/shared';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Field, FieldLabel, FieldDescription, FieldError } from '@/components/ui/field';
import { genreError } from '@/lib/adminCatalogApi';
import { useGenreAction } from './useGenreAction';
import { Input } from '@/components/ui/input';

export default function GenreFormDialog({ genre, onClose, onCloseAutoFocus }) {
  const {
    register,
    setError,
    handleSubmit,
    formState: { errors, isSubmitting: validating },
  } = useForm({
    resolver: zodResolver(genre ? updateGenreSchema : createGenreSchema),
    mode: 'onTouched',
    defaultValues: { name: genre?.name ?? '', slug: genre?.slug ?? '' },
  });

  const save = useGenreAction(({ ok, error }) => {
    if (ok) {
      toast.success(genre ? 'Đã cập nhật thể loại' : 'Đã thêm thể loại');
      return onClose();
    }
    if (error.code === 'SLUG_EXISTS') {
      setError(
        'slug',
        { message: 'Slug đã tồn tại. Vui lòng chọn slug khác.' },
        { shouldFocus: true },
      );
      return;
    }
    const fields = error.details?.fieldErrors;
    let hasError = false;
    for (const key of ['name', 'slug']) {
      const message = Array.isArray(fields?.[key]) ? fields[key][0] : fields?.[key];
      if (typeof message === 'string' && message) {
        setError(key, { message }, { shouldFocus: !hasError });
        hasError = true;
      }
    }
    if (!hasError) setError('root', { message: genreError(error) });
  });
  const isSubmitting = validating || save.isPending;

  function submit(values) {
    const changes = genre
      ? Object.fromEntries(Object.entries(values).filter(([key, value]) => genre[key] !== value))
      : values;
    if (!Object.keys(changes).length) return onClose();
    return save.send(genre ? 'PATCH' : 'POST', { id: genre?.id, values: changes });
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !isSubmitting) onClose();
      }}
    >
      <DialogContent
        onCloseAutoFocus={onCloseAutoFocus}
        className="max-h-[90dvh] overflow-y-auto border border-border/50 shadow-xl"
        showCloseButton={!isSubmitting}
      >
        <DialogHeader>
          <DialogTitle className="text-xl font-semibold">
            {genre ? 'Sửa thể loại' : 'Thêm thể loại'}
          </DialogTitle>
          <DialogDescription>Cả hai trường đều bắt buộc.</DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={handleSubmit(submit)} className="grid gap-5">
          <Field>
            <FieldLabel htmlFor="genre-name">Tên thể loại</FieldLabel>
            <Input
              id="genre-name"
              className="h-11 bg-background dark:bg-background/75"
              required
              maxLength={100}
              readOnly={isSubmitting}
              aria-invalid={!!errors.name}
              aria-describedby={errors.name ? 'genre-name-error' : undefined}
              {...register('name')}
            />
            <FieldError id="genre-name-error">{errors.name?.message}</FieldError>
          </Field>
          <Field>
            <FieldLabel htmlFor="genre-slug">Slug</FieldLabel>
            <Input
              id="genre-slug"
              className="h-11 bg-background font-mono dark:bg-background/75"
              required
              maxLength={100}
              readOnly={isSubmitting}
              aria-invalid={!!errors.slug}
              aria-describedby={
                errors.slug ? 'genre-slug-hint genre-slug-error' : 'genre-slug-hint'
              }
              autoCapitalize="none"
              spellCheck={false}
              {...register('slug')}
            />
            <FieldDescription id="genre-slug-hint">
              Slug tiếng Anh, ví dụ{' '}
              <code className="font-semibold text-foreground">martial-arts</code>.
            </FieldDescription>
            <FieldError id="genre-slug-error">{errors.slug?.message}</FieldError>
          </Field>
          <FieldError>{errors.root?.message}</FieldError>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={isSubmitting} onClick={onClose}>
              Hủy
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Đang lưu…' : genre ? 'Lưu thay đổi' : 'Thêm mới'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
