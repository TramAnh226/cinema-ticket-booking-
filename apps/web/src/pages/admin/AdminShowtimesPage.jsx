import {
  ROLES,
  SHOWTIME_FORMATS,
  SHOWTIME_STATUSES,
  createShowtimeSchema,
  formatDateVN,
  formatTimeVN,
  updateShowtimeSchema,
} from '@cinema/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/DataTable';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/contexts/AuthContext';
import { apiFetch } from '@/lib/apiClient';

const SELECT_CLASS =
  'h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50';

const FORMAT_OPTIONS = Object.values(SHOWTIME_FORMATS);

const STATUS_LABELS = {
  [SHOWTIME_STATUSES.SCHEDULED]: 'Đã lên lịch',
  [SHOWTIME_STATUSES.ON_SALE]: 'Đang mở bán',
  [SHOWTIME_STATUSES.STARTED]: 'Đang chiếu',
  [SHOWTIME_STATUSES.COMPLETED]: 'Đã kết thúc',
};

const STATUS_VARIANTS = {
  [SHOWTIME_STATUSES.SCHEDULED]: 'secondary',
  [SHOWTIME_STATUSES.ON_SALE]: 'default',
  [SHOWTIME_STATUSES.STARTED]: 'outline',
  [SHOWTIME_STATUSES.COMPLETED]: 'secondary',
};

const NEXT_STATUS_ACTION = {
  [SHOWTIME_STATUSES.SCHEDULED]: {
    status: SHOWTIME_STATUSES.ON_SALE,
    label: 'Mở bán',
  },
  [SHOWTIME_STATUSES.ON_SALE]: {
    status: SHOWTIME_STATUSES.STARTED,
    label: 'Bắt đầu chiếu',
  },
  [SHOWTIME_STATUSES.STARTED]: {
    status: SHOWTIME_STATUSES.COMPLETED,
    label: 'Hoàn tất',
  },
};

function toIsoVn(localValue) {
  if (!localValue) return '';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(localValue)) {
    return `${localValue}:00+07:00`;
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(localValue)) {
    return `${localValue}+07:00`;
  }
  return localValue;
}

function isoToDatetimeLocalVn(isoValue) {
  if (!isoValue) return '';
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const hour = map.hour === '24' ? '00' : map.hour;
  return `${map.year}-${map.month}-${map.day}T${hour}:${map.minute}`;
}

const SHOWTIME_FORM_FIELDS = new Set(['movieId', 'screenId', 'format', 'startsAt', 'endsAt']);

function extractFieldErrorMessage(rawValue) {
  const value = Array.isArray(rawValue) ? rawValue[0] : rawValue;
  return typeof value === 'string' && value.trim() ? value.trim() : '';
}

function getErrorMessage(err, fallback) {
  if (err?.message) return err.message;
  if (err?.code === 'SHOWTIME_OVERLAP') return 'Suất chiếu bị trùng lịch phòng chiếu';
  if (err?.code === 'MOVIE_ENDED') return 'Phim đã ngừng chiếu';
  if (err?.code === 'INVALID_SHOWTIME_STATUS_TRANSITION') {
    return 'Chuyển trạng thái suất chiếu không hợp lệ';
  }
  if (err?.status === 401) return 'Phiên đăng nhập đã hết hạn';
  if (err?.status === 403) return 'Bạn không có quyền thực hiện thao tác này';
  if (err?.status === 404) return 'Không tìm thấy suất chiếu';
  return fallback;
}

export default function AdminShowtimesPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [filterCinemaId, setFilterCinemaId] = useState('');
  const [filterDate, setFilterDate] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterFormat, setFilterFormat] = useState('');

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingShowtime, setEditingShowtime] = useState(null);
  const [formMovieId, setFormMovieId] = useState('');
  const [formCinemaId, setFormCinemaId] = useState('');
  const [formScreenId, setFormScreenId] = useState('');
  const [formFormat, setFormFormat] = useState(SHOWTIME_FORMATS.TWO_D);
  const [formStartsAt, setFormStartsAt] = useState('');
  const [formEndsAt, setFormEndsAt] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [saveError, setSaveError] = useState('');

  const [transitionTarget, setTransitionTarget] = useState(null);
  const [statusError, setStatusError] = useState('');

  const filterCinemaIdAttr = useId();
  const filterDateIdAttr = useId();
  const filterStatusIdAttr = useId();
  const filterFormatIdAttr = useId();

  const movieSelectId = useId();
  const cinemaSelectId = useId();
  const screenSelectId = useId();
  const formatSelectId = useId();
  const startsAtId = useId();
  const endsAtId = useId();

  const { data: cinemasResp } = useQuery({
    queryKey: ['admin-cinemas-for-showtimes'],
    queryFn: () => apiFetch('/cinemas?pageSize=100&isActive=true'),
  });
  const allCinemas = cinemasResp?.data ?? [];
  const cinemas =
    user?.role === ROLES.MANAGER
      ? allCinemas.filter((cinema) =>
          (Array.isArray(user.cinemaIds) ? user.cinemaIds : []).includes(cinema.id),
        )
      : allCinemas;

  const { data: moviesResp } = useQuery({
    queryKey: ['admin-movies-for-showtimes'],
    queryFn: () => apiFetch('/movies?page=1&pageSize=100'),
  });
  const movies = moviesResp?.data ?? [];

  const { data: screensResp } = useQuery({
    queryKey: ['admin-screens-for-showtimes', formCinemaId],
    queryFn: () => apiFetch(`/screens?cinemaId=${formCinemaId}&pageSize=100&isActive=true`),
    enabled: Boolean(formCinemaId),
  });
  const screens = screensResp?.data ?? [];

  const cinemaScopeKey = [...(Array.isArray(user?.cinemaIds) ? user.cinemaIds : [])]
    .sort()
    .join(',');

  const {
    data: showtimesResp,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: [
      'admin-showtimes',
      user?.id ?? null,
      user?.role ?? null,
      cinemaScopeKey,
      filterCinemaId,
      filterDate,
      filterStatus,
      filterFormat,
    ],
    queryFn: () => {
      const params = new URLSearchParams();
      if (filterCinemaId) params.set('cinemaId', filterCinemaId);
      if (filterDate) params.set('date', filterDate);
      if (filterStatus) params.set('status', filterStatus);
      if (filterFormat) params.set('format', filterFormat);
      const qs = params.toString();
      return apiFetch(qs ? `/admin/showtimes?${qs}` : '/admin/showtimes');
    },
  });
  const showtimes = showtimesResp?.data ?? [];

  const saveMutation = useMutation({
    mutationFn: async ({ isEdit, id, payload }) => {
      if (isEdit) {
        return apiFetch(`/showtimes/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      }
      return apiFetch('/showtimes', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: (_data, variables) => {
      setDialogOpen(false);
      setEditingShowtime(null);
      setSaveError('');
      setFieldErrors({});
      queryClient.invalidateQueries({ queryKey: ['admin-showtimes'] });
      toast.success(variables.isEdit ? 'Đã cập nhật suất chiếu' : 'Đã thêm suất chiếu mới');
    },
    onError: (err) => {
      setSaveError(getErrorMessage(err, 'Không thể lưu suất chiếu'));
      const serverFieldErrors = err?.details?.fieldErrors;
      if (serverFieldErrors && typeof serverFieldErrors === 'object') {
        const nextFieldErrors = {};
        for (const [field, rawValue] of Object.entries(serverFieldErrors)) {
          if (!SHOWTIME_FORM_FIELDS.has(field)) continue;
          const message = extractFieldErrorMessage(rawValue);
          if (message) {
            nextFieldErrors[field] = message;
          }
        }
        if (Object.keys(nextFieldErrors).length > 0) {
          setFieldErrors(nextFieldErrors);
        }
      }
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }) =>
      apiFetch(`/showtimes/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      setTransitionTarget(null);
      setStatusError('');
      queryClient.invalidateQueries({ queryKey: ['admin-showtimes'] });
      toast.success('Đã cập nhật trạng thái suất chiếu');
    },
    onError: (err) => {
      setTransitionTarget(null);
      setStatusError(getErrorMessage(err, 'Không thể chuyển trạng thái suất chiếu'));
    },
  });

  function openCreate() {
    setEditingShowtime(null);
    setFormMovieId('');
    setFormCinemaId('');
    setFormScreenId('');
    setFormFormat(SHOWTIME_FORMATS.TWO_D);
    setFormStartsAt('');
    setFormEndsAt('');
    setFieldErrors({});
    setSaveError('');
    setDialogOpen(true);
  }

  function openEdit(st) {
    setEditingShowtime(st);
    setFormMovieId(st.movieId);
    setFormCinemaId(st.cinemaId);
    setFormScreenId(st.screenId);
    setFormFormat(st.format);
    setFormStartsAt(isoToDatetimeLocalVn(st.startsAt));
    setFormEndsAt(isoToDatetimeLocalVn(st.endsAt));
    setFieldErrors({});
    setSaveError('');
    setDialogOpen(true);
  }

  function handleFormSubmit(event) {
    event.preventDefault();
    setSaveError('');
    setFieldErrors({});

    const startsAtIso = toIsoVn(formStartsAt);
    const endsAtIso = toIsoVn(formEndsAt);

    if (editingShowtime) {
      const changed = {};
      if (formMovieId !== editingShowtime.movieId) changed.movieId = formMovieId;
      if (formScreenId !== editingShowtime.screenId) changed.screenId = formScreenId;
      if (formFormat !== editingShowtime.format) changed.format = formFormat;
      if (formStartsAt !== isoToDatetimeLocalVn(editingShowtime.startsAt)) {
        changed.startsAt = startsAtIso;
      }
      if (formEndsAt !== isoToDatetimeLocalVn(editingShowtime.endsAt)) {
        changed.endsAt = endsAtIso;
      }

      if (Object.keys(changed).length === 0) {
        setDialogOpen(false);
        return;
      }

      const parsed = updateShowtimeSchema.safeParse(changed);
      if (!parsed.success) {
        const nextErrors = {};
        for (const issue of parsed.error.issues) {
          const key = issue.path[0] ?? 'form';
          if (!nextErrors[key]) nextErrors[key] = issue.message;
        }
        setFieldErrors(nextErrors);
        return;
      }

      saveMutation.mutate({ isEdit: true, id: editingShowtime.id, payload: parsed.data });
      return;
    }

    const parsed = createShowtimeSchema.safeParse({
      movieId: formMovieId,
      screenId: formScreenId,
      format: formFormat,
      startsAt: startsAtIso,
      endsAt: endsAtIso,
    });

    if (!parsed.success) {
      const nextErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] ?? 'form';
        if (!nextErrors[key]) nextErrors[key] = issue.message;
      }
      setFieldErrors(nextErrors);
      return;
    }

    saveMutation.mutate({ isEdit: false, payload: parsed.data });
  }

  const columns = [
    {
      key: 'movieTitle',
      header: 'Phim',
      cell: (st) => <span className="font-medium">{st.movieTitle}</span>,
    },
    {
      key: 'location',
      header: 'Rạp / Phòng',
      cell: (st) => (
        <div>
          <div>{st.cinemaName}</div>
          <div className="text-xs text-muted-foreground">{st.screenName}</div>
        </div>
      ),
    },
    {
      key: 'format',
      header: 'Định dạng',
      accessor: 'format',
    },
    {
      key: 'time',
      header: 'Thời gian',
      cell: (st) => (
        <div>
          <div>{formatDateVN(st.startsAt)}</div>
          <div className="text-xs text-muted-foreground">
            {`${formatTimeVN(st.startsAt)} - ${formatTimeVN(st.endsAt)}`}
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      cell: (st) => (
        <Badge variant={STATUS_VARIANTS[st.status] ?? 'secondary'}>
          {STATUS_LABELS[st.status] ?? st.status}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'right',
      cell: (st) => {
        const nextAction = NEXT_STATUS_ACTION[st.status];
        const isEditable = st.status === SHOWTIME_STATUSES.SCHEDULED;
        return (
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!isEditable}
              aria-label={`Sửa ${st.movieTitle} ${formatTimeVN(st.startsAt)}`}
              onClick={() => openEdit(st)}
            >
              Sửa
            </Button>
            {nextAction && (
              <Button
                type="button"
                size="sm"
                aria-label={`${nextAction.label} ${st.movieTitle}`}
                onClick={() => {
                  setStatusError('');
                  setTransitionTarget({ showtime: st, next: nextAction });
                }}
              >
                {nextAction.label}
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  const listError = isError ? getErrorMessage(error, 'Không thể tải danh sách suất chiếu') : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold tracking-tight">Quản lý suất chiếu</h1>
        <Button type="button" onClick={openCreate}>
          Thêm suất chiếu
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor={filterCinemaIdAttr}>Lọc cụm rạp</Label>
          <select
            id={filterCinemaIdAttr}
            className={SELECT_CLASS}
            value={filterCinemaId}
            onChange={(e) => setFilterCinemaId(e.target.value)}
          >
            <option value="">Tất cả cụm rạp</option>
            {cinemas.map((cinema) => (
              <option key={cinema.id} value={cinema.id}>
                {cinema.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={filterDateIdAttr}>Lọc ngày</Label>
          <Input
            id={filterDateIdAttr}
            type="date"
            value={filterDate}
            onChange={(e) => setFilterDate(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={filterStatusIdAttr}>Lọc trạng thái</Label>
          <select
            id={filterStatusIdAttr}
            className={SELECT_CLASS}
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
          >
            <option value="">Tất cả trạng thái</option>
            {Object.entries(STATUS_LABELS).map(([val, label]) => (
              <option key={val} value={val}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={filterFormatIdAttr}>Lọc định dạng</Label>
          <select
            id={filterFormatIdAttr}
            className={SELECT_CLASS}
            value={filterFormat}
            onChange={(e) => setFilterFormat(e.target.value)}
          >
            <option value="">Tất cả định dạng</option>
            {FORMAT_OPTIONS.map((fmt) => (
              <option key={fmt} value={fmt}>
                {fmt}
              </option>
            ))}
          </select>
        </div>
      </div>

      {statusError && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
        >
          {statusError}
        </div>
      )}

      <DataTable
        columns={columns}
        data={showtimes}
        isLoading={isLoading}
        error={listError}
        onRetry={() => refetch()}
        emptyMessage="Chưa có suất chiếu nào."
        ariaLabel="Danh sách suất chiếu"
      />

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingShowtime ? 'Cập nhật suất chiếu' : 'Thêm suất chiếu mới'}
            </DialogTitle>
            <DialogDescription>
              Chọn phim, phòng chiếu, định dạng và khung giờ chiếu theo giờ Việt Nam (+07:00).
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleFormSubmit} noValidate className="space-y-4">
            {saveError && (
              <div
                role="alert"
                className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
              >
                {saveError}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor={movieSelectId}>Phim</Label>
              <select
                id={movieSelectId}
                className={SELECT_CLASS}
                value={formMovieId}
                aria-invalid={Boolean(fieldErrors.movieId)}
                aria-describedby={fieldErrors.movieId ? movieSelectId + '-error' : undefined}
                onChange={(e) => setFormMovieId(e.target.value)}
              >
                <option value="">-- Chọn phim --</option>
                {movies.map((movie) => (
                  <option key={movie.id} value={movie.id}>
                    {movie.title}
                  </option>
                ))}
              </select>
              {fieldErrors.movieId && (
                <p id={movieSelectId + '-error'} role="alert" className="text-xs text-destructive">
                  {fieldErrors.movieId}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor={cinemaSelectId}>Cụm rạp</Label>
                <select
                  id={cinemaSelectId}
                  className={SELECT_CLASS}
                  value={formCinemaId}
                  onChange={(e) => {
                    setFormCinemaId(e.target.value);
                    setFormScreenId('');
                  }}
                >
                  <option value="">-- Chọn cụm rạp --</option>
                  {cinemas.map((cinema) => (
                    <option key={cinema.id} value={cinema.id}>
                      {cinema.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={screenSelectId}>Phòng chiếu</Label>
                <select
                  id={screenSelectId}
                  className={SELECT_CLASS}
                  value={formScreenId}
                  disabled={!formCinemaId}
                  aria-invalid={Boolean(fieldErrors.screenId)}
                  aria-describedby={fieldErrors.screenId ? screenSelectId + '-error' : undefined}
                  onChange={(e) => setFormScreenId(e.target.value)}
                >
                  <option value="">-- Chọn phòng chiếu --</option>
                  {screens.map((screen) => (
                    <option key={screen.id} value={screen.id}>
                      {screen.name}
                    </option>
                  ))}
                </select>
                {fieldErrors.screenId && (
                  <p
                    id={screenSelectId + '-error'}
                    role="alert"
                    className="text-xs text-destructive"
                  >
                    {fieldErrors.screenId}
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={formatSelectId}>Định dạng</Label>
              <select
                id={formatSelectId}
                className={SELECT_CLASS}
                value={formFormat}
                aria-invalid={Boolean(fieldErrors.format)}
                aria-describedby={fieldErrors.format ? formatSelectId + '-error' : undefined}
                onChange={(e) => setFormFormat(e.target.value)}
              >
                {FORMAT_OPTIONS.map((fmt) => (
                  <option key={fmt} value={fmt}>
                    {fmt}
                  </option>
                ))}
              </select>
              {fieldErrors.format && (
                <p
                  id={formatSelectId + '-error'}
                  role="alert"
                  className="text-xs text-destructive"
                >
                  {fieldErrors.format}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor={startsAtId}>Bắt đầu</Label>
                <Input
                  id={startsAtId}
                  type="datetime-local"
                  value={formStartsAt}
                  aria-invalid={Boolean(fieldErrors.startsAt)}
                  aria-describedby={fieldErrors.startsAt ? startsAtId + '-error' : undefined}
                  onChange={(e) => setFormStartsAt(e.target.value)}
                />
                {fieldErrors.startsAt && (
                  <p
                    id={startsAtId + '-error'}
                    role="alert"
                    className="text-xs text-destructive"
                  >
                    {fieldErrors.startsAt}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={endsAtId}>Kết thúc</Label>
                <Input
                  id={endsAtId}
                  type="datetime-local"
                  value={formEndsAt}
                  aria-invalid={Boolean(fieldErrors.endsAt)}
                  aria-describedby={fieldErrors.endsAt ? endsAtId + '-error' : undefined}
                  onChange={(e) => setFormEndsAt(e.target.value)}
                />
                {fieldErrors.endsAt && (
                  <p id={endsAtId + '-error'} role="alert" className="text-xs text-destructive">
                    {fieldErrors.endsAt}
                  </p>
                )}
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Hủy
              </Button>
              <Button type="submit" disabled={saveMutation.isPending}>
                Lưu
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(transitionTarget)}
        onOpenChange={(open) => {
          if (!open && !statusMutation.isPending) setTransitionTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Xác nhận chuyển trạng thái suất chiếu</AlertDialogTitle>
            <AlertDialogDescription>
              {transitionTarget
                ? `Bạn có chắc muốn chuyển suất chiếu "${transitionTarget.showtime.movieTitle}" sang trạng thái "${STATUS_LABELS[transitionTarget.next.status]}"?`
                : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Hủy</AlertDialogCancel>
            <AlertDialogAction
              disabled={statusMutation.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (transitionTarget && !statusMutation.isPending) {
                  statusMutation.mutate({
                    id: transitionTarget.showtime.id,
                    status: transitionTarget.next.status,
                  });
                }
              }}
            >
              Xác nhận
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
