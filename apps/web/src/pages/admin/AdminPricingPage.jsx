import { zodResolver } from '@hookform/resolvers/zod';
import {
  SHOWTIME_FORMATS,
  createPricingRuleSchema,
  formatVND,
  updatePricingRuleSchema,
} from '@cinema/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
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
  'h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50';

const DAY_TYPE_LABELS = {
  weekday: 'Ngày thường',
  weekend: 'Cuối tuần',
};

const FORMAT_OPTIONS = Object.values(SHOWTIME_FORMATS);

const EMPTY_FORM = {
  format: SHOWTIME_FORMATS.TWO_D,
  dayType: 'weekday',
  basePrice: '',
  formatSurcharge: 0,
  vipMultiplier: 1.25,
  coupleMultiplier: 2.1,
};

const PRICING_FORM_FIELDS = new Set([
  'format',
  'dayType',
  'basePrice',
  'formatSurcharge',
  'vipMultiplier',
  'coupleMultiplier',
]);

function extractFieldErrorMessage(rawValue) {
  const value = Array.isArray(rawValue) ? rawValue[0] : rawValue;
  return typeof value === 'string' && value.trim() ? value.trim() : '';
}

function parseNumberInput(value) {
  if (
    value === null ||
    value === undefined ||
    (typeof value === 'string' && value.trim() === '')
  ) {
    return Number.NaN;
  }
  return Number(value);
}

function getErrorMessage(err, fallback) {
  if (err?.message) return err.message;
  if (err?.code === 'PRICING_RULE_EXISTS') {
    return 'Quy tắc giá cho định dạng và loại ngày này đã tồn tại';
  }
  if (err?.status === 401) return 'Phiên đăng nhập đã hết hạn';
  if (err?.status === 403) return 'Bạn không có quyền thực hiện thao tác này';
  return fallback;
}

export default function AdminPricingPage() {
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingRule, setEditingRule] = useState(null);
  const [deletingRule, setDeletingRule] = useState(null);
  const [saveError, setSaveError] = useState('');
  const [deleteError, setDeleteError] = useState('');

  const formatId = useId();
  const dayTypeId = useId();
  const basePriceId = useId();
  const formatSurchargeId = useId();
  const vipMultiplierId = useId();
  const coupleMultiplierId = useId();

  const {
    data: rulesResp,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['admin-pricing-rules'],
    queryFn: () => apiFetch('/pricing-rules'),
  });

  const rules = rulesResp?.data ?? [];

  const {
    control,
    register,
    handleSubmit,
    reset,
    setError,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(createPricingRuleSchema),
    defaultValues: EMPTY_FORM,
  });

  const selectedFormat = useWatch({ control, name: 'format' });
  const selectedDayType = useWatch({ control, name: 'dayType' });

  const saveMutation = useMutation({
    mutationFn: async (values) => {
      if (editingRule) {
        const changed = {};
        if (values.basePrice !== editingRule.basePrice) {
          changed.basePrice = values.basePrice;
        }
        if (values.formatSurcharge !== editingRule.formatSurcharge) {
          changed.formatSurcharge = values.formatSurcharge;
        }
        if (values.vipMultiplier !== editingRule.vipMultiplier) {
          changed.vipMultiplier = values.vipMultiplier;
        }
        if (values.coupleMultiplier !== editingRule.coupleMultiplier) {
          changed.coupleMultiplier = values.coupleMultiplier;
        }
        if (Object.keys(changed).length === 0) {
          return null;
        }
        const validated = updatePricingRuleSchema.parse(changed);
        return apiFetch(`/pricing-rules/${editingRule.id}`, {
          method: 'PATCH',
          body: JSON.stringify(validated),
        });
      }

      const payload = {
        format: values.format,
        dayType: values.dayType,
        basePrice: values.basePrice,
        formatSurcharge: values.formatSurcharge,
        vipMultiplier: values.vipMultiplier,
        coupleMultiplier: values.coupleMultiplier,
      };
      return apiFetch('/pricing-rules', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: (res) => {
      setDialogOpen(false);
      setSaveError('');
      if (res !== null) {
        queryClient.invalidateQueries({ queryKey: ['admin-pricing-rules'] });
        toast.success(editingRule ? 'Đã cập nhật quy tắc giá' : 'Đã thêm quy tắc giá mới');
      }
    },
    onError: (err) => {
      setSaveError(getErrorMessage(err, 'Không thể lưu quy tắc giá'));
      const serverFieldErrors = err?.details?.fieldErrors;
      if (serverFieldErrors && typeof serverFieldErrors === 'object') {
        for (const [field, rawValue] of Object.entries(serverFieldErrors)) {
          if (!PRICING_FORM_FIELDS.has(field)) continue;
          const message = extractFieldErrorMessage(rawValue);
          if (message) {
            setError(field, { type: 'server', message });
          }
        }
      }
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (ruleId) =>
      apiFetch(`/pricing-rules/${ruleId}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      setDeletingRule(null);
      setDeleteError('');
      queryClient.invalidateQueries({ queryKey: ['admin-pricing-rules'] });
      toast.success('Đã xóa quy tắc giá');
    },
    onError: (err) => {
      setDeletingRule(null);
      setDeleteError(getErrorMessage(err, 'Không thể xóa quy tắc giá'));
    },
  });

  function openCreate() {
    setEditingRule(null);
    setSaveError('');
    reset(EMPTY_FORM);
    setDialogOpen(true);
  }

  function openEdit(rule) {
    setEditingRule(rule);
    setSaveError('');
    reset({
      format: rule.format,
      dayType: rule.dayType,
      basePrice: rule.basePrice,
      formatSurcharge: rule.formatSurcharge,
      vipMultiplier: rule.vipMultiplier,
      coupleMultiplier: rule.coupleMultiplier,
    });
    setDialogOpen(true);
  }

  function onSubmit(values) {
    setSaveError('');
    return saveMutation.mutateAsync(values).catch(() => {});
  }

  const columns = [
    {
      key: 'format',
      header: 'Định dạng',
      cell: (rule) => <span className="font-medium">{rule.format}</span>,
    },
    {
      key: 'dayType',
      header: 'Loại ngày',
      cell: (rule) => DAY_TYPE_LABELS[rule.dayType] ?? rule.dayType,
    },
    {
      key: 'basePrice',
      header: 'Giá gốc',
      cell: (rule) => formatVND(rule.basePrice),
    },
    {
      key: 'formatSurcharge',
      header: 'Phụ thu',
      cell: (rule) => formatVND(rule.formatSurcharge),
    },
    {
      key: 'vipMultiplier',
      header: 'Hệ số VIP',
      cell: (rule) => String(rule.vipMultiplier),
    },
    {
      key: 'coupleMultiplier',
      header: 'Hệ số đôi',
      cell: (rule) => String(rule.coupleMultiplier),
    },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'right',
      cell: (rule) => {
        const label = `${rule.format} ${DAY_TYPE_LABELS[rule.dayType] ?? rule.dayType}`;
        return (
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={`Sửa ${label}`}
              onClick={() => openEdit(rule)}
            >
              Sửa
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              aria-label={`Xóa ${label}`}
              onClick={() => {
                setDeleteError('');
                setDeletingRule(rule);
              }}
            >
              Xóa
            </Button>
          </div>
        );
      },
    },
  ];

  const listError = isError ? getErrorMessage(error, 'Không thể tải bảng giá') : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold tracking-tight">Quản lý bảng giá</h1>
        <Button type="button" onClick={openCreate}>
          Thêm quy tắc giá
        </Button>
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
        data={rules}
        isLoading={isLoading}
        error={listError}
        onRetry={() => refetch()}
        emptyMessage="Chưa có quy tắc giá nào."
        ariaLabel="Danh sách quy tắc giá"
      />

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingRule ? 'Cập nhật quy tắc giá' : 'Thêm quy tắc giá mới'}
            </DialogTitle>
            <DialogDescription>
              Thiết lập giá gốc, phụ thu định dạng và hệ số theo loại ghế.
            </DialogDescription>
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

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor={formatId}>Định dạng</Label>
                <select
                  id={formatId}
                  className={SELECT_CLASS}
                  value={selectedFormat}
                  disabled={Boolean(editingRule)}
                  aria-invalid={Boolean(errors.format)}
                  aria-describedby={errors.format ? formatId + '-error' : undefined}
                  onChange={(e) => setValue('format', e.target.value, { shouldValidate: true })}
                >
                  {FORMAT_OPTIONS.map((fmt) => (
                    <option key={fmt} value={fmt}>
                      {fmt}
                    </option>
                  ))}
                </select>
                {errors.format && (
                  <p id={formatId + '-error'} role="alert" className="text-xs text-destructive">
                    {errors.format.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={dayTypeId}>Loại ngày</Label>
                <select
                  id={dayTypeId}
                  className={SELECT_CLASS}
                  value={selectedDayType}
                  disabled={Boolean(editingRule)}
                  aria-invalid={Boolean(errors.dayType)}
                  aria-describedby={errors.dayType ? dayTypeId + '-error' : undefined}
                  onChange={(e) => setValue('dayType', e.target.value, { shouldValidate: true })}
                >
                  <option value="weekday">Ngày thường</option>
                  <option value="weekend">Cuối tuần</option>
                </select>
                {errors.dayType && (
                  <p id={dayTypeId + '-error'} role="alert" className="text-xs text-destructive">
                    {errors.dayType.message}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor={basePriceId}>Giá gốc (VNĐ)</Label>
                <Input
                  id={basePriceId}
                  aria-invalid={Boolean(errors.basePrice)}
                  aria-describedby={errors.basePrice ? basePriceId + '-error' : undefined}
                  type="text"
                  inputMode="numeric"
                  {...register('basePrice', { setValueAs: parseNumberInput })}
                />
                {errors.basePrice && (
                  <p id={basePriceId + '-error'} role="alert" className="text-xs text-destructive">
                    {errors.basePrice.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={formatSurchargeId}>Phụ thu định dạng (VNĐ)</Label>
                <Input
                  id={formatSurchargeId}
                  aria-invalid={Boolean(errors.formatSurcharge)}
                  aria-describedby={errors.formatSurcharge ? formatSurchargeId + '-error' : undefined}
                  type="text"
                  inputMode="numeric"
                  {...register('formatSurcharge', { setValueAs: parseNumberInput })}
                />
                {errors.formatSurcharge && (
                  <p id={formatSurchargeId + '-error'} role="alert" className="text-xs text-destructive">
                    {errors.formatSurcharge.message}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor={vipMultiplierId}>Hệ số VIP</Label>
                <Input
                  id={vipMultiplierId}
                  aria-invalid={Boolean(errors.vipMultiplier)}
                  aria-describedby={errors.vipMultiplier ? vipMultiplierId + '-error' : undefined}
                  type="text"
                  inputMode="decimal"
                  {...register('vipMultiplier', { setValueAs: parseNumberInput })}
                />
                {errors.vipMultiplier && (
                  <p id={vipMultiplierId + '-error'} role="alert" className="text-xs text-destructive">
                    {errors.vipMultiplier.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={coupleMultiplierId}>Hệ số ghế đôi</Label>
                <Input
                  id={coupleMultiplierId}
                  aria-invalid={Boolean(errors.coupleMultiplier)}
                  aria-describedby={errors.coupleMultiplier ? coupleMultiplierId + '-error' : undefined}
                  type="text"
                  inputMode="decimal"
                  {...register('coupleMultiplier', { setValueAs: parseNumberInput })}
                />
                {errors.coupleMultiplier && (
                  <p id={coupleMultiplierId + '-error'} role="alert" className="text-xs text-destructive">
                    {errors.coupleMultiplier.message}
                  </p>
                )}
              </div>
            </div>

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
        open={Boolean(deletingRule)}
        onOpenChange={(open) => {
          if (!open && !deleteMutation.isPending) setDeletingRule(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Xác nhận xóa quy tắc giá</AlertDialogTitle>
            <AlertDialogDescription>
              Bạn có chắc chắn muốn xóa quy tắc giá này? Hành động này không thể hoàn tác.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Hủy</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteMutation.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (deletingRule && !deleteMutation.isPending) {
                  deleteMutation.mutate(deletingRule.id);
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
