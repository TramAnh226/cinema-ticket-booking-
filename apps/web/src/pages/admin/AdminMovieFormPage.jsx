import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useForm, useWatch, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { createMovieSchema, formatDateVN } from '@cinema/shared';
import { ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import MoviePosterField from '@/components/admin/catalog/MoviePosterField';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, FieldLabel, FieldDescription, FieldError } from '@/components/ui/field';
import { apiFetch } from '@/lib/apiClient';
import { movieError, useCatalogMutation } from '@/lib/adminCatalogApi';
import { genreListOptions } from '@/lib/catalogApi';
import { movieStatusLabels } from '@/lib/movieFilters';
import { movieChanges, movieDefaults, movieFormSchema, movieSlug } from '@/lib/movieForm';

const card =
  'min-w-0 space-y-5 rounded-xl border border-border/60 bg-card p-5 text-card-foreground shadow-sm';
const controlStyle =
  'w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring aria-invalid:border-destructive';
const resolver = zodResolver(movieFormSchema, {
  error: (issue) => {
    if (issue.path?.[0] === 'durationMinutes') return 'Nhập số phút nguyên lớn hơn 0.';
    if (issue.path?.[0] === 'trailerUrl') return 'Nhập đường dẫn HTTPS hợp lệ.';
    if (issue.path?.[0] === 'releaseDate') return 'Ngày khởi chiếu không hợp lệ.';
    if (issue.code === 'too_big') return 'Vượt quá giới hạn cho phép.';
  },
});

export default function AdminMovieFormPage() {
  const { id } = useParams();
  useEffect(() => {
    document.scrollingElement?.scrollTo(0, 0);
  }, [id]);
  const navigate = useNavigate();
  const { search } = useLocation();
  const back = () => navigate({ pathname: '/admin/movies', search }, { replace: true });
  const genres = useQuery(genreListOptions());
  const detail = useQuery({
    queryKey: ['catalog', 'movie', 'id', id],
    queryFn: ({ signal }) => apiFetch('/movies/' + encodeURIComponent(id), { signal }),
    enabled: !!id,
    retry: false,
    refetchOnWindowFocus: false,
  });

  if (detail.isLoadingError || genres.isLoadingError) {
    const missing = detail.error?.status === 404;
    return (
      <div className={card}>
        <p role="alert">{detail.isError ? movieError(detail.error) : 'Không tải được thể loại.'}</p>
        <Button variant="outline" onClick={back}>
          Về danh sách phim
        </Button>
        {!missing && (
          <Button
            onClick={() => {
              if (genres.isError) genres.refetch();
              if (detail.isError) detail.refetch();
            }}
          >
            Thử lại
          </Button>
        )}
      </div>
    );
  }
  if (genres.isPending || (id && detail.isPending))
    return <p role="status">Đang tải thông tin phim…</p>;
  if (!genres.data.length)
    return (
      <div className={card}>
        <p role="alert">Cần thêm ít nhất một thể loại trước khi lưu phim.</p>
        <Button variant="outline" onClick={back}>
          Về danh sách phim
        </Button>
      </div>
    );
  return (
    <MovieForm
      key={id ?? 'new'}
      movie={id ? detail.data.data : null}
      genres={genres.data}
      back={back}
    />
  );
}

function MovieForm({ movie, genres, back }) {
  const [saved, setSaved] = useState(null);
  const [poster, setPoster] = useState({});
  const posterButton = useRef(null);
  const editing = saved || movie;
  const [initial, setInitial] = useState(() => movieDefaults(movie));
  const [autoSlug, setAutoSlug] = useState(!movie);
  const save = useCatalogMutation('movies');
  const {
    register,
    control,
    setValue,
    setError,
    setFocus,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver,
    mode: 'onTouched',
    defaultValues: initial,
  });
  const releaseDate = useWatch({ control, name: 'releaseDate' });
  const validReleaseDate = releaseDate && createMovieSchema.shape.releaseDate.safeParse(releaseDate).success;
  const showing = useWatch({ control, name: 'status' }) === 'now_showing';

  // The fieldset is disabled until the submit promise settles.
  const pendingFocus = useRef(null);
  useEffect(() => {
    if (!isSubmitting && pendingFocus.current) {
      if (pendingFocus.current === 'poster') posterButton.current?.focus();
      else setFocus(pendingFocus.current);
      pendingFocus.current = null;
    }
  }, [isSubmitting, setFocus]);

  async function submit(values) {
    if (poster.busy) return;
    if (poster.error && !poster.method) {
      pendingFocus.current = 'poster';
      return;
    }
    const data = editing ? movieChanges(initial, values) : values;
    if (!data && !poster.method) return back();
    let target = editing;
    try {
      if (data) {
        const response = await save.mutateAsync({
          method: editing ? 'PATCH' : 'POST',
          id: editing?.id,
          values: data,
        });
        target = response.data;
      }
    } catch (error) {
      if (error.code === 'SLUG_EXISTS') {
        setError('slug', { message: 'Slug đã tồn tại. Vui lòng chọn slug khác.' });
        pendingFocus.current = 'slug';
        return;
      }
      let firstField;
      for (const [key, messages] of Object.entries(error.details?.fieldErrors ?? {})) {
        const message = Array.isArray(messages) ? messages[0] : messages;
        if (!Object.hasOwn(initial, key) || !message) continue;
        setError(key, { message });
        firstField ??= key;
      }
      if (firstField) pendingFocus.current = firstField;
      else setError('root', { message: movieError(error) });
      return;
    }
    if (poster.method) {
      try {
        await save.mutateAsync({
          poster: true,
          id: target.id,
          method: poster.method,
          values: poster.values,
        });
      } catch (error) {
        // Movie and image writes are separate. Retry only what is still unsaved.
        if (data) {
          setSaved(target);
          setInitial(values);
          setAutoSlug(false);
        }
        const message =
          {
            413: 'Ảnh quá lớn. Vui lòng chọn ảnh khác.',
            422: 'Ảnh không hợp lệ. Vui lòng chọn ảnh khác.',
            502: 'Chưa tải được poster. Vui lòng thử lại.',
            503: 'Chưa cấu hình dịch vụ poster. Bạn có thể hủy chọn ảnh.',
          }[error.status] || movieError(error);
        setPoster({ ...poster, error: message });
        pendingFocus.current = 'poster';
        return;
      }
    }
    toast.success(editing ? 'Đã cập nhật phim' : 'Đã thêm phim');
    back();
  }

  function field(name, label, { onChange, deps, hint, ...props } = {}, options) {
    const id = 'movie-' + name;
    const attrs = {
      id,
      'aria-invalid': !!errors[name],
      'aria-describedby': errors[name] ? id + '-error' : hint ? id + '-hint' : undefined,
      ...register(name, { onChange, deps }),
      ...props,
    };
    return (
      <Field>
        <FieldLabel htmlFor={id}>
          {label}
          {props.required && (
            <span aria-hidden="true" className="text-destructive">
              *
            </span>
          )}
        </FieldLabel>
        {options ? (
          <select {...attrs} className={controlStyle + ' h-11'}>
            {Object.entries(options).map(([key, text]) => (
              <option key={key} value={key}>
                {text}
              </option>
            ))}
          </select>
        ) : name === 'description' ? (
          <textarea {...attrs} rows={5} className={controlStyle + ' resize-y py-3'} />
        ) : (
          <Input {...attrs} className="h-11 bg-background dark:bg-background/75" />
        )}
        {hint && !errors[name] && <FieldDescription id={id + '-hint'}>{hint}</FieldDescription>}
        <FieldError id={id + '-error'}>{errors[name]?.message}</FieldError>
      </Field>
    );
  }

  return (
    <form
      noValidate
      onSubmit={(event) => handleSubmit(submit)(event)}
      className="mx-auto max-w-5xl space-y-5"
    >
      <Button variant="ghost" onClick={back} disabled={isSubmitting}>
        <ArrowLeft />
        Danh sách phim
      </Button>
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
        {editing ? 'Sửa phim' : 'Thêm phim'}
      </h1>
      <fieldset
        disabled={isSubmitting}
        className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]"
      >
        <div className="min-w-0 space-y-5">
          <section className={card}>
            <h2 className="text-lg font-semibold">Thông tin phim</h2>
            {field('title', 'Tên phim', {
              required: true,
              maxLength: 255,
              onChange: (event) => {
                if (autoSlug)
                  setValue('slug', movieSlug(event.target.value), {
                    shouldValidate: !!errors.slug,
                  });
              },
            })}
            {field('slug', 'Slug', {
              required: true,
              maxLength: 255,
              autoCapitalize: 'none',
              spellCheck: false,
              onChange: () => setAutoSlug(false),
            })}
            {field('originalTitle', 'Tên gốc', { maxLength: 255 })}
            {field('description', 'Mô tả', { maxLength: 10000 })}
          </section>
          <section className={card}>
            <h2 className="text-lg font-semibold">Sản xuất và giới thiệu</h2>
            {field('director', 'Đạo diễn', { maxLength: 255 })}
            {field('castMembers', 'Diễn viên', { maxLength: 5000 })}
            <div className="grid gap-4 sm:grid-cols-2">
              {field('country', 'Quốc gia', { maxLength: 255 })}
              {field('language', 'Ngôn ngữ', { maxLength: 20 })}
            </div>
            {field('trailerUrl', 'Đường dẫn trailer', { type: 'url', placeholder: 'https://…' })}
          </section>
        </div>
        <div className="min-w-0 space-y-5">
          <div className={card}>
            {saved && (
              <p role="status" className="text-sm font-medium">
                Thông tin phim đã lưu. Bạn có thể thử lại với poster hoặc về danh sách.
              </p>
            )}
            <MoviePosterField
              movie={editing}
              draft={poster}
              onChange={setPoster}
              buttonRef={posterButton}
            />
          </div>
          <section className={card}>
            <h2 className="text-lg font-semibold">Phát hành</h2>
            {field(
              'status',
              'Trạng thái',
              { required: true, deps: ['ageRating'] },
              movieStatusLabels,
            )}
            {field(
              'ageRating',
              'Phân loại tuổi',
              { required: showing },
              { '': 'Chưa phân loại', P: 'P', K: 'K', T13: 'T13', T16: 'T16', T18: 'T18' },
            )}
            {field('durationMinutes', 'Thời lượng (phút)', {
              type: 'number',
              min: 1,
              required: true,
            })}
            {field('releaseDate', 'Ngày khởi chiếu', {
              type: 'date',
              hint: validReleaseDate ? 'Ngày đã chọn (DD/MM/YYYY): ' + formatDateVN(releaseDate) : null,
            })}
          </section>
          <fieldset
            className={card}
            aria-describedby={errors.genreIds ? 'movie-genres-error' : undefined}
          >
            <legend className="sr-only">Thể loại</legend>
            <h2 className="text-lg font-semibold">
              Thể loại{' '}
              <span className="text-destructive" aria-hidden="true">
                *
              </span>
            </h2>
            <Controller
              control={control}
              name="genreIds"
              render={({ field }) => (
                <div className="flex flex-wrap gap-2">
                  {genres.map((genre, index) => {
                    const checked = field.value.includes(genre.id);
                    return (
                      <label
                        key={genre.id}
                        className="inline-flex min-h-9 max-w-full [overflow-wrap:anywhere] cursor-pointer items-center gap-2 rounded-lg border border-input px-3 py-2 text-sm has-checked:border-primary has-checked:bg-primary/10 focus-within:ring-2 focus-within:ring-ring"
                      >
                        <input
                          type="checkbox"
                          ref={index === 0 ? field.ref : undefined}
                          checked={checked}
                          onBlur={field.onBlur}
                          aria-invalid={!!errors.genreIds}
                          aria-describedby={errors.genreIds ? 'movie-genres-error' : undefined}
                          className="shrink-0 accent-primary"
                          onChange={() =>
                            field.onChange(
                              checked
                                ? field.value.filter((id) => id !== genre.id)
                                : [...field.value, genre.id],
                            )
                          }
                        />
                        {genre.name}
                      </label>
                    );
                  })}
                </div>
              )}
            />
            <FieldError id="movie-genres-error">{errors.genreIds?.message}</FieldError>
          </fieldset>
        </div>
      </fieldset>
      <FieldError>{errors.root?.message}</FieldError>
      <div className="flex justify-end gap-3 border-t pt-5">
        <Button variant="outline" disabled={isSubmitting} onClick={back}>
          {saved ? 'Về danh sách' : 'Hủy'}
        </Button>
        <Button type="submit" disabled={isSubmitting || poster.busy}>
          {isSubmitting
            ? 'Đang lưu…'
            : poster.error && poster.method
              ? 'Thử lại'
              : editing
                ? 'Lưu thay đổi'
                : 'Thêm phim'}
        </Button>
      </div>
    </form>
  );
}
