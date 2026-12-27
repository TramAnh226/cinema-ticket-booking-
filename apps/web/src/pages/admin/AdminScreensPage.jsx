import { zodResolver } from '@hookform/resolvers/zod';
import { createScreenSchema } from '@cinema/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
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
import { apiFetch } from '@/lib/apiClient';

const SELECT_CLASS =
  'h-9 min-w-0 max-w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';

const screenFormSchema = createScreenSchema.pick({ name: true, isActive: true });

export default function AdminScreensPage() {
  const queryClient = useQueryClient();
  const [selectedCinemaId, setSelectedCinemaId] = useState('');
  const [statusFilter, setStatusFilter] = useState('true');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingScreen, setEditingScreen] = useState(null);
  const [deletingScreen, setDeletingScreen] = useState(null);
  const [saveError, setSaveError] = useState('');
  const [deleteError, setDeleteError] = useState('');

  const cinemaSelectId = useId();
  const statusFilterId = useId();
  const nameId = useId();
  const isActiveId = useId();

  const { data: cinemasResp } = useQuery({
    queryKey: ['admin-cinemas-for-screens'],
    queryFn: () => apiFetch('/cinemas?pageSize=100&isActive=true'),
  });
  const cinemas = cinemasResp?.data ?? [];

  const {
    data: screensResp,
    isLoading: isLoadingScreens,
    isError: isScreensError,
    error: screensError,
    refetch: refetchScreens,
  } = useQuery({
    queryKey: ['admin-screens', selectedCinemaId, statusFilter],
    queryFn: () =>
      apiFetch(`/screens?cinemaId=${selectedCinemaId}&pageSize=100&isActive=${statusFilter}`),
    enabled: Boolean(selectedCinemaId),
  });
  const screens = screensResp?.data ?? [];

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(screenFormSchema),
    defaultValues: { name: '', isActive: true },
  });

  const saveMutation = useMutation({
    mutationFn: async (values) => {
      if (editingScreen) {
        const payload = {};
        if (values.name !== editingScreen.name) {
          payload.name = values.name;
        }
        if (Boolean(values.isActive) !== Boolean(editingScreen.isActive)) {
          payload.isActive = Boolean(values.isActive);
        }
        if (Object.keys(payload).length === 0) {
          return null;
        }
        return apiFetch(`/screens/${editingScreen.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      }

      return apiFetch('/screens', {
        method: 'POST',
        body: JSON.stringify({ cinemaId: selectedCinemaId, name: values.name }),
      });
    },
    onSuccess: (res) => {
      setDialogOpen(false);
      setSaveError('');
      if (res !== null) {
        queryClient.invalidateQueries({ queryKey: ['admin-screens', selectedCinemaId] });
        toast.success(editingScreen ? 'Đã cập nhật phòng chiếu' : 'Đã thêm phòng chiếu mới');
      }
    },
    onError: (err) => {
      setSaveError(err?.message || 'Không thể lưu phòng chiếu');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (screenId) =>
      apiFetch(`/screens/${screenId}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      setDeletingScreen(null);
      setDeleteError('');
      queryClient.invalidateQueries({ queryKey: ['admin-screens', selectedCinemaId] });
      toast.success('Đã xóa phòng chiếu');
    },
    onError: (err) => {
      setDeletingScreen(null);
      setDeleteError(err?.message || 'Không thể xóa phòng chiếu');
    },
  });

  function openCreate() {
    setEditingScreen(null);
    setSaveError('');
    reset({ name: '', isActive: true });
    setDialogOpen(true);
  }

  function openEdit(screenItem) {
    setEditingScreen(screenItem);
    setSaveError('');
    reset({ name: screenItem.name ?? '', isActive: Boolean(screenItem.isActive) });
    setDialogOpen(true);
  }

  function onSubmit(values) {
    setSaveError('');
    return saveMutation.mutateAsync(values).catch(() => {});
  }

  return (
    <div className="space-y-6">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold tracking-tight">Quản lý phòng chiếu</h1>
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            <Label htmlFor={cinemaSelectId}>Cụm rạp</Label>
            <select
              id={cinemaSelectId}
              className={SELECT_CLASS}
              value={selectedCinemaId}
              onChange={(e) => {
                setDeleteError('');
                setSelectedCinemaId(e.target.value);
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
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            <Label htmlFor={statusFilterId}>Trạng thái hiển thị</Label>
            <select
              id={statusFilterId}
              className={SELECT_CLASS}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="true">Đang hoạt động</option>
              <option value="false">Đã ẩn</option>
            </select>
          </div>
          {selectedCinemaId && (
            <Button type="button" onClick={openCreate}>
              Thêm phòng chiếu
            </Button>
          )}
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

      {!selectedCinemaId ? (
        <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          Chọn một cụm rạp để xem phòng chiếu
        </p>
      ) : isLoadingScreens ? (
        <p className="text-sm text-muted-foreground">Đang tải danh sách phòng chiếu...</p>
      ) : isScreensError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive"
        >
          <span>{screensError?.message || 'Không thể tải danh sách phòng chiếu'}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => refetchScreens()}>
            Thử lại
          </Button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[440px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                <th className="whitespace-nowrap px-4 py-3 font-medium">Tên</th>
                <th className="whitespace-nowrap px-4 py-3 font-medium">Trạng thái</th>
                <th className="whitespace-nowrap px-4 py-3 text-right font-medium">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {screens.map((screenItem) => (
                <tr key={screenItem.id} className="border-b border-border last:border-b-0">
                  <td className="px-4 py-3 font-medium">{screenItem.name}</td>
                  <td className="px-4 py-3">
                    <Badge variant={screenItem.isActive ? 'default' : 'secondary'}>
                      {screenItem.isActive ? 'Hoạt động' : 'Đã ẩn'}
                    </Badge>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`Sửa ${screenItem.name}`}
                        onClick={() => openEdit(screenItem)}
                      >
                        Sửa
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        aria-label={`Xóa ${screenItem.name}`}
                        onClick={() => {
                          setDeleteError('');
                          setDeletingScreen(screenItem);
                        }}
                      >
                        Xóa
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
              {screens.length === 0 && (
                <tr>
                  <td colSpan={3} className="px-4 py-6 text-center text-muted-foreground">
                    Chưa có phòng chiếu nào.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingScreen ? 'Cập nhật phòng chiếu' : 'Thêm phòng chiếu mới'}
            </DialogTitle>
            <DialogDescription>Nhập tên phòng chiếu.</DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {saveError && (
              <div
                role="alert"
                className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
              >
                {saveError}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor={nameId}>Tên</Label>
              <Input id={nameId} {...register('name')} />
              {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
            </div>

            {editingScreen && (
              <div className="flex items-center gap-2">
                <input
                  id={isActiveId}
                  type="checkbox"
                  className="size-4 rounded border border-input accent-primary"
                  {...register('isActive')}
                />
                <Label htmlFor={isActiveId}>Trạng thái hoạt động</Label>
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Hủy
              </Button>
              <Button type="submit" disabled={isSubmitting || saveMutation.isPending}>
                Lưu
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(deletingScreen)}
        onOpenChange={(open) => {
          if (!open) setDeletingScreen(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Xác nhận xóa phòng chiếu</AlertDialogTitle>
            <AlertDialogDescription>
              Bạn có chắc chắn muốn xóa phòng chiếu này? Hành động này không thể hoàn tác.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Hủy</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (deletingScreen) {
                  deleteMutation.mutate(deletingScreen.id);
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
