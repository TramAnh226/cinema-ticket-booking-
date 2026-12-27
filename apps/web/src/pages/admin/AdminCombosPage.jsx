import { zodResolver } from '@hookform/resolvers/zod';
import { createComboSchema, formatVND, updateComboSchema } from '@cinema/shared';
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
import { apiFetch } from '@/lib/apiClient';

const SELECT_CLASS =
  'h-9 min-w-0 max-w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';

const COMBO_FORM_FIELDS = new Set(['name', 'slug', 'price', 'description']);

function extractFieldErrorMessage(rawValue) {
  const value = Array.isArray(rawValue) ? rawValue[0] : rawValue;
  return typeof value === 'string' && value.trim() ? value.trim() : '';
}

const EMPTY_FORM = {
  name: '',
  slug: '',
  description: '',
  price: '',
  isActive: true,
};

function getErrorMessage(err, fallback) {
  if (err?.message) return err.message;
  if (err?.code === 'SLUG_EXISTS') return 'Slug đã tồn tại';
  if (err?.code === 'RESOURCE_IN_USE') {
    return 'Dữ liệu đang được tham chiếu, không thể thực hiện thao tác';
  }
  if (err?.status === 401) return 'Phiên đăng nhập đã hết hạn';
  if (err?.status === 403) return 'Bạn không có quyền thực hiện thao tác này';
  return fallback;
}

export default function AdminCombosPage() {
  const queryClient = useQueryClient();
  const [isActive, setIsActive] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingCombo, setEditingCombo] = useState(null);
  const [deletingCombo, setDeletingCombo] = useState(null);
  const [saveError, setSaveError] = useState('');
  const [deleteError, setDeleteError] = useState('');

  const filterId = useId();
  const nameId = useId();
  const slugId = useId();
  const priceId = useId();
  const descriptionId = useId();
  const isActiveId = useId();

  const {
    data: combosResp,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['admin-combos', isActive],
    queryFn: () => apiFetch(`/combos?page=1&pageSize=100&isActive=${isActive}`),
  });

  const combos = combosResp?.data ?? [];

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(createComboSchema),
    defaultValues: EMPTY_FORM,
  });

  const saveMutation = useMutation({
    mutationFn: async (values) => {
      if (editingCombo) {
        const changed = {};
        if (values.name !== (editingCombo.name ?? '')) {
          changed.name = values.name;
        }
        if (values.slug !== (editingCombo.slug ?? '')) {
          changed.slug = values.slug;
        }
        if (values.price !== editingCombo.price) {
          changed.price = values.price;
        }
        const nextDescription = values.description ?? null;
        if (nextDescription !== (editingCombo.description ?? null)) {
          changed.description = nextDescription;
        }
        const nextActive = Boolean(values.isActive);
        if (nextActive !== Boolean(editingCombo.isActive)) {
          changed.isActive = nextActive;
        }
        if (Object.keys(changed).length === 0) {
          return null;
        }
        const validated = updateComboSchema.parse(changed);
        return apiFetch(`/combos/${editingCombo.id}`, {
          method: 'PATCH',
          body: JSON.stringify(validated),
        });
      }

      const payload = {
        name: values.name,
        slug: values.slug,
        price: values.price,
        ...(values.description ? { description: values.description } : {}),
      };
      return apiFetch('/combos', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: (res) => {
      setDialogOpen(false);
      setSaveError('');
      if (res !== null) {
        queryClient.invalidateQueries({ queryKey: ['admin-combos'] });
        toast.success(editingCombo ? 'Đã cập nhật combo' : 'Đã thêm combo mới');
      }
    },
    onError: (err) => {
      setSaveError(getErrorMessage(err, 'Không thể lưu combo'));
      const serverFieldErrors = err?.details?.fieldErrors;
      if (serverFieldErrors && typeof serverFieldErrors === 'object') {
        for (const [field, rawValue] of Object.entries(serverFieldErrors)) {
          if (!COMBO_FORM_FIELDS.has(field)) continue;
          const message = extractFieldErrorMessage(rawValue);
          if (message) {
            setError(field, { type: 'server', message });
          }
        }
      }
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (comboId) =>
      apiFetch(`/combos/${comboId}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      setDeletingCombo(null);
      setDeleteError('');
      queryClient.invalidateQueries({ queryKey: ['admin-combos'] });
      toast.success('Đã xóa combo');
    },
    onError: (err) => {
      setDeletingCombo(null);
      setDeleteError(getErrorMessage(err, 'Không thể xóa combo'));
    },
  });

  function openCreate() {
    setEditingCombo(null);
    setSaveError('');
    reset(EMPTY_FORM);
    setDialogOpen(true);
  }

  function openEdit(combo) {
    setEditingCombo(combo);
    setSaveError('');
    reset({
      name: combo.name ?? '',
      slug: combo.slug ?? '',
      description: combo.description ?? '',
      price: combo.price ?? '',
      isActive: Boolean(combo.isActive),
    });
    setDialogOpen(true);
  }

  function onSubmit(values) {
    setSaveError('');
    return saveMutation.mutateAsync(values).catch(() => {});
  }

  const columns = [
    {
      key: 'name',
      header: 'Tên',
      cell: (combo) => <span className="font-medium">{combo.name}</span>,
    },
    {
      key: 'slug',
      header: 'Slug',
      accessor: 'slug',
    },
    {
      key: 'price',
      header: 'Giá',
      cell: (combo) => formatVND(combo.price),
    },
    {
      key: 'isActive',
      header: 'Trạng thái',
      cell: (combo) => (
        <Badge variant={combo.isActive ? 'default' : 'secondary'}>
          {combo.isActive ? 'Hoạt động' : 'Đã ẩn'}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'right',
      cell: (combo) => (
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={`Sửa ${combo.name}`}
            onClick={() => openEdit(combo)}
          >
            Sửa
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            aria-label={`Xóa ${combo.name}`}
            onClick={() => {
              setDeleteError('');
              setDeletingCombo(combo);
            }}
          >
            Xóa
          </Button>
        </div>
      ),
    },
  ];

  const listError = isError
    ? getErrorMessage(error, 'Không thể tải danh sách combo')
    : null;

  return (
    <div className="space-y-6">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold tracking-tight">Quản lý combo</h1>
        <div className="flex w-full min-w-0 flex-wrap items-center gap-3 sm:w-auto">
          <div className="grid w-full gap-1.5 sm:flex sm:w-auto sm:items-center sm:gap-2">
            <Label htmlFor={filterId}>Trạng thái hiển thị</Label>
            <select
              id={filterId}
              className={`${SELECT_CLASS} w-full sm:w-auto`}
              value={String(isActive)}
              onChange={(e) => setIsActive(e.target.value === 'true')}
            >
              <option value="true">Đang hoạt động</option>
              <option value="false">Đã ẩn</option>
            </select>
          </div>
          <Button type="button" onClick={openCreate}>
            Thêm combo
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

      <DataTable
        columns={columns}
        data={combos}
        isLoading={isLoading}
        error={listError}
        onRetry={() => refetch()}
        emptyMessage="Chưa có combo nào."
        ariaLabel="Danh sách combo"
      />

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingCombo ? 'Cập nhật combo' : 'Thêm combo mới'}</DialogTitle>
            <DialogDescription>Nhập thông tin chi tiết của combo bắp nước.</DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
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
              <Input
                id={nameId}
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? nameId + '-error' : undefined}
                {...register('name')}
              />
              {errors.name && (
                <p id={nameId + '-error'} role="alert" className="text-xs text-destructive">
                  {errors.name.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={slugId}>Slug</Label>
              <Input
                id={slugId}
                aria-invalid={Boolean(errors.slug)}
                aria-describedby={errors.slug ? slugId + '-error' : undefined}
                {...register('slug')}
              />
              {errors.slug && (
                <p id={slugId + '-error'} role="alert" className="text-xs text-destructive">
                  {errors.slug.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={priceId}>Giá (VNĐ)</Label>
              <Input
                id={priceId}
                aria-invalid={Boolean(errors.price)}
                aria-describedby={errors.price ? priceId + '-error' : undefined}
                type="text"
                inputMode="numeric"
                {...register('price', {
                  setValueAs: (v) => {
                    if (v === null || v === undefined || (typeof v === 'string' && v.trim() === '')) {
                      return Number.NaN;
                    }
                    return Number(v);
                  },
                })}
              />
              {errors.price && (
                <p id={priceId + '-error'} role="alert" className="text-xs text-destructive">
                  {errors.price.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={descriptionId}>Mô tả</Label>
              <Input
                id={descriptionId}
                aria-invalid={Boolean(errors.description)}
                aria-describedby={errors.description ? descriptionId + '-error' : undefined}
                {...register('description', {
                  setValueAs: (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
                })}
              />
              {errors.description && (
                <p id={descriptionId + '-error'} role="alert" className="text-xs text-destructive">
                  {errors.description.message}
                </p>
              )}
            </div>

            {editingCombo && (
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
        open={Boolean(deletingCombo)}
        onOpenChange={(open) => {
          if (!open && !deleteMutation.isPending) setDeletingCombo(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Xác nhận xóa combo</AlertDialogTitle>
            <AlertDialogDescription>
              Bạn có chắc chắn muốn xóa combo này? Hành động này không thể hoàn tác.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Hủy</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteMutation.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (deletingCombo && !deleteMutation.isPending) {
                  deleteMutation.mutate(deletingCombo.id);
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
