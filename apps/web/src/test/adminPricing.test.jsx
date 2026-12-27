import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { Toaster } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROLES, formatVND } from '@cinema/shared';
import AdminPricingPage from '@/pages/admin/AdminPricingPage';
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

const SAMPLE_RULES = [
  {
    id: '00000000-0000-4000-8000-000000000201',
    format: '2D',
    dayType: 'weekday',
    basePrice: 75000,
    formatSurcharge: 0,
    vipMultiplier: 1.25,
    coupleMultiplier: 2.1,
  },
  {
    id: '00000000-0000-4000-8000-000000000202',
    format: 'IMAX',
    dayType: 'weekend',
    basePrice: 95000,
    formatSurcharge: 50000,
    vipMultiplier: 1.3,
    coupleMultiplier: 2.2,
  },
];

function vndText(amount) {
  return formatVND(amount).replace(/\u00a0/g, ' ');
}

function renderPricingPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>
        <AuthProvider skipInitialRefresh>
          <AdminPricingPage />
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

describe('AdminPricingPage', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('loads pricing rules in DataTable with VND formatted prices and multipliers', async () => {
    apiFetch.mockResolvedValueOnce({ data: SAMPLE_RULES });

    renderPricingPage();

    expect(screen.getByRole('heading', { name: 'Quản lý bảng giá' })).toBeInTheDocument();
    expect(await screen.findByText('2D')).toBeInTheDocument();
    expect(screen.getByText('IMAX')).toBeInTheDocument();
    expect(screen.getByText('Ngày thường')).toBeInTheDocument();
    expect(screen.getByText('Cuối tuần')).toBeInTheDocument();
    expect(screen.getByText(vndText(75000))).toBeInTheDocument();
    expect(screen.getByText(vndText(0))).toBeInTheDocument();
    expect(screen.getByText(vndText(95000))).toBeInTheDocument();
    expect(screen.getByText(vndText(50000))).toBeInTheDocument();
    expect(screen.getByText('1.25')).toBeInTheDocument();
    expect(screen.getByText('2.1')).toBeInTheDocument();
    expect(screen.getByText('1.3')).toBeInTheDocument();
    expect(screen.getByText('2.2')).toBeInTheDocument();

    for (const col of [
      'Định dạng',
      'Loại ngày',
      'Giá gốc',
      'Phụ thu',
      'Hệ số VIP',
      'Hệ số đôi',
      'Thao tác',
    ]) {
      expect(screen.getByRole('columnheader', { name: col })).toBeInTheDocument();
    }
    expect(apiFetch).toHaveBeenCalledWith('/pricing-rules');
  });

  it('shows loading state via DataTable and renders empty state when list is empty', async () => {
    let resolveFetch;
    apiFetch.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        }),
    );

    renderPricingPage();

    expect(screen.getByRole('table')).toHaveAttribute('aria-busy', 'true');

    resolveFetch({ data: [] });

    expect(await screen.findByText('Chưa có quy tắc giá nào.')).toBeInTheDocument();
    expect(screen.getByRole('table')).not.toHaveAttribute('aria-busy', 'true');
  });

  it('shows error alert with Retry button when GET /pricing-rules fails and recovers on retry', async () => {
    const user = userEvent.setup();
    apiFetch
      .mockRejectedValueOnce(new Error('Không thể tải bảng giá'))
      .mockResolvedValueOnce({ data: SAMPLE_RULES });

    renderPricingPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Không thể tải bảng giá');
    expect(screen.queryByText('Chưa có quy tắc giá nào.')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('IMAX')).toBeInTheDocument();
  });

  it('validates non-integer basePrice and invalid multipliers, then submits valid create payload', async () => {
    const user = userEvent.setup();
    apiFetch
      .mockResolvedValueOnce({ data: SAMPLE_RULES })
      .mockResolvedValueOnce({
        data: {
          id: '00000000-0000-4000-8000-000000000203',
          format: '3D',
          dayType: 'weekday',
          basePrice: 85000,
          formatSurcharge: 20000,
          vipMultiplier: 1.25,
          coupleMultiplier: 2.1,
        },
      })
      .mockResolvedValueOnce({ data: SAMPLE_RULES });

    renderPricingPage();
    await screen.findByText('2D');

    await user.click(screen.getByRole('button', { name: 'Thêm quy tắc giá' }));
    const dialog = await screen.findByRole('dialog');

    await user.selectOptions(within(dialog).getByLabelText('Định dạng'), '3D');
    await user.selectOptions(within(dialog).getByLabelText('Loại ngày'), 'weekday');

    const basePriceInput = within(dialog).getByLabelText('Giá gốc (VNĐ)');
    const surchargeInput = within(dialog).getByLabelText('Phụ thu định dạng (VNĐ)');
    const vipInput = within(dialog).getByLabelText('Hệ số VIP');
    const coupleInput = within(dialog).getByLabelText('Hệ số ghế đôi');

    // Non-integer basePrice
    await user.clear(basePriceInput);
    await user.type(basePriceInput, '85000.5');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText('Giá phải là số nguyên VNĐ')).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledTimes(1);

    // Invalid multipliers (<= 0 and > 2 decimal places)
    await user.clear(basePriceInput);
    await user.type(basePriceInput, '85000');
    await user.clear(vipInput);
    await user.type(vipInput, '0');
    await user.clear(coupleInput);
    await user.type(coupleInput, '2.125');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText('Hệ số phải lớn hơn 0')).toBeInTheDocument();
    expect(await within(dialog).findByText('Hệ số tối đa 2 chữ số thập phân')).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledTimes(1);

    // Valid submit
    await user.clear(surchargeInput);
    await user.type(surchargeInput, '20000');
    await user.clear(vipInput);
    await user.type(vipInput, '1.25');
    await user.clear(coupleInput);
    await user.type(coupleInput, '2.1');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    await waitFor(() => {
      const postCall = apiFetch.mock.calls.find(
        ([url, opts]) => url === '/pricing-rules' && opts?.method === 'POST',
      );
      expect(postCall).toBeDefined();
      expect(JSON.parse(postCall[1].body)).toEqual({
        format: '3D',
        dayType: 'weekday',
        basePrice: 85000,
        formatSurcharge: 20000,
        vipMultiplier: 1.25,
        coupleMultiplier: 2.1,
      });
    });
  });

  it('edits pricing rule with only changed fields and deletes rule with AlertDialog confirmation', async () => {
    const user = userEvent.setup();
    apiFetch
      .mockResolvedValueOnce({ data: SAMPLE_RULES })
      .mockResolvedValueOnce({
        data: { ...SAMPLE_RULES[0], basePrice: 80000, vipMultiplier: 1.35 },
      })
      .mockResolvedValueOnce({ data: SAMPLE_RULES })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ data: [SAMPLE_RULES[1]] });

    renderPricingPage();
    await screen.findByText('2D');

    // Edit basePrice and vipMultiplier only
    await user.click(screen.getByRole('button', { name: 'Sửa 2D Ngày thường' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('Định dạng')).toBeDisabled();
    expect(within(dialog).getByLabelText('Loại ngày')).toBeDisabled();

    const basePriceInput = within(dialog).getByLabelText('Giá gốc (VNĐ)');
    const vipInput = within(dialog).getByLabelText('Hệ số VIP');
    await user.clear(basePriceInput);
    await user.type(basePriceInput, '80000');
    await user.clear(vipInput);
    await user.type(vipInput, '1.35');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    await waitFor(() => {
      const patchCall = apiFetch.mock.calls.find(
        ([url, opts]) => url === `/pricing-rules/${SAMPLE_RULES[0].id}` && opts?.method === 'PATCH',
      );
      expect(patchCall).toBeDefined();
      expect(JSON.parse(patchCall[1].body)).toEqual({
        basePrice: 80000,
        vipMultiplier: 1.35,
      });
    });

    // Cancel delete -> no DELETE call
    await user.click(screen.getByRole('button', { name: 'Xóa 2D Ngày thường' }));
    const cancelDialog = await screen.findByRole('alertdialog');
    await user.click(within(cancelDialog).getByRole('button', { name: 'Hủy' }));
    expect(
      apiFetch.mock.calls.some(([, opts]) => opts?.method === 'DELETE'),
    ).toBe(false);

    // Confirm delete -> DELETE called
    await user.click(screen.getByRole('button', { name: 'Xóa 2D Ngày thường' }));
    const confirmDialog = await screen.findByRole('alertdialog');
    await user.click(within(confirmDialog).getByRole('button', { name: 'Xóa' }));

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith(
        `/pricing-rules/${SAMPLE_RULES[0].id}`,
        expect.objectContaining({ method: 'DELETE' }),
      );
    });
  });

  it('displays server alerts on 409 PRICING_RULE_EXISTS, 403 FORBIDDEN, and 401 UNAUTHORIZED', async () => {
    const user = userEvent.setup();
    const dupErr = new Error('Quy tắc giá cho định dạng và loại ngày này đã tồn tại');
    dupErr.status = 409;
    dupErr.code = 'PRICING_RULE_EXISTS';

    const forbiddenErr = new Error('Bạn không có quyền thực hiện thao tác này');
    forbiddenErr.status = 403;
    forbiddenErr.code = 'FORBIDDEN';

    apiFetch
      .mockResolvedValueOnce({ data: SAMPLE_RULES })
      .mockRejectedValueOnce(dupErr)
      .mockRejectedValueOnce(forbiddenErr);

    const { unmount } = renderPricingPage();
    await screen.findByText('2D');

    await user.click(screen.getByRole('button', { name: 'Thêm quy tắc giá' }));
    const dialog = await screen.findByRole('dialog');
    await user.selectOptions(within(dialog).getByLabelText('Định dạng'), '2D');
    await user.selectOptions(within(dialog).getByLabelText('Loại ngày'), 'weekday');
    await user.clear(within(dialog).getByLabelText('Giá gốc (VNĐ)'));
    await user.type(within(dialog).getByLabelText('Giá gốc (VNĐ)'), '75000');

    // 409 PRICING_RULE_EXISTS -> modal stays open and shows alert
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Quy tắc giá cho định dạng và loại ngày này đã tồn tại',
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    // 403 FORBIDDEN -> modal stays open and shows alert
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Bạn không có quyền thực hiện thao tác này',
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    unmount();

    // 401 UNAUTHORIZED on GET /pricing-rules
    const unauthErr = new Error('Phiên đăng nhập đã hết hạn');
    unauthErr.status = 401;
    unauthErr.code = 'UNAUTHORIZED';
    apiFetch.mockRejectedValueOnce(unauthErr);

    renderPricingPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('Phiên đăng nhập đã hết hạn');
  });

  it('wires /admin/pricing with admin-only guard matching masterdata.routes.js and links it in AdminLayout', async () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/admin/pricing']}>
        <AuthProvider skipInitialRefresh>
          <SessionGate user={{ id: 'u-admin', role: ROLES.ADMIN, email: 'admin@cinevn.local' }}>
            <Routes>
              <Route path="/admin" element={<AdminLayout />}>
                <Route path="pricing" element={<div>Trang Bảng giá</div>} />
              </Route>
            </Routes>
          </SessionGate>
        </AuthProvider>
      </MemoryRouter>,
    );

    const nav = screen.getByRole('navigation', { name: 'Điều hướng quản trị' });
    expect(await within(nav).findByRole('link', { name: 'Bảng giá' })).toHaveAttribute(
      'href',
      '/admin/pricing',
    );
    unmount();

    const rootRoute = router.routes[0];
    const adminRoute = rootRoute.children.find((r) => r.path === 'admin');
    const pricingRoute = adminRoute?.children?.find((r) => r.path === 'pricing');
    expect(pricingRoute).toBeDefined();

    render(
      <MemoryRouter initialEntries={['/admin/pricing']}>
        <AuthProvider skipInitialRefresh>
          <SessionGate user={{ id: 'u-mgr', role: ROLES.MANAGER, email: 'mgr@cinevn.local' }}>
            <Routes>
              <Route path="/login" element={<div>Trang đăng nhập</div>} />
              <Route
                path="/admin/pricing"
                element={
                  <RequireAdmin>
                    <div>Trang quản lý bảng giá</div>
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

  it('defaults format to 2D when creating a pricing rule without changing the format select', async () => {
    const user = userEvent.setup();
    apiFetch
      .mockResolvedValueOnce({ data: [] })
      .mockResolvedValueOnce({
        data: {
          id: '00000000-0000-4000-8000-000000000204',
          format: '2D',
          dayType: 'weekday',
          basePrice: 75000,
          formatSurcharge: 0,
          vipMultiplier: 1.25,
          coupleMultiplier: 2.1,
        },
      })
      .mockResolvedValueOnce({ data: [] });

    renderPricingPage();
    await screen.findByText('Chưa có quy tắc giá nào.');

    await user.click(screen.getByRole('button', { name: 'Thêm quy tắc giá' }));
    const dialog = await screen.findByRole('dialog');

    const basePriceInput = within(dialog).getByLabelText('Giá gốc (VNĐ)');
    await user.clear(basePriceInput);
    await user.type(basePriceInput, '75000');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    await waitFor(() => {
      const postCall = apiFetch.mock.calls.find(
        ([url, opts]) => url === '/pricing-rules' && opts?.method === 'POST',
      );
      expect(postCall).toBeDefined();
      expect(JSON.parse(postCall[1].body)).toEqual(
        expect.objectContaining({
          format: '2D',
          dayType: 'weekday',
          basePrice: 75000,
        }),
      );
    });
  });

  it('maps 422 VALIDATION_ERROR fieldErrors to pricing rule inputs with aria-invalid and aria-describedby', async () => {
    const user = userEvent.setup();
    const validationErr = new Error('Dữ liệu đầu vào không hợp lệ');
    validationErr.status = 422;
    validationErr.code = 'VALIDATION_ERROR';
    validationErr.details = {
      fieldErrors: {
        format: ['Định dạng này tạm ngưng cấu hình giá'],
        basePrice: ['Giá gốc vượt ngưỡng cho phép theo chính sách'],
      },
    };

    apiFetch
      .mockResolvedValueOnce({ data: SAMPLE_RULES })
      .mockRejectedValueOnce(validationErr);

    renderPricingPage();
    await screen.findByText('2D');

    await user.click(screen.getByRole('button', { name: 'Thêm quy tắc giá' }));
    const dialog = await screen.findByRole('dialog');
    const basePriceInput = within(dialog).getByLabelText('Giá gốc (VNĐ)');
    await user.clear(basePriceInput);
    await user.type(basePriceInput, '75000');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    const formatError = await within(dialog).findByText('Định dạng này tạm ngưng cấu hình giá');
    const formatSelect = within(dialog).getByLabelText('Định dạng');
    expect(formatSelect).toHaveAttribute('aria-invalid', 'true');
    expect(formatError.id).toBeTruthy();
    expect((formatSelect.getAttribute('aria-describedby') || '').split(/\s+/)).toContain(
      formatError.id,
    );

    const priceError = await within(dialog).findByText(
      'Giá gốc vượt ngưỡng cho phép theo chính sách',
    );
    expect(basePriceInput).toHaveAttribute('aria-invalid', 'true');
    expect(priceError.id).toBeTruthy();
    expect((basePriceInput.getAttribute('aria-describedby') || '').split(/\s+/)).toContain(
      priceError.id,
    );
  });

  it('disables delete confirmation button in AlertDialog while delete mutation is pending', async () => {
    const user = userEvent.setup();
    let resolveDelete;
    apiFetch
      .mockResolvedValueOnce({ data: SAMPLE_RULES })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveDelete = resolve;
          }),
      )
      .mockResolvedValueOnce({ data: [SAMPLE_RULES[1]] });

    renderPricingPage();
    await screen.findByText('2D');

    await user.click(screen.getByRole('button', { name: 'Xóa 2D Ngày thường' }));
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
