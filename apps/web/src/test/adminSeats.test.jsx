import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { Toaster } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROLES, SEAT_TYPES } from '@cinema/shared';
import AdminSeatsPage from '@/pages/admin/AdminSeatsPage';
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

const SAMPLE_CINEMAS = [
  {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'Cinema Quận 1',
    slug: 'cinema-quan-1',
    isActive: true,
  },
];

const SAMPLE_SCREENS = [
  {
    id: '00000000-0000-4000-8000-000000000011',
    cinemaId: SAMPLE_CINEMAS[0].id,
    name: 'Phòng 1',
    isActive: true,
  },
];

// Row A has an aisle gap at col 3 (cols 1, 2, 4) and an inactive seat at col 2.
// Row B has a VIP seat and a Couple seat.
const SAMPLE_SEATS = [
  {
    id: '00000000-0000-4000-8000-000000000301',
    screenId: SAMPLE_SCREENS[0].id,
    rowLabel: 'A',
    colNumber: 1,
    seatType: SEAT_TYPES.NORMAL,
    isActive: true,
  },
  {
    id: '00000000-0000-4000-8000-000000000302',
    screenId: SAMPLE_SCREENS[0].id,
    rowLabel: 'A',
    colNumber: 2,
    seatType: SEAT_TYPES.NORMAL,
    isActive: false,
  },
  {
    id: '00000000-0000-4000-8000-000000000304',
    screenId: SAMPLE_SCREENS[0].id,
    rowLabel: 'A',
    colNumber: 4,
    seatType: SEAT_TYPES.NORMAL,
    isActive: true,
  },
  {
    id: '00000000-0000-4000-8000-000000000305',
    screenId: SAMPLE_SCREENS[0].id,
    rowLabel: 'B',
    colNumber: 1,
    seatType: SEAT_TYPES.VIP,
    isActive: true,
  },
  {
    id: '00000000-0000-4000-8000-000000000306',
    screenId: SAMPLE_SCREENS[0].id,
    rowLabel: 'B',
    colNumber: 2,
    seatType: SEAT_TYPES.COUPLE,
    isActive: true,
  },
];

function renderSeatsPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>
        <AuthProvider skipInitialRefresh>
          <AdminSeatsPage />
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

async function selectCinemaAndScreen(user) {
  const cinemaSelect = screen.getByLabelText('Cụm rạp');
  await waitFor(() => {
    expect(within(cinemaSelect).getByRole('option', { name: 'Cinema Quận 1' })).toBeInTheDocument();
  });
  await user.selectOptions(cinemaSelect, SAMPLE_CINEMAS[0].id);

  const screenSelect = screen.getByLabelText('Phòng chiếu');
  await waitFor(() => {
    expect(within(screenSelect).getByRole('option', { name: 'Phòng 1' })).toBeInTheDocument();
  });
  await user.selectOptions(screenSelect, SAMPLE_SCREENS[0].id);
}

describe('AdminSeatsPage', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('prompts before selection, then renders seat grid preserving aisle gaps, original colNumber, and inactive state', async () => {
    const user = userEvent.setup();
    apiFetch
      .mockResolvedValueOnce({ data: SAMPLE_CINEMAS })
      .mockResolvedValueOnce({ data: SAMPLE_SCREENS })
      .mockResolvedValueOnce({ data: SAMPLE_SEATS });

    renderSeatsPage();

    expect(screen.getByRole('heading', { name: 'Quản lý sơ đồ ghế' })).toBeInTheDocument();
    expect(
      screen.getByText('Vui lòng chọn cụm rạp và phòng chiếu để xem sơ đồ ghế.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tạo ghế hàng loạt' })).toBeDisabled();

    await selectCinemaAndScreen(user);

    const gridRegion = await screen.findByRole('region', { name: 'Sơ đồ ghế' });
    expect(await within(gridRegion).findByRole('button', { name: /A1/ })).toBeInTheDocument();
    expect(within(gridRegion).getByRole('button', { name: /A2.*Đã tắt/ })).toBeInTheDocument();
    expect(within(gridRegion).getByRole('button', { name: /A4/ })).toBeInTheDocument();
    expect(within(gridRegion).queryByRole('button', { name: /A3/ })).not.toBeInTheDocument();
    expect(gridRegion.querySelector('[data-aisle="true"]')).toBeInTheDocument();

    expect(within(gridRegion).getByRole('button', { name: /B1.*VIP/ })).toBeInTheDocument();
    expect(within(gridRegion).getByRole('button', { name: /B2.*Đôi/ })).toBeInTheDocument();

    for (const legend of ['Ghế thường', 'Ghế VIP', 'Ghế đôi', 'Đã tắt']) {
      expect(screen.getByText(legend)).toBeInTheDocument();
    }

    expect(apiFetch).toHaveBeenCalledWith(`/screens/${SAMPLE_SCREENS[0].id}/seats`);
  });

  it('shows loading state, empty state when screen has no seats, and error alert with Retry on failure (including 401)', async () => {
    const user = userEvent.setup();
    let resolveSeats;
    apiFetch
      .mockResolvedValueOnce({ data: SAMPLE_CINEMAS })
      .mockResolvedValueOnce({ data: SAMPLE_SCREENS })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSeats = resolve;
          }),
      );

    const { unmount } = renderSeatsPage();
    await selectCinemaAndScreen(user);

    expect(screen.getByRole('region', { name: 'Sơ đồ ghế' })).toHaveAttribute('aria-busy', 'true');

    resolveSeats({ data: [] });
    expect(await screen.findByText('Phòng chiếu chưa có ghế nào.')).toBeInTheDocument();
    unmount();

    // Error + 401 + Retry recovery
    const unauthErr = new Error('Phiên đăng nhập đã hết hạn');
    unauthErr.status = 401;
    unauthErr.code = 'UNAUTHORIZED';
    apiFetch
      .mockResolvedValueOnce({ data: SAMPLE_CINEMAS })
      .mockResolvedValueOnce({ data: SAMPLE_SCREENS })
      .mockRejectedValueOnce(unauthErr)
      .mockResolvedValueOnce({ data: SAMPLE_SEATS });

    renderSeatsPage();
    await selectCinemaAndScreen(user);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Phiên đăng nhập đã hết hạn');
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByRole('button', { name: /A1/ })).toBeInTheDocument();
  });

  it('validates bulk create seats form against createSeatsSchema and submits valid POST payload', async () => {
    const user = userEvent.setup();
    apiFetch
      .mockResolvedValueOnce({ data: SAMPLE_CINEMAS })
      .mockResolvedValueOnce({ data: SAMPLE_SCREENS })
      .mockResolvedValueOnce({ data: SAMPLE_SEATS })
      .mockResolvedValueOnce({ data: [] })
      .mockResolvedValueOnce({ data: SAMPLE_SEATS });

    renderSeatsPage();
    await selectCinemaAndScreen(user);
    await screen.findByRole('button', { name: /A1/ });

    await user.click(screen.getByRole('button', { name: 'Tạo ghế hàng loạt' }));
    const dialog = await screen.findByRole('dialog');

    const rowInput = within(dialog).getByLabelText('Nhãn hàng');
    const countInput = within(dialog).getByLabelText('Số ghế');
    const typeSelect = within(dialog).getByLabelText('Loại ghế');

    // Invalid lowercase rowLabel
    await user.clear(rowInput);
    await user.type(rowInput, 'a1');
    await user.clear(countInput);
    await user.type(countInput, '10');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(
      await within(dialog).findByText('Nhãn hàng ghế chỉ gồm 1 đến 3 chữ cái in hoa'),
    ).toBeInTheDocument();
    expect(apiFetch.mock.calls.some(([, opts]) => opts?.method === 'POST')).toBe(false);

    // Invalid seatCount (> 30)
    await user.clear(rowInput);
    await user.type(rowInput, 'C');
    await user.clear(countInput);
    await user.type(countInput, '31');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText('Số ghế mỗi hàng tối đa 30')).toBeInTheDocument();
    expect(apiFetch.mock.calls.some(([, opts]) => opts?.method === 'POST')).toBe(false);

    // Valid submit
    await user.clear(countInput);
    await user.type(countInput, '8');
    await user.selectOptions(typeSelect, SEAT_TYPES.VIP);
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    await waitFor(() => {
      const postCall = apiFetch.mock.calls.find(
        ([url, opts]) =>
          url === `/screens/${SAMPLE_SCREENS[0].id}/seats` && opts?.method === 'POST',
      );
      expect(postCall).toBeDefined();
      expect(JSON.parse(postCall[1].body)).toEqual({
        rows: [{ rowLabel: 'C', seatCount: 8, seatType: SEAT_TYPES.VIP }],
      });
    });
  });

  it('edits seat type and toggles isActive sending only changed fields to PATCH /seats/:id', async () => {
    const user = userEvent.setup();
    apiFetch
      .mockResolvedValueOnce({ data: SAMPLE_CINEMAS })
      .mockResolvedValueOnce({ data: SAMPLE_SCREENS })
      .mockResolvedValueOnce({ data: SAMPLE_SEATS })
      .mockResolvedValueOnce({
        data: { ...SAMPLE_SEATS[0], seatType: SEAT_TYPES.VIP, isActive: false },
      })
      .mockResolvedValueOnce({ data: SAMPLE_SEATS });

    renderSeatsPage();
    await selectCinemaAndScreen(user);

    await user.click(await screen.findByRole('button', { name: /A1/ }));
    const dialog = await screen.findByRole('dialog');

    const typeSelect = within(dialog).getByLabelText('Loại ghế');
    const activeToggle = within(dialog).getByLabelText('Trạng thái hoạt động');
    expect(typeSelect).toHaveValue(SEAT_TYPES.NORMAL);
    expect(activeToggle).toBeChecked();

    await user.selectOptions(typeSelect, SEAT_TYPES.VIP);
    await user.click(activeToggle);
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    await waitFor(() => {
      const patchCall = apiFetch.mock.calls.find(
        ([url, opts]) => url === `/seats/${SAMPLE_SEATS[0].id}` && opts?.method === 'PATCH',
      );
      expect(patchCall).toBeDefined();
      expect(JSON.parse(patchCall[1].body)).toEqual({
        seatType: SEAT_TYPES.VIP,
        isActive: false,
      });
    });
  });

  it('deletes seat only after AlertDialog confirmation', async () => {
    const user = userEvent.setup();
    apiFetch
      .mockResolvedValueOnce({ data: SAMPLE_CINEMAS })
      .mockResolvedValueOnce({ data: SAMPLE_SCREENS })
      .mockResolvedValueOnce({ data: SAMPLE_SEATS })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ data: SAMPLE_SEATS.slice(1) });

    renderSeatsPage();
    await selectCinemaAndScreen(user);

    // Open edit dialog for A1 -> click Xóa ghế -> Cancel
    await user.click(await screen.findByRole('button', { name: /A1/ }));
    const editDialog = await screen.findByRole('dialog');
    await user.click(within(editDialog).getByRole('button', { name: 'Xóa ghế' }));

    const cancelAlert = await screen.findByRole('alertdialog');
    await user.click(within(cancelAlert).getByRole('button', { name: 'Hủy' }));
    expect(apiFetch.mock.calls.some(([, opts]) => opts?.method === 'DELETE')).toBe(false);

    // Confirm delete
    await user.click(within(editDialog).getByRole('button', { name: 'Xóa ghế' }));
    const confirmAlert = await screen.findByRole('alertdialog');
    await user.click(within(confirmAlert).getByRole('button', { name: 'Xóa' }));

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith(
        `/seats/${SAMPLE_SEATS[0].id}`,
        expect.objectContaining({ method: 'DELETE' }),
      );
    });
  });

  it('displays server alerts on 409 SEAT_EXISTS, 403 FORBIDDEN, and 409 RESOURCE_IN_USE', async () => {
    const user = userEvent.setup();
    const existsErr = new Error('Ghế đã tồn tại trong phòng chiếu');
    existsErr.status = 409;
    existsErr.code = 'SEAT_EXISTS';

    const forbiddenErr = new Error('Bạn không có quyền thực hiện thao tác này');
    forbiddenErr.status = 403;
    forbiddenErr.code = 'FORBIDDEN';

    const inUseErr = new Error('Dữ liệu đang được tham chiếu, không thể thực hiện thao tác');
    inUseErr.status = 409;
    inUseErr.code = 'RESOURCE_IN_USE';

    apiFetch
      .mockResolvedValueOnce({ data: SAMPLE_CINEMAS })
      .mockResolvedValueOnce({ data: SAMPLE_SCREENS })
      .mockResolvedValueOnce({ data: SAMPLE_SEATS })
      .mockRejectedValueOnce(existsErr)
      .mockRejectedValueOnce(forbiddenErr)
      .mockRejectedValueOnce(inUseErr);

    renderSeatsPage();
    await selectCinemaAndScreen(user);
    await screen.findByRole('button', { name: /A1/ });

    // 409 SEAT_EXISTS on bulk create -> modal stays open
    await user.click(screen.getByRole('button', { name: 'Tạo ghế hàng loạt' }));
    const createDialog = await screen.findByRole('dialog');
    await user.clear(within(createDialog).getByLabelText('Nhãn hàng'));
    await user.type(within(createDialog).getByLabelText('Nhãn hàng'), 'A');
    await user.clear(within(createDialog).getByLabelText('Số ghế'));
    await user.type(within(createDialog).getByLabelText('Số ghế'), '4');
    await user.click(within(createDialog).getByRole('button', { name: 'Lưu' }));

    expect(await within(createDialog).findByRole('alert')).toHaveTextContent(
      'Ghế đã tồn tại trong phòng chiếu',
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    // 403 FORBIDDEN on retry -> modal stays open
    await user.click(within(createDialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(createDialog).findByRole('alert')).toHaveTextContent(
      'Bạn không có quyền thực hiện thao tác này',
    );
    await user.click(within(createDialog).getByRole('button', { name: 'Hủy' }));

    // 409 RESOURCE_IN_USE on delete
    await user.click(screen.getByRole('button', { name: /A1/ }));
    const editDialog = await screen.findByRole('dialog');
    await user.click(within(editDialog).getByRole('button', { name: 'Xóa ghế' }));
    const confirmAlert = await screen.findByRole('alertdialog');
    await user.click(within(confirmAlert).getByRole('button', { name: 'Xóa' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Dữ liệu đang được tham chiếu, không thể thực hiện thao tác',
    );
  });

  it('wires /admin/seats with admin-only guard matching masterdata.routes.js and links it in AdminLayout', async () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/admin/seats']}>
        <AuthProvider skipInitialRefresh>
          <SessionGate user={{ id: 'u-admin', role: ROLES.ADMIN, email: 'admin@cinevn.local' }}>
            <Routes>
              <Route path="/admin" element={<AdminLayout />}>
                <Route path="seats" element={<div>Trang Sơ đồ ghế</div>} />
              </Route>
            </Routes>
          </SessionGate>
        </AuthProvider>
      </MemoryRouter>,
    );

    const nav = screen.getByRole('navigation', { name: 'Điều hướng quản trị' });
    expect(await within(nav).findByRole('link', { name: 'Sơ đồ ghế' })).toHaveAttribute(
      'href',
      '/admin/seats',
    );
    unmount();

    const rootRoute = router.routes[0];
    const adminRoute = rootRoute.children.find((r) => r.path === 'admin');
    const seatsRoute = adminRoute?.children?.find((r) => r.path === 'seats');
    expect(seatsRoute).toBeDefined();

    render(
      <MemoryRouter initialEntries={['/admin/seats']}>
        <AuthProvider skipInitialRefresh>
          <SessionGate user={{ id: 'u-mgr', role: ROLES.MANAGER, email: 'mgr@cinevn.local' }}>
            <Routes>
              <Route path="/login" element={<div>Trang đăng nhập</div>} />
              <Route
                path="/admin/seats"
                element={
                  <RequireAdmin>
                    <div>Trang quản lý sơ đồ ghế</div>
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

  it('maps 422 VALIDATION_ERROR fieldErrors to bulk create seat inputs with aria-invalid and aria-describedby', async () => {
    const user = userEvent.setup();
    const validationErr = new Error('Dữ liệu đầu vào không hợp lệ');
    validationErr.status = 422;
    validationErr.code = 'VALIDATION_ERROR';
    validationErr.details = {
      fieldErrors: {
        'rows.0.rowLabel': ['Nhãn hàng đã bị khóa cấu hình'],
      },
    };

    apiFetch
      .mockResolvedValueOnce({ data: SAMPLE_CINEMAS })
      .mockResolvedValueOnce({ data: SAMPLE_SCREENS })
      .mockResolvedValueOnce({ data: SAMPLE_SEATS })
      .mockRejectedValueOnce(validationErr);

    renderSeatsPage();
    await selectCinemaAndScreen(user);
    await screen.findByRole('button', { name: /A1/ });

    await user.click(screen.getByRole('button', { name: 'Tạo ghế hàng loạt' }));
    const dialog = await screen.findByRole('dialog');
    const rowInput = within(dialog).getByLabelText('Nhãn hàng');
    const countInput = within(dialog).getByLabelText('Số ghế');
    await user.clear(rowInput);
    await user.type(rowInput, 'C');
    await user.clear(countInput);
    await user.type(countInput, '8');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    const rowError = await within(dialog).findByText('Nhãn hàng đã bị khóa cấu hình');
    expect(rowInput).toHaveAttribute('aria-invalid', 'true');
    expect(rowError.id).toBeTruthy();
    expect((rowInput.getAttribute('aria-describedby') || '').split(/\s+/)).toContain(rowError.id);
  });

  it('disables delete confirmation button in AlertDialog while delete mutation is pending', async () => {
    const user = userEvent.setup();
    let resolveDelete;
    apiFetch
      .mockResolvedValueOnce({ data: SAMPLE_CINEMAS })
      .mockResolvedValueOnce({ data: SAMPLE_SCREENS })
      .mockResolvedValueOnce({ data: SAMPLE_SEATS })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveDelete = resolve;
          }),
      )
      .mockResolvedValueOnce({ data: SAMPLE_SEATS.slice(1) });

    renderSeatsPage();
    await selectCinemaAndScreen(user);

    await user.click(await screen.findByRole('button', { name: /A1/ }));
    const editDialog = await screen.findByRole('dialog');
    await user.click(within(editDialog).getByRole('button', { name: 'Xóa ghế' }));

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
