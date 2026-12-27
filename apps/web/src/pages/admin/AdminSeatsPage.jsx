import { SEAT_TYPES, createSeatsSchema, updateSeatSchema } from '@cinema/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useMemo, useState } from 'react';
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
import { Button } from '@/components/ui/button';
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
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch } from '@/lib/apiClient';
import { cn } from '@/lib/utils';

const SELECT_CLASS =
  'h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50';

const SEAT_TYPE_LABELS = {
  [SEAT_TYPES.NORMAL]: 'Thường',
  [SEAT_TYPES.VIP]: 'VIP',
  [SEAT_TYPES.COUPLE]: 'Đôi',
};

const SEAT_TYPE_OPTIONS = [
  { value: SEAT_TYPES.NORMAL, label: 'Ghế thường' },
  { value: SEAT_TYPES.VIP, label: 'Ghế VIP' },
  { value: SEAT_TYPES.COUPLE, label: 'Ghế đôi' },
];

function getErrorMessage(err, fallback) {
  if (err?.message) return err.message;
  if (err?.code === 'SEAT_EXISTS') return 'Ghế đã tồn tại trong phòng chiếu';
  if (err?.code === 'RESOURCE_IN_USE') {
    return 'Dữ liệu đang được tham chiếu, không thể thực hiện thao tác';
  }
  if (err?.status === 401) return 'Phiên đăng nhập đã hết hạn';
  if (err?.status === 403) return 'Bạn không có quyền thực hiện thao tác này';
  return fallback;
}

function getSeatAriaLabel(seat) {
  const typeLabel = SEAT_TYPE_LABELS[seat.seatType] ?? seat.seatType;
  const base = `Ghế ${seat.rowLabel}${seat.colNumber} - ${typeLabel}`;
  return seat.isActive ? base : `${base} (Đã tắt)`;
}

function getSeatButtonClass(seat) {
  if (!seat.isActive) {
    return 'border-dashed border-muted-foreground/40 bg-muted text-muted-foreground hover:border-muted-foreground dark:opacity-60 dark:hover:opacity-80 dark:hover:border-muted-foreground/40';
  }
  if (seat.seatType === SEAT_TYPES.VIP) {
    return 'border-amber-500/60 bg-amber-500/15 text-warning hover:bg-amber-500/25 dark:text-amber-300';
  }
  if (seat.seatType === SEAT_TYPES.COUPLE) {
    return 'border-pink-500/60 bg-pink-500/15 text-pink-700 hover:bg-pink-500/25 hover:text-pink-800 dark:hover:text-pink-300 dark:text-pink-300';
  }
  return 'border-primary/40 bg-primary/10 text-foreground hover:bg-primary/20';
}

const SEAT_FIELD_ALIASES = {
  rowLabel: 'rowLabel',
  'rows.0.rowLabel': 'rowLabel',
  seatCount: 'seatCount',
  'rows.0.seatCount': 'seatCount',
  seatType: 'seatType',
  'rows.0.seatType': 'seatType',
};

function extractFieldErrorMessage(rawValue) {
  const value = Array.isArray(rawValue) ? rawValue[0] : rawValue;
  return typeof value === 'string' && value.trim() ? value.trim() : '';
}

function parseSeatCount(raw) {
  if (raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '')) {
    return Number.NaN;
  }
  return Number(raw);
}

export default function AdminSeatsPage() {
  const queryClient = useQueryClient();
  const [selectedCinemaId, setSelectedCinemaId] = useState('');
  const [selectedScreenId, setSelectedScreenId] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [rowLabel, setRowLabel] = useState('A');
  const [seatCount, setSeatCount] = useState('10');
  const [createSeatType, setCreateSeatType] = useState(SEAT_TYPES.NORMAL);
  const [createFieldErrors, setCreateFieldErrors] = useState({});
  const [createError, setCreateError] = useState('');

  const [editingSeat, setEditingSeat] = useState(null);
  const [editSeatType, setEditSeatType] = useState(SEAT_TYPES.NORMAL);
  const [editIsActive, setEditIsActive] = useState(true);
  const [editError, setEditError] = useState('');

  const [deletingSeat, setDeletingSeat] = useState(null);
  const [deleteError, setDeleteError] = useState('');

  const cinemaSelectId = useId();
  const screenSelectId = useId();
  const rowLabelId = useId();
  const seatCountId = useId();
  const createSeatTypeId = useId();
  const editSeatTypeId = useId();
  const editActiveId = useId();

  const { data: cinemasResp } = useQuery({
    queryKey: ['admin-cinemas-for-seats'],
    queryFn: () => apiFetch('/cinemas?pageSize=100&isActive=true'),
  });
  const cinemas = cinemasResp?.data ?? [];

  const { data: screensResp } = useQuery({
    queryKey: ['admin-screens-for-seats', selectedCinemaId],
    queryFn: () => apiFetch(`/screens?cinemaId=${selectedCinemaId}&pageSize=100&isActive=true`),
    enabled: Boolean(selectedCinemaId),
  });
  const screens = screensResp?.data ?? [];

  const {
    data: seatsResp,
    isLoading: isLoadingSeats,
    isError: isSeatsError,
    error: seatsError,
    refetch: refetchSeats,
  } = useQuery({
    queryKey: ['admin-seats', selectedScreenId],
    queryFn: () => apiFetch(`/screens/${selectedScreenId}/seats`),
    enabled: Boolean(selectedScreenId),
  });

  const seatGrid = useMemo(() => {
    const seats = seatsResp?.data ?? [];
    if (seats.length === 0) {
      return { rows: [], maxCol: 0 };
    }
    let maxCol = 0;
    const grouped = new Map();
    for (const seat of seats) {
      if (seat.colNumber > maxCol) maxCol = seat.colNumber;
      if (!grouped.has(seat.rowLabel)) {
        grouped.set(seat.rowLabel, new Map());
      }
      grouped.get(seat.rowLabel).set(seat.colNumber, seat);
    }
    const rows = Array.from(grouped.entries()).sort(([a], [b]) => a.localeCompare(b));
    return { rows, maxCol };
  }, [seatsResp]);

  const createMutation = useMutation({
    mutationFn: (payload) =>
      apiFetch(`/screens/${selectedScreenId}/seats`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setCreateOpen(false);
      setCreateError('');
      setCreateFieldErrors({});
      queryClient.invalidateQueries({ queryKey: ['admin-seats', selectedScreenId] });
      toast.success('Đã tạo ghế hàng loạt');
    },
    onError: (err) => {
      setCreateError(getErrorMessage(err, 'Không thể tạo ghế'));
      const serverFieldErrors = err?.details?.fieldErrors;
      if (serverFieldErrors && typeof serverFieldErrors === 'object') {
        const nextFieldErrors = {};
        for (const [key, rawValue] of Object.entries(serverFieldErrors)) {
          const field = SEAT_FIELD_ALIASES[key];
          const message = extractFieldErrorMessage(rawValue);
          if (field && message && !nextFieldErrors[field]) {
            nextFieldErrors[field] = message;
          }
        }
        if (Object.keys(nextFieldErrors).length > 0) {
          setCreateFieldErrors(nextFieldErrors);
        }
      }
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ seatId, payload }) =>
      apiFetch(`/seats/${seatId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setEditingSeat(null);
      setEditError('');
      queryClient.invalidateQueries({ queryKey: ['admin-seats', selectedScreenId] });
      toast.success('Đã cập nhật ghế');
    },
    onError: (err) => {
      setEditError(getErrorMessage(err, 'Không thể cập nhật ghế'));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (seatId) =>
      apiFetch(`/seats/${seatId}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      setDeletingSeat(null);
      setEditingSeat(null);
      setDeleteError('');
      queryClient.invalidateQueries({ queryKey: ['admin-seats', selectedScreenId] });
      toast.success('Đã xóa ghế');
    },
    onError: (err) => {
      setDeletingSeat(null);
      setEditingSeat(null);
      setDeleteError(getErrorMessage(err, 'Không thể xóa ghế'));
    },
  });

  function handleCinemaChange(event) {
    setSelectedCinemaId(event.target.value);
    setSelectedScreenId('');
    setDeleteError('');
  }

  function handleScreenChange(event) {
    setSelectedScreenId(event.target.value);
    setDeleteError('');
  }

  function openCreateDialog() {
    setRowLabel('A');
    setSeatCount('10');
    setCreateSeatType(SEAT_TYPES.NORMAL);
    setCreateFieldErrors({});
    setCreateError('');
    setCreateOpen(true);
  }

  function openEditDialog(seat) {
    setEditingSeat(seat);
    setEditSeatType(seat.seatType);
    setEditIsActive(Boolean(seat.isActive));
    setEditError('');
    setDeleteError('');
  }

  function handleCreateSubmit(event) {
    event.preventDefault();
    setCreateError('');
    setCreateFieldErrors({});

    const parsed = createSeatsSchema.safeParse({
      rows: [
        {
          rowLabel: rowLabel.trim(),
          seatCount: parseSeatCount(seatCount),
          seatType: createSeatType,
        },
      ],
    });

    if (!parsed.success) {
      const nextErrors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[2] ?? issue.path[0] ?? 'form';
        if (!nextErrors[field]) {
          nextErrors[field] = issue.message;
        }
      }
      setCreateFieldErrors(nextErrors);
      return;
    }

    createMutation.mutate(parsed.data);
  }

  function handleEditSubmit(event) {
    event.preventDefault();
    if (!editingSeat) return;
    setEditError('');

    const changed = {};
    if (editSeatType !== editingSeat.seatType) {
      changed.seatType = editSeatType;
    }
    if (Boolean(editIsActive) !== Boolean(editingSeat.isActive)) {
      changed.isActive = Boolean(editIsActive);
    }

    if (Object.keys(changed).length === 0) {
      setEditingSeat(null);
      return;
    }

    const parsed = updateSeatSchema.safeParse(changed);
    if (!parsed.success) {
      setEditError(parsed.error.issues[0]?.message || 'Dữ liệu cập nhật không hợp lệ');
      return;
    }

    updateMutation.mutate({ seatId: editingSeat.id, payload: parsed.data });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold tracking-tight">Quản lý sơ đồ ghế</h1>
        <Button type="button" disabled={!selectedScreenId} onClick={openCreateDialog}>
          Tạo ghế hàng loạt
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={cinemaSelectId}>Cụm rạp</Label>
          <select
            id={cinemaSelectId}
            className={SELECT_CLASS}
            value={selectedCinemaId}
            onChange={handleCinemaChange}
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
            value={selectedScreenId}
            disabled={!selectedCinemaId}
            onChange={handleScreenChange}
          >
            <option value="">-- Chọn phòng chiếu --</option>
            {screens.map((screen) => (
              <option key={screen.id} value={screen.id}>
                {screen.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {deleteError && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
        >
          {deleteError}
        </div>
      )}

      {!selectedScreenId ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
          Vui lòng chọn cụm rạp và phòng chiếu để xem sơ đồ ghế.
        </p>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-block size-3.5 rounded border border-primary/40 bg-primary/10"
              />
              Ghế thường
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-block size-3.5 rounded border border-amber-500/60 bg-amber-500/15"
              />
              Ghế VIP
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-block size-3.5 rounded border border-pink-500/60 bg-pink-500/15"
              />
              Ghế đôi
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-block size-3.5 rounded border border-dashed border-muted-foreground/40 bg-muted opacity-60"
              />
              Đã tắt
            </span>
          </div>

          {isSeatsError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
            >
              <span>{getErrorMessage(seatsError, 'Không thể tải sơ đồ ghế')}</span>
              <Button type="button" variant="outline" size="sm" onClick={() => refetchSeats()}>
                Thử lại
              </Button>
            </div>
          )}

          <section
            role="region"
            aria-label="Sơ đồ ghế"
            aria-busy={isLoadingSeats ? 'true' : undefined}
            className="overflow-x-auto rounded-xl border border-border bg-card p-4"
          >
            {isLoadingSeats ? (
              <div className="space-y-3">
                {Array.from({ length: 4 }, (_, idx) => (
                  <Skeleton key={`seat-skeleton-${idx}`} className="h-10 w-full" />
                ))}
              </div>
            ) : !isSeatsError && seatGrid.rows.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Phòng chiếu chưa có ghế nào.
              </p>
            ) : (
              <div className="inline-flex min-w-full flex-col gap-2">
                {seatGrid.rows.map(([label, colsMap]) => (
                  <div key={label} className="flex items-center gap-2">
                    <span className="w-8 shrink-0 text-center text-xs font-semibold text-muted-foreground">
                      {label}
                    </span>
                    <div className="flex items-center gap-2">
                      {Array.from({ length: seatGrid.maxCol }, (_, idx) => {
                        const colNumber = idx + 1;
                        const seat = colsMap.get(colNumber);
                        if (!seat) {
                          return (
                            <span
                              key={`aisle-${label}-${colNumber}`}
                              data-aisle="true"
                              aria-hidden="true"
                              className="inline-block size-10 shrink-0"
                            />
                          );
                        }
                        return (
                          <button
                            key={seat.id}
                            type="button"
                            aria-label={getSeatAriaLabel(seat)}
                            onClick={() => openEditDialog(seat)}
                            className={cn(
                              'inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-md border text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                              getSeatButtonClass(seat),
                            )}
                          >
                            {seat.rowLabel}
                            {seat.colNumber}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tạo ghế hàng loạt</DialogTitle>
            <DialogDescription>
              Nhập nhãn hàng, số lượng ghế và loại ghế để tạo hàng ghế mới.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateSubmit} noValidate className="space-y-4">
            {createError && (
              <div
                role="alert"
                className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
              >
                {createError}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor={rowLabelId}>Nhãn hàng</Label>
              <Input
                id={rowLabelId}
                value={rowLabel}
                aria-invalid={Boolean(createFieldErrors.rowLabel)}
                aria-describedby={createFieldErrors.rowLabel ? rowLabelId + '-error' : undefined}
                onChange={(e) => setRowLabel(e.target.value)}
                placeholder="Ví dụ: A"
              />
              {createFieldErrors.rowLabel && (
                <p id={rowLabelId + '-error'} role="alert" className="text-xs text-destructive">
                  {createFieldErrors.rowLabel}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={seatCountId}>Số ghế</Label>
              <Input
                id={seatCountId}
                type="text"
                inputMode="numeric"
                value={seatCount}
                aria-invalid={Boolean(createFieldErrors.seatCount)}
                aria-describedby={createFieldErrors.seatCount ? seatCountId + '-error' : undefined}
                onChange={(e) => setSeatCount(e.target.value)}
              />
              {createFieldErrors.seatCount && (
                <p id={seatCountId + '-error'} role="alert" className="text-xs text-destructive">
                  {createFieldErrors.seatCount}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={createSeatTypeId}>Loại ghế</Label>
              <select
                id={createSeatTypeId}
                className={SELECT_CLASS}
                value={createSeatType}
                aria-invalid={Boolean(createFieldErrors.seatType)}
                aria-describedby={
                  createFieldErrors.seatType ? createSeatTypeId + '-error' : undefined
                }
                onChange={(e) => setCreateSeatType(e.target.value)}
              >
                {SEAT_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              {createFieldErrors.seatType && (
                <p
                  id={createSeatTypeId + '-error'}
                  role="alert"
                  className="text-xs text-destructive"
                >
                  {createFieldErrors.seatType}
                </p>
              )}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Hủy
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                Lưu
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(editingSeat)}
        onOpenChange={(open) => {
          if (!open) setEditingSeat(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingSeat ? `Cập nhật ghế ${editingSeat.rowLabel}${editingSeat.colNumber}` : ''}
            </DialogTitle>
            <DialogDescription>
              Thay đổi loại ghế, trạng thái hoạt động hoặc xóa ghế khỏi phòng chiếu.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleEditSubmit} noValidate className="space-y-4">
            {editError && (
              <div
                role="alert"
                className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
              >
                {editError}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor={editSeatTypeId}>Loại ghế</Label>
              <select
                id={editSeatTypeId}
                className={SELECT_CLASS}
                value={editSeatType}
                onChange={(e) => setEditSeatType(e.target.value)}
              >
                {SEAT_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <input
                id={editActiveId}
                type="checkbox"
                className="size-4 rounded border border-input accent-primary"
                checked={editIsActive}
                onChange={(e) => setEditIsActive(e.target.checked)}
              />
              <Label htmlFor={editActiveId}>Trạng thái hoạt động</Label>
            </div>

            <DialogFooter className="flex flex-wrap justify-between gap-2 sm:justify-between">
              <Button
                type="button"
                variant="destructive"
                onClick={() => {
                  setDeleteError('');
                  setDeletingSeat(editingSeat);
                }}
              >
                Xóa ghế
              </Button>
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={() => setEditingSeat(null)}>
                  Hủy
                </Button>
                <Button type="submit" disabled={updateMutation.isPending}>
                  Lưu
                </Button>
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(deletingSeat)}
        onOpenChange={(open) => {
          if (!open && !deleteMutation.isPending) setDeletingSeat(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Xác nhận xóa ghế</AlertDialogTitle>
            <AlertDialogDescription>
              Bạn có chắc chắn muốn xóa ghế này? Hành động này không thể hoàn tác.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Hủy</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteMutation.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (deletingSeat && !deleteMutation.isPending) {
                  deleteMutation.mutate(deletingSeat.id);
                }
              }}
            >
              Xóa
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
