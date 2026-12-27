import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { Toaster } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROLES, formatVND } from '@cinema/shared';
import AdminCombosPage from '@/pages/admin/AdminCombosPage';
import AdminLayout from '@/layouts/AdminLayout';
import RequireAdmin from '@/components/admin/RequireAdmin';
import { router } from '@/router';
import { apiFetch } from '@/lib/apiClient';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';

vi.mock('@/lib/apiClient', () => ({
  apiFetch: vi.fn(),
  refreshAccessToken: vi.fn(),
  registerAuthHandlers: vi.fn(),
  setInMemoryAccessToken: vi.fn(),
}));

const SAMPLE_COMBOS = [
  {
    id: '00000000-0000-4000-8000-000000000101',
    name: 'Combo Solo',
    slug: 'combo-solo',
    description: '1 bắp + 1 nước',
    price: 65000,
    imageUrl: null,
    isActive: true,
  },
  {
    id: '00000000-0000-4000-8000-000000000102',
    name: 'Combo Couple',
    slug: 'combo-couple',
    description: '1 bắp lớn + 2 nước',
    price: 110000,
    imageUrl: 'https://example.com/combo-couple.jpg',
    isActive: true,
  },
];

function renderCombosPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>
        <AuthProvider skipInitialRefresh>
          <AdminCombosPage />
          <Toaster />
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

function SessionGate({ user, children }) {
  const { user: currentUser, setSession } = useAuth();

  useEffect(() => {
    if (user) {
      setSession(user, 'test-token');
    }
  }, [user, setSession]);

  return !user || currentUser ? children : null;
}

describe('AdminCombosPage', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('loads active combos in DataTable with VND formatted prices and filters by isActive', async () => {
    const user = userEvent.setup();
    apiFetch
      .mockResolvedValueOnce({
        data: SAMPLE_COMBOS,
        pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        data: [{ ...SAMPLE_COMBOS[0], name: 'Combo Đã Ẩn', isActive: false }],
        pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      });

    renderCombosPage();

    expect(screen.getByRole('heading', { name: 'Quản lý combo' })).toBeInTheDocument();
    expect(await screen.findByText('Combo Solo')).toBeInTheDocument();
    expect(screen.getByText('Combo Couple')).toBeInTheDocument();
    expect(screen.getByText(formatVND(65000).replace(/\u00a0/g, ' '))).toBeInTheDocument();
    expect(screen.getByText(formatVND(110000).replace(/\u00a0/g, ' '))).toBeInTheDocument();

    for (const col of ['Tên', 'Slug', 'Giá', 'Trạng thái', 'Thao tác']) {
      expect(screen.getByRole('columnheader', { name: col })).toBeInTheDocument();
    }
    expect(apiFetch).toHaveBeenCalledWith(expect.stringContaining('/combos'));
    expect(apiFetch).toHaveBeenCalledWith(expect.stringContaining('isActive=true'));

    await user.selectOptions(screen.getByLabelText('Trạng thái hiển thị'), 'false');
    expect(await screen.findByText('Combo Đã Ẩn')).toBeInTheDocument();
    expect(apiFetch).toHaveBeenLastCalledWith(expect.stringContaining('isActive=false'));
  });

  it('shows loading state via DataTable and renders empty state when list is empty', async () => {
    let resolveFetch;
    apiFetch.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        }),
    );

    renderCombosPage();

    expect(screen.getByRole('table')).toHaveAttribute('aria-busy', 'true');

    resolveFetch({
      data: [],
      pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
    });

    expect(await screen.findByText('Chưa có combo nào.')).toBeInTheDocument();
    expect(screen.getByRole('table')).not.toHaveAttribute('aria-busy', 'true');
  });

  it('shows error alert with Retry button when GET /combos fails and recovers on retry', async () => {
    const user = userEvent.setup();
    apiFetch
      .mockRejectedValueOnce(new Error('Không thể tải danh sách combo'))
      .mockResolvedValueOnce({
        data: SAMPLE_COMBOS,
        pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
      });

    renderCombosPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Không thể tải danh sách combo');
    expect(screen.queryByText('Chưa có combo nào.')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Combo Solo')).toBeInTheDocument();
  });

  it('validates empty form, blocks non-integer price, and submits valid create payload', async () => {
    const user = userEvent.setup();
    apiFetch
      .mockResolvedValueOnce({
        data: SAMPLE_COMBOS,
        pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        data: {
          id: '00000000-0000-4000-8000-000000000103',
          name: 'Combo Family',
          slug: 'combo-family',
          description: '2 bắp lớn + 4 nước',
          price: 185000,
          imageUrl: null,
          isActive: true,
        },
      })
      .mockResolvedValueOnce({
        data: SAMPLE_COMBOS,
        pagination: { page: 1, pageSize: 20, total: 3, totalPages: 1 },
      });

    renderCombosPage();
    await screen.findByText('Combo Solo');

    await user.click(screen.getByRole('button', { name: 'Thêm combo' }));
    const dialog = await screen.findByRole('dialog');

    // Empty form validation
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText('Tên combo không được rỗng')).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledTimes(1);

    // Non-integer price validation
    await user.type(within(dialog).getByLabelText('Tên'), 'Combo Family');
    await user.type(within(dialog).getByLabelText('Slug'), 'combo-family');
    await user.type(within(dialog).getByLabelText('Giá (VNĐ)'), '185000.5');
    await user.type(within(dialog).getByLabelText('Mô tả'), '2 bắp lớn + 4 nước');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    expect(await within(dialog).findByText('Giá phải là số nguyên VNĐ')).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledTimes(1);

    // Valid integer price submit
    const priceInput = within(dialog).getByLabelText('Giá (VNĐ)');
    await user.clear(priceInput);
    await user.type(priceInput, '185000');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    await waitFor(() => {
      const postCall = apiFetch.mock.calls.find(
        ([url, opts]) => url === '/combos' && opts?.method === 'POST',
      );
      expect(postCall).toBeDefined();
      expect(JSON.parse(postCall[1].body)).toEqual({
        name: 'Combo Family',
        slug: 'combo-family',
        description: '2 bắp lớn + 4 nước',
        price: 185000,
      });
    });
  });

  it('edits combo, toggles isActive, and deletes combo with AlertDialog confirmation', async () => {
    const user = userEvent.setup();
    apiFetch
      .mockResolvedValueOnce({
        data: SAMPLE_COMBOS,
        pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        data: { ...SAMPLE_COMBOS[0], price: 70000, isActive: false },
      })
      .mockResolvedValueOnce({
        data: SAMPLE_COMBOS,
        pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
      })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        data: [SAMPLE_COMBOS[1]],
        pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      });

    renderCombosPage();
    await screen.findByText('Combo Solo');

    // Edit price and toggle isActive
    await user.click(screen.getByRole('button', { name: 'Sửa Combo Solo' }));
    const dialog = await screen.findByRole('dialog');
    const activeToggle = within(dialog).getByLabelText('Trạng thái hoạt động');
    expect(activeToggle).toBeChecked();

    const priceInput = within(dialog).getByLabelText('Giá (VNĐ)');
    await user.clear(priceInput);
    await user.type(priceInput, '70000');
    await user.click(activeToggle);
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    await waitFor(() => {
      const patchCall = apiFetch.mock.calls.find(
        ([url, opts]) => url === `/combos/${SAMPLE_COMBOS[0].id}` && opts?.method === 'PATCH',
      );
      expect(patchCall).toBeDefined();
      expect(JSON.parse(patchCall[1].body)).toEqual({
        price: 70000,
        isActive: false,
      });
    });

    // Cancel delete -> no DELETE call
    await user.click(screen.getByRole('button', { name: 'Xóa Combo Solo' }));
    const cancelDialog = await screen.findByRole('alertdialog');
    await user.click(within(cancelDialog).getByRole('button', { name: 'Hủy' }));
    expect(
      apiFetch.mock.calls.some(([, opts]) => opts?.method === 'DELETE'),
    ).toBe(false);

    // Confirm delete -> DELETE called
    await user.click(screen.getByRole('button', { name: 'Xóa Combo Solo' }));
    const confirmDialog = await screen.findByRole('alertdialog');
    await user.click(within(confirmDialog).getByRole('button', { name: 'Xóa' }));

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith(
        `/combos/${SAMPLE_COMBOS[0].id}`,
        expect.objectContaining({ method: 'DELETE' }),
      );
    });
  });

  it('displays server alerts on 409 SLUG_EXISTS, 409 RESOURCE_IN_USE, and 401/403 errors', async () => {
    const user = userEvent.setup();
    const slugErr = new Error('Slug đã tồn tại');
    slugErr.status = 409;
    slugErr.code = 'SLUG_EXISTS';

    const inUseErr = new Error('Dữ liệu đang được tham chiếu, không thể thực hiện thao tác');
    inUseErr.status = 409;
    inUseErr.code = 'RESOURCE_IN_USE';

    const forbiddenErr = new Error('Bạn không có quyền thực hiện thao tác này');
    forbiddenErr.status = 403;
    forbiddenErr.code = 'FORBIDDEN';

    apiFetch
      .mockResolvedValueOnce({
        data: SAMPLE_COMBOS,
        pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
      })
      .mockRejectedValueOnce(slugErr)
      .mockRejectedValueOnce(forbiddenErr)
      .mockRejectedValueOnce(inUseErr);

    renderCombosPage();
    await screen.findByText('Combo Solo');

    // 409 SLUG_EXISTS on create
    await user.click(screen.getByRole('button', { name: 'Thêm combo' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Tên'), 'Combo Trùng');
    await user.type(within(dialog).getByLabelText('Slug'), 'combo-solo');
    await user.type(within(dialog).getByLabelText('Giá (VNĐ)'), '65000');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Slug đã tồn tại');

    // 403 FORBIDDEN on retry submit
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Bạn không có quyền thực hiện thao tác này',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Hủy' }));

    // 409 RESOURCE_IN_USE on delete
    await user.click(screen.getByRole('button', { name: 'Xóa Combo Solo' }));
    const alertDialog = await screen.findByRole('alertdialog');
    await user.click(within(alertDialog).getByRole('button', { name: 'Xóa' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Dữ liệu đang được tham chiếu, không thể thực hiện thao tác',
    );
  });

  it('displays 401 unauthorized error alert when GET /combos rejects with 401', async () => {
    const unauthErr = new Error('Phiên đăng nhập đã hết hạn');
    unauthErr.status = 401;
    unauthErr.code = 'UNAUTHORIZED';
    apiFetch.mockRejectedValueOnce(unauthErr);

    renderCombosPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Phiên đăng nhập đã hết hạn');
  });

  it('wires /admin/combos with admin-only guard matching masterdata.routes.js and links it in AdminLayout', async () => {
    // AdminLayout must include nav link to /admin/combos
    const { unmount } = render(
      <MemoryRouter initialEntries={['/admin/combos']}>
        <AuthProvider skipInitialRefresh>
          <SessionGate user={{ id: 'u-admin', role: ROLES.ADMIN, email: 'admin@cinevn.local' }}>
            <Routes>
              <Route path="/admin" element={<AdminLayout />}>
                <Route path="combos" element={<div>Trang Combo</div>} />
              </Route>
            </Routes>
          </SessionGate>
        </AuthProvider>
      </MemoryRouter>,
    );

    const nav = screen.getByRole('navigation', { name: 'Điều hướng quản trị' });
    expect(await within(nav).findByRole('link', { name: 'Combo' })).toHaveAttribute('href', '/admin/combos');
    unmount();

    // router.jsx must define /admin/combos child route under /admin
    const rootRoute = router.routes[0];
    const adminRoute = rootRoute.children.find((r) => r.path === 'admin');
    const combosRoute = adminRoute?.children?.find((r) => r.path === 'combos');
    expect(combosRoute).toBeDefined();

    // Non-admin role (manager) is blocked by RequireAdmin (default allowedRoles = [ROLES.ADMIN])
    render(
      <MemoryRouter initialEntries={['/admin/combos']}>
        <AuthProvider skipInitialRefresh>
          <SessionGate user={{ id: 'u-mgr', role: ROLES.MANAGER, email: 'mgr@cinevn.local' }}>
            <Routes>
              <Route path="/login" element={<div>Trang đăng nhập</div>} />
              <Route
                path="/admin/combos"
                element={
                  <RequireAdmin>
                    <div>Trang quản lý combo</div>
                  </RequireAdmin>
                }
              />
            </Routes>
          </SessionGate>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Bạn không có quyền truy cập khu vực quản trị',
    );
  });

  it('uses responsive classes on the status filter to avoid 360px horizontal overflow', async () => {
    apiFetch.mockResolvedValueOnce({
      data: SAMPLE_COMBOS,
      pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
    });

    renderCombosPage();
    const statusSelect = await screen.findByLabelText('Trạng thái hiển thị');
    expect(statusSelect).toHaveClass('w-full');

    const filterWrapper = statusSelect.parentElement;
    const classes = filterWrapper.className.split(/\s+/);
    const hasRigidFlex =
      classes.includes('flex') && classes.includes('items-center') && !classes.includes('flex-wrap');
    expect(hasRigidFlex).toBe(false);
  });

  it('maps 422 VALIDATION_ERROR fieldErrors to combo inputs with aria-invalid and aria-describedby', async () => {
    const user = userEvent.setup();
    const validationErr = new Error('Dữ liệu đầu vào không hợp lệ');
    validationErr.status = 422;
    validationErr.code = 'VALIDATION_ERROR';
    validationErr.details = {
      fieldErrors: {
        slug: ['Slug đã bị hệ thống từ chối'],
      },
    };

    apiFetch
      .mockResolvedValueOnce({
        data: SAMPLE_COMBOS,
        pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
      })
      .mockRejectedValueOnce(validationErr);

    renderCombosPage();
    await screen.findByText('Combo Solo');

    await user.click(screen.getByRole('button', { name: 'Thêm combo' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Tên'), 'Combo Mới');
    await user.type(within(dialog).getByLabelText('Slug'), 'combo-moi');
    await user.type(within(dialog).getByLabelText('Giá (VNĐ)'), '65000');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    const slugError = await within(dialog).findByText('Slug đã bị hệ thống từ chối');
    const slugInput = within(dialog).getByLabelText('Slug');
    expect(slugInput).toHaveAttribute('aria-invalid', 'true');
    expect(slugError.id).toBeTruthy();
    expect((slugInput.getAttribute('aria-describedby') || '').split(/\s+/)).toContain(slugError.id);
  });

  it('disables delete confirmation button in AlertDialog while delete mutation is pending', async () => {
    const user = userEvent.setup();
    let resolveDelete;
    apiFetch
      .mockResolvedValueOnce({
        data: SAMPLE_COMBOS,
        pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
      })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveDelete = resolve;
          }),
      )
      .mockResolvedValueOnce({
        data: [SAMPLE_COMBOS[1]],
        pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      });

    renderCombosPage();
    await screen.findByText('Combo Solo');

    await user.click(screen.getByRole('button', { name: 'Xóa Combo Solo' }));
    const confirmDialog = await screen.findByRole('alertdialog');
    const confirmBtn = within(confirmDialog).getByRole('button', { name: 'Xóa' });
    await user.click(confirmBtn);

    await waitFor(() => {
      expect(confirmBtn).toBeDisabled();
    });

    await act(async () => {
      resolveDelete(null);
    });
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
  });
});
