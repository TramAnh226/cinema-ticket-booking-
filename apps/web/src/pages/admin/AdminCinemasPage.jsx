import { zodResolver } from '@hookform/resolvers/zod';
import { createCinemaSchema } from '@cinema/shared';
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

const EMPTY_FORM = {
  name: '',
  slug: '',
  address: '',
  city: '',
  phone: '',
  isActive: true,
};

export default function AdminCinemasPage() {
  const queryClient = useQueryClient();
  const [isActive, setIsActive] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingCinema, setEditingCinema] = useState(null);
  const [deletingCinema, setDeletingCinema] = useState(null);
  const [saveError, setSaveError] = useState('');
  const [deleteError, setDeleteError] = useState('');

  const filterId = useId();
  const nameId = useId();
  const slugId = useId();
  const addressId = useId();
  const cityId = useId();
  const phoneId = useId();
  const isActiveId = useId();

  const {
    data: cinemasResp,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['admin-cinemas', isActive],
    queryFn: () => apiFetch(`/cinemas?page=1&pageSize=100&isActive=${isActive}`),
  });

  const cinemas = cinemasResp?.data ?? [];

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, dirtyFields, isSubmitting },
  } = useForm({
    resolver: zodResolver(createCinemaSchema),
    defaultValues: EMPTY_FORM,
  });

  const saveMutation = useMutation({
    mutationFn: async (values) => {
      if (editingCinema) {
        const changed = {};
        for (const key of Object.keys(dirtyFields)) {
          if (dirtyFields[key]) {
            changed[key] =
              key === 'phone' && !values.phone
                ? null
                : key === 'isActive'
                  ? Boolean(values.isActive)
                  : values[key];
          }
        }
        if (Object.keys(changed).length === 0) {
          return null;
        }
        return apiFetch(`/cinemas/${editingCinema.id}`, {
          method: 'PATCH',
          body: JSON.stringify(changed),
        });
      }

      const payload = {
        name: values.name,
        slug: values.slug,
        address: values.address,
        city: values.city,
        ...(values.phone ? { phone: values.phone } : {}),
      };
      return apiFetch('/cinemas', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: (res) => {
      setDialogOpen(false);
      setSaveError('');
      if (res !== null) {
        queryClient.invalidateQueries({ queryKey: ['admin-cinemas'] });
        toast.success(editingCinema ? 'Đã cập nhật cụm rạp' : 'Đã thêm cụm rạp mới');
      }
    },
    onError: (err) => {
      setSaveError(err?.message || 'Không thể lưu cụm rạp');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (cinemaId) =>
      apiFetch(`/cinemas/${cinemaId}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      setDeletingCinema(null);
      setDeleteError('');
      queryClient.invalidateQueries({ queryKey: ['admin-cinemas'] });
      toast.success('Đã xóa cụm rạp');
    },
    onError: (err) => {
      setDeletingCinema(null);
      setDeleteError(err?.message || 'Không thể xóa cụm rạp');
    },
  });

  function openCreate() {
    setEditingCinema(null);
    setSaveError('');
    reset(EMPTY_FORM);
    setDialogOpen(true);
  }

  function openEdit(cinema) {
    setEditingCinema(cinema);
    setSaveError('');
    reset({
      name: cinema.name ?? '',
      slug: cinema.slug ?? '',
      address: cinema.address ?? '',
      city: cinema.city ?? '',
      phone: cinema.phone ?? '',
      isActive: Boolean(cinema.isActive),
    });
    setDialogOpen(true);
  }

  function onSubmit(values) {
    setSaveError('');
    return saveMutation.mutateAsync(values).catch(() => {});
  }

  return (
    <div className="space-y-6">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold tracking-tight">Quản lý cụm rạp</h1>
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            <Label htmlFor={filterId}>Trạng thái hiển thị</Label>
            <select
              id={filterId}
              className={SELECT_CLASS}
              value={String(isActive)}
              onChange={(e) => setIsActive(e.target.value === 'true')}
            >
              <option value="true">Đang hoạt động</option>
              <option value="false">Đã ẩn</option>
            </select>
          </div>
          <Button type="button" onClick={openCreate}>
            Thêm cụm rạp
          </Button>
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

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Đang tải danh sách cụm rạp...</p>
      ) : isError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive"
        >
          <span>{error?.message || 'Không thể tải danh sách cụm rạp'}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => refetch()}>
            Thử lại
          </Button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[600px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                <th className="whitespace-nowrap px-4 py-3 font-medium">Tên</th>
                <th className="whitespace-nowrap px-4 py-3 font-medium">Thành phố</th>
                <th className="whitespace-nowrap px-4 py-3 font-medium">Địa chỉ</th>
                <th className="whitespace-nowrap px-4 py-3 font-medium">Trạng thái</th>
                <th className="whitespace-nowrap px-4 py-3 text-right font-medium">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {cinemas.map((cinema) => (
                <tr key={cinema.id} className="border-b border-border last:border-b-0">
                  <td className="px-4 py-3 font-medium">{cinema.name}</td>
                  <td className="px-4 py-3">{cinema.city}</td>
                  <td className="px-4 py-3">{cinema.address}</td>
                  <td className="px-4 py-3">
                    <Badge variant={cinema.isActive ? 'default' : 'secondary'}>
                      {cinema.isActive ? 'Hoạt động' : 'Đã ẩn'}
                    </Badge>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`Sửa ${cinema.name}`}
                        onClick={() => openEdit(cinema)}
                      >
                        Sửa
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        aria-label={`Xóa ${cinema.name}`}
                        onClick={() => {
                          setDeleteError('');
                          setDeletingCinema(cinema);
                        }}
                      >
                        Xóa
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
              {cinemas.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-muted-foreground">
                    Chưa có cụm rạp nào.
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
            <DialogTitle>{editingCinema ? 'Cập nhật cụm rạp' : 'Thêm cụm rạp mới'}</DialogTitle>
            <DialogDescription>Nhập thông tin chi tiết của cụm rạp.</DialogDescription>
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

            <div className="space-y-1.5">
              <Label htmlFor={slugId}>Slug</Label>
              <Input id={slugId} {...register('slug')} />
              {errors.slug && <p className="text-xs text-destructive">{errors.slug.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={addressId}>Địa chỉ</Label>
              <Input id={addressId} {...register('address')} />
              {errors.address && (
                <p className="text-xs text-destructive">{errors.address.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={cityId}>Thành phố</Label>
              <Input id={cityId} {...register('city')} />
              {errors.city && <p className="text-xs text-destructive">{errors.city.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={phoneId}>Số điện thoại</Label>
              <Input
                id={phoneId}
                {...register('phone', {
                  setValueAs: (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
                })}
              />
              {errors.phone && <p className="text-xs text-destructive">{errors.phone.message}</p>}
            </div>

            {editingCinema && (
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
        open={Boolean(deletingCinema)}
        onOpenChange={(open) => {
          if (!open) setDeletingCinema(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Xác nhận xóa cụm rạp</AlertDialogTitle>
            <AlertDialogDescription>
              Bạn có chắc chắn muốn xóa cụm rạp này? Hành động này không thể hoàn tác.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Hủy</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (deletingCinema) {
                  deleteMutation.mutate(deletingCinema.id);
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
