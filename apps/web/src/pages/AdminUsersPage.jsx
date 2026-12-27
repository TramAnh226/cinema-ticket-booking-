import { zodResolver } from '@hookform/resolvers/zod';
import { adminCreateUserSchema, ROLES } from '@cinema/shared';
import { useCallback, useEffect, useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useInRouterContext } from 'react-router';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
import { useOptionalAuth } from '@/contexts/AuthContext';
import { applyServerFieldErrors } from '@/lib/formFieldErrors';
import {
  assignAdminUserCinemas,
  createAdminUser,
  fetchAdminUsers,
  fetchAvailableCinemas,
  updateAdminUser,
} from '@/lib/adminUsersApi';

const ROLE_OPTIONS = [
  { value: ROLES.CUSTOMER, label: 'Khách hàng' },
  { value: ROLES.STAFF, label: 'Nhân viên rạp' },
  { value: ROLES.MANAGER, label: 'Quản lý rạp' },
  { value: ROLES.ADMIN, label: 'Quản trị viên' },
];

const SELECT_CLASS =
  'h-9 rounded-md border border-input bg-background px-2.5 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function AdminUsersPage({ currentUserOverride, apiOverride }) {
  const auth = useOptionalAuth();
  const inRouter = useInRouterContext();
  const activeUser = currentUserOverride || auth?.user || null;

  const listUsersFn = apiOverride?.fetchAdminUsers || fetchAdminUsers;
  const createUserFn = apiOverride?.createAdminUser || createAdminUser;
  const updateUserFn = apiOverride?.updateAdminUser || updateAdminUser;
  const assignCinemasFn = apiOverride?.assignAdminUserCinemas || assignAdminUserCinemas;
  const loadCinemasFn = apiOverride?.fetchAvailableCinemas || fetchAvailableCinemas;

  const [users, setUsers] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 10, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const [queryText, setQueryText] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  const [cinemas, setCinemas] = useState([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [createError, setCreateError] = useState('');
  const [updatingUserId, setUpdatingUserId] = useState(null);
  const [assignTarget, setAssignTarget] = useState(null);
  const [selectedCinemaIds, setSelectedCinemaIds] = useState([]);
  const [manualCinemaId, setManualCinemaId] = useState('');
  const [assignSaving, setAssignSaving] = useState(false);

  const searchFieldId = useId();
  const roleFilterId = useId();
  const statusFilterId = useId();
  const createNameId = useId();
  const createEmailId = useId();
  const createPhoneId = useId();
  const createPasswordId = useId();
  const createRoleId = useId();
  const manualCinemaInputId = useId();

  const createForm = useForm({
    resolver: zodResolver(adminCreateUserSchema),
    defaultValues: {
      fullName: '',
      email: '',
      phone: '',
      password: '',
      role: ROLES.STAFF,
      isActive: true,
      emailVerified: true,
      cinemaIds: [],
    },
  });

  const loadUsers = useCallback(
    async (isCancelled = () => false) => {
      if (activeUser?.role !== ROLES.ADMIN) return;
      setLoading(true);
      setErrorMsg('');
      try {
        const res = await listUsersFn({
          page,
          pageSize: 10,
          q: queryText,
          role: roleFilter,
          isActive: statusFilter,
        });
        if (isCancelled()) return;
        setUsers(res?.data || []);
        setPagination(res?.pagination || { page: 1, pageSize: 10, total: 0, totalPages: 1 });
      } catch (err) {
        if (isCancelled()) return;
        setErrorMsg(err.message || 'Không thể tải danh sách người dùng');
      } finally {
        if (!isCancelled()) setLoading(false);
      }
    },
    [activeUser?.role, listUsersFn, page, queryText, roleFilter, statusFilter],
  );

  useEffect(() => {
    if (activeUser?.role !== ROLES.ADMIN) return undefined;
    let cancelled = false;
    Promise.resolve().then(() => loadUsers(() => cancelled));
    return () => {
      cancelled = true;
    };
  }, [activeUser?.role, loadUsers]);

  useEffect(() => {
    if (activeUser?.role === ROLES.ADMIN) {
      loadCinemasFn().then(setCinemas);
    }
  }, [activeUser?.role, loadCinemasFn]);

  if (auth?.isInitializing && !currentUserOverride) {
    return (
      <div className="py-12 text-center text-sm text-muted-foreground">Đang tải phiên làm việc...</div>
    );
  }

  if (!activeUser) {
    return (
      <Card className="mx-auto max-w-md">
        <CardHeader>
          <CardTitle>Yêu cầu đăng nhập</CardTitle>
          <CardDescription>Đăng nhập bằng tài khoản Quản trị viên để quản lý người dùng.</CardDescription>
        </CardHeader>
        <CardContent>
          {inRouter && (
            <Button asChild className="w-full">
              <Link to="/login" state={{ from: '/admin/users' }}>
                Đăng nhập
              </Link>
            </Button>
          )}
        </CardContent>
      </Card>
    );
  }

  if (activeUser.role !== ROLES.ADMIN) {
    return (
      <Card className="mx-auto max-w-lg">
        <CardHeader>
          <CardTitle>Không có quyền truy cập</CardTitle>
          <CardDescription>
            Chức năng quản lý người dùng và phân quyền chỉ dành cho Quản trị viên (Admin).
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    setQueryText(searchInput);
  };

  const handleRoleChange = async (targetUser, nextRole) => {
    if (updatingUserId === targetUser.id) return;
    setUpdatingUserId(targetUser.id);
    try {
      const res = await updateUserFn(targetUser.id, { role: nextRole });
      setUsers((prev) => prev.map((u) => (u.id === targetUser.id ? res.data : u)));
      toast.success(`Đã cập nhật vai trò cho ${targetUser.fullName}`);
    } catch (err) {
      toast.error(err.message || 'Không thể cập nhật vai trò');
    } finally {
      setUpdatingUserId((current) => (current === targetUser.id ? null : current));
    }
  };

  const handleToggleActive = async (targetUser) => {
    if (updatingUserId === targetUser.id) return;
    setUpdatingUserId(targetUser.id);
    try {
      const res = await updateUserFn(targetUser.id, { isActive: !targetUser.isActive });
      setUsers((prev) => prev.map((u) => (u.id === targetUser.id ? res.data : u)));
      toast.success(
        res.data.isActive
          ? `Đã mở khóa tài khoản ${targetUser.fullName}`
          : `Đã khóa tài khoản ${targetUser.fullName}`,
      );
    } catch (err) {
      toast.error(err.message || 'Không thể thay đổi trạng thái tài khoản');
    } finally {
      setUpdatingUserId((current) => (current === targetUser.id ? null : current));
    }
  };

  const openAssignDialog = (targetUser) => {
    setAssignTarget(targetUser);
    setSelectedCinemaIds(Array.isArray(targetUser.cinemaIds) ? targetUser.cinemaIds : []);
    setManualCinemaId('');
  };

  const toggleCinemaSelection = (cinemaId) => {
    setSelectedCinemaIds((prev) =>
      prev.includes(cinemaId) ? prev.filter((id) => id !== cinemaId) : [...prev, cinemaId],
    );
  };

  const addManualCinemaId = () => {
    const trimmed = manualCinemaId.trim();
    if (!UUID_RE.test(trimmed)) {
      toast.error('ID cụm rạp phải là UUID hợp lệ');
      return;
    }
    if (!selectedCinemaIds.includes(trimmed)) {
      setSelectedCinemaIds((prev) => [...prev, trimmed]);
    }
    setManualCinemaId('');
  };

  const saveCinemaAssignments = async () => {
    if (!assignTarget) return;
    setAssignSaving(true);
    try {
      const res = await assignCinemasFn(assignTarget.id, selectedCinemaIds);
      setUsers((prev) => prev.map((u) => (u.id === assignTarget.id ? res.data : u)));
      toast.success(`Đã cập nhật phân công rạp cho ${assignTarget.fullName}`);
      setAssignTarget(null);
    } catch (err) {
      toast.error(err.message || 'Không thể gán cụm rạp');
    } finally {
      setAssignSaving(false);
    }
  };

  const handleCreateUser = async (values) => {
    setCreateError('');
    try {
      await createUserFn({
        ...values,
        phone: values.phone ? values.phone : null,
      });
      toast.success('Đã tạo tài khoản người dùng mới');
      createForm.reset();
      setCreateOpen(false);
      if (page !== 1) {
        setPage(1);
      } else {
        await loadUsers();
      }
    } catch (err) {
      applyServerFieldErrors(err, createForm.setError, [
        'fullName',
        'email',
        'phone',
        'password',
        'role',
      ]);
      setCreateError(err.message || 'Không thể tạo tài khoản');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Quản lý Người dùng & Phân quyền</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Tạo tài khoản nhân sự, cập nhật vai trò, khóa/mở khóa và gán cụm rạp cho Staff/Manager.
          </p>
        </div>
        <Button
          onClick={() => {
            setCreateError('');
            setCreateOpen(true);
          }}
        >
          Tạo người dùng
        </Button>
      </div>

      <Card>
        <CardContent className="pt-6">
          <form className="grid gap-3 md:grid-cols-[1fr_auto_auto_auto]" onSubmit={handleSearchSubmit}>
            <div className="grid gap-1">
              <Label htmlFor={searchFieldId} className="sr-only">
                Tìm theo tên hoặc email
              </Label>
              <Input
                id={searchFieldId}
                placeholder="Tìm theo họ tên hoặc email..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </div>

            <div className="grid gap-1">
              <Label htmlFor={roleFilterId} className="sr-only">
                Lọc vai trò
              </Label>
              <select
                id={roleFilterId}
                aria-label="Lọc vai trò"
                className={SELECT_CLASS}
                value={roleFilter}
                onChange={(e) => {
                  setRoleFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">Tất cả vai trò</option>
                {ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid gap-1">
              <Label htmlFor={statusFilterId} className="sr-only">
                Lọc trạng thái
              </Label>
              <select
                id={statusFilterId}
                aria-label="Lọc trạng thái"
                className={SELECT_CLASS}
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">Mọi trạng thái</option>
                <option value="true">Đang hoạt động</option>
                <option value="false">Đã khóa</option>
              </select>
            </div>

            <Button type="submit" variant="outline">
              Tìm kiếm
            </Button>
          </form>
        </CardContent>
      </Card>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {errorMsg}
        </div>
      )}

      <Card>
        <CardContent className="pt-6">
          {loading ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Đang tải danh sách người dùng...
            </p>
          ) : users.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Không tìm thấy người dùng nào phù hợp.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs uppercase text-muted-foreground">
                    <th className="py-3 pr-4">Người dùng</th>
                    <th className="py-3 pr-4">Vai trò</th>
                    <th className="py-3 pr-4">Trạng thái</th>
                    <th className="py-3 pr-4">Cụm rạp</th>
                    <th className="py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {users.map((u) => {
                    const isSelf = u.id === activeUser.id;
                    const isRowUpdating = updatingUserId === u.id;
                    const canAssignCinema = u.role === ROLES.STAFF || u.role === ROLES.MANAGER;
                    return (
                      <tr key={u.id}>
                        <td className="py-3 pr-4">
                          <div className="font-medium text-foreground">{u.fullName}</div>
                          <div className="text-xs text-muted-foreground">{u.email}</div>
                          {u.phone && <div className="text-xs text-muted-foreground">{u.phone}</div>}
                        </td>
                        <td className="py-3 pr-4">
                          <select
                            aria-label={`Vai trò của ${u.fullName}`}
                            className={SELECT_CLASS}
                            value={u.role}
                            disabled={isSelf || isRowUpdating}
                            onChange={(e) => handleRoleChange(u, e.target.value)}
                          >
                            {ROLE_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 pr-4">
                          <Badge variant={u.isActive ? 'secondary' : 'destructive'}>
                            {u.isActive ? 'Hoạt động' : 'Đã khóa'}
                          </Badge>
                        </td>
                        <td className="py-3 pr-4 text-xs text-muted-foreground">
                          {canAssignCinema
                            ? `${u.cinemaIds?.length || 0} cụm rạp`
                            : 'Không áp dụng'}
                        </td>
                        <td className="py-3 text-right">
                          <div className="inline-flex flex-wrap justify-end gap-2">
                            {canAssignCinema && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={isRowUpdating}
                                onClick={() => openAssignDialog(u)}
                              >
                                Gán rạp
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="sm"
                              variant={u.isActive ? 'destructive' : 'outline'}
                              disabled={isSelf || isRowUpdating}
                              onClick={() => handleToggleActive(u)}
                            >
                              {u.isActive ? 'Khóa' : 'Mở khóa'}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {pagination.totalPages > 1 && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4 text-sm">
              <span className="text-muted-foreground">
                Trang {pagination.page} / {pagination.totalPages} ({pagination.total} tài khoản)
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Trước
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={page >= pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Sau
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (!open) setCreateError('');
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tạo tài khoản người dùng</DialogTitle>
            <DialogDescription>
              Tài khoản do Admin tạo được đánh dấu đã xác thực email để đăng nhập ngay.
            </DialogDescription>
          </DialogHeader>

          <form
            className="space-y-3"
            onSubmit={createForm.handleSubmit(handleCreateUser)}
            noValidate
          >
            {createError && (
              <div
                role="alert"
                className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-card-foreground dark:text-destructive"
              >
                {createError}
              </div>
            )}

            <div className="grid gap-1">
              <Label htmlFor={createNameId}>Họ và tên</Label>
              <Input
                id={createNameId}
                aria-invalid={Boolean(createForm.formState.errors.fullName)}
                aria-describedby={
                  createForm.formState.errors.fullName ? `${createNameId}-error` : undefined
                }
                {...createForm.register('fullName')}
              />
              {createForm.formState.errors.fullName && (
                <p id={`${createNameId}-error`} className="text-xs text-destructive">
                  {createForm.formState.errors.fullName.message}
                </p>
              )}
            </div>

            <div className="grid gap-1">
              <Label htmlFor={createEmailId}>Email</Label>
              <Input
                id={createEmailId}
                type="email"
                aria-invalid={Boolean(createForm.formState.errors.email)}
                aria-describedby={
                  createForm.formState.errors.email ? `${createEmailId}-error` : undefined
                }
                {...createForm.register('email')}
              />
              {createForm.formState.errors.email && (
                <p id={`${createEmailId}-error`} className="text-xs text-destructive">
                  {createForm.formState.errors.email.message}
                </p>
              )}
            </div>

            <div className="grid gap-1">
              <Label htmlFor={createPhoneId}>Số điện thoại</Label>
              <Input
                id={createPhoneId}
                type="tel"
                aria-invalid={Boolean(createForm.formState.errors.phone)}
                aria-describedby={
                  createForm.formState.errors.phone ? `${createPhoneId}-error` : undefined
                }
                {...createForm.register('phone', {
                  setValueAs: (value) =>
                    typeof value === 'string' && value.trim() === '' ? null : value,
                })}
              />
              {createForm.formState.errors.phone && (
                <p id={`${createPhoneId}-error`} className="text-xs text-destructive">
                  {createForm.formState.errors.phone.message}
                </p>
              )}
            </div>

            <div className="grid gap-1">
              <Label htmlFor={createPasswordId}>Mật khẩu</Label>
              <Input
                id={createPasswordId}
                type="password"
                aria-invalid={Boolean(createForm.formState.errors.password)}
                aria-describedby={
                  createForm.formState.errors.password ? `${createPasswordId}-error` : undefined
                }
                {...createForm.register('password')}
              />
              {createForm.formState.errors.password && (
                <p id={`${createPasswordId}-error`} className="text-xs text-destructive">
                  {createForm.formState.errors.password.message}
                </p>
              )}
            </div>

            <div className="grid gap-1">
              <Label htmlFor={createRoleId}>Vai trò</Label>
              <select
                id={createRoleId}
                className={SELECT_CLASS}
                aria-invalid={Boolean(createForm.formState.errors.role)}
                aria-describedby={
                  createForm.formState.errors.role ? `${createRoleId}-error` : undefined
                }
                {...createForm.register('role')}
              >
                {ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              {createForm.formState.errors.role && (
                <p id={`${createRoleId}-error`} className="text-xs text-destructive">
                  {createForm.formState.errors.role.message}
                </p>
              )}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Hủy
              </Button>
              <Button type="submit" disabled={createForm.formState.isSubmitting}>
                {createForm.formState.isSubmitting ? 'Đang tạo...' : 'Tạo tài khoản'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(assignTarget)} onOpenChange={(open) => !open && setAssignTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Gán cụm rạp cho {assignTarget?.fullName}</DialogTitle>
            <DialogDescription>
              Phạm vi rạp có hiệu lực ngay cho các yêu cầu tiếp theo của người dùng (hệ thống kiểm
              tra trực tiếp phân công cụm rạp).
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {cinemas.length > 0 ? (
              <div className="max-h-56 space-y-2 overflow-y-auto rounded-lg border border-border p-3">
                {cinemas.map((c) => {
                  const checked = selectedCinemaIds.includes(c.id);
                  return (
                    <label key={c.id} className="flex cursor-pointer items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleCinemaSelection(c.id)}
                      />
                      <span>{c.name}</span>
                    </label>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-2">
                <Label
                  htmlFor={manualCinemaInputId}
                  className="block text-xs font-normal text-muted-foreground"
                >
                  Nhập UUID cụm rạp cần phân công (danh sách cụm rạp tự động hiển thị khi API Rạp được
                  tích hợp):
                </Label>
                <div className="flex gap-2">
                  <Input
                    id={manualCinemaInputId}
                    placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                    value={manualCinemaId}
                    onChange={(e) => setManualCinemaId(e.target.value)}
                  />
                  <Button type="button" variant="outline" onClick={addManualCinemaId}>
                    Thêm
                  </Button>
                </div>
              </div>
            )}

            {selectedCinemaIds.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {selectedCinemaIds.map((cid) => {
                  const cinema = cinemas.find((c) => c.id === cid);
                  return (
                    <Badge key={cid} variant="secondary" className="gap-1">
                      <span>{cinema?.name || cid}</span>
                      <button
                        type="button"
                        aria-label={`Bỏ chọn ${cinema?.name || cid}`}
                        onClick={() => toggleCinemaSelection(cid)}
                        className="ml-1 font-bold hover:text-destructive"
                      >
                        ×
                      </button>
                    </Badge>
                  );
                })}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setAssignTarget(null)}>
              Hủy
            </Button>
            <Button type="button" disabled={assignSaving} onClick={saveCinemaAssignments}>
              {assignSaving ? 'Đang lưu...' : 'Lưu phân công'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
