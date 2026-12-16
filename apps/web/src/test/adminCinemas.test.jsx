import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { Toaster } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdminCinemasPage from '@/pages/admin/AdminCinemasPage';
import { apiFetch } from '@/lib/apiClient';
import { AuthProvider } from '@/contexts/AuthContext';

vi.mock('@/lib/apiClient', () => ({
  apiFetch: vi.fn(),
  refreshAccessToken: vi.fn(),
  registerAuthHandlers: vi.fn(),
  setInMemoryAccessToken: vi.fn(),
}));

const SAMPLE_CINEMAS = [
  {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'CineVN Quận 1',
    slug: 'cinevn-quan-1',
    address: '123 Lê Lợi',
    city: 'Ho Chi Minh City',
    phone: '0281234567',
    isActive: true,
  },
  {
    id: '00000000-0000-4000-8000-000000000002',
    name: 'CineVN Thủ Đức',
    slug: 'cinevn-thu-duc',
    address: '240 Võ Văn Ngân',
    city: 'Ho Chi Minh City',
    phone: null,
    isActive: true,
  },
];

function renderCinemasPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>
        <AuthProvider skipInitialRefresh>
          <AdminCinemasPage />
          <Toaster />
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe('AdminCinemasPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('loads active cinemas with isActive=true and renders table columns', async () => {
    apiFetch.mockResolvedValueOnce({
      data: SAMPLE_CINEMAS,
      pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
    });

    renderCinemasPage();

    expect(screen.getByRole('heading', { name: 'Quản lý cụm rạp' })).toBeInTheDocument();
    expect(await screen.findByText('CineVN Quận 1')).toBeInTheDocument();
    expect(screen.getByText('CineVN Thủ Đức')).toBeInTheDocument();

    for (const col of ['Tên', 'Thành phố', 'Địa chỉ', 'Trạng thái']) {
      expect(screen.getByRole('columnheader', { name: col })).toBeInTheDocument();
    }

    expect(apiFetch).toHaveBeenCalledWith(expect.stringContaining('isActive=true'));
  });

  it('re-fetches with isActive=false when status filter changes to Đã ẩn', async () => {
    const user = userEvent.setup();
    apiFetch
      .mockResolvedValueOnce({
        data: SAMPLE_CINEMAS,
        pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        data: [{ ...SAMPLE_CINEMAS[0], name: 'Rạp Đã Ẩn', isActive: false }],
        pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      });

    renderCinemasPage();
    await screen.findByText('CineVN Quận 1');

    await user.selectOptions(screen.getByLabelText('Trạng thái hiển thị'), 'false');

    expect(await screen.findByText('Rạp Đã Ẩn')).toBeInTheDocument();
    expect(apiFetch).toHaveBeenLastCalledWith(expect.stringContaining('isActive=false'));
  });

  it('validates empty form and creates cinema on valid submit', async () => {
    const user = userEvent.setup();
    apiFetch
      .mockResolvedValueOnce({
        data: SAMPLE_CINEMAS,
        pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        data: {
          id: '00000000-0000-4000-8000-000000000003',
          name: 'CineVN Hà Nội',
          slug: 'cinevn-ha-noi',
          address: '10 Cầu Giấy',
          city: 'Ha Noi',
          phone: null,
          isActive: true,
        },
      })
      .mockResolvedValueOnce({
        data: SAMPLE_CINEMAS,
        pagination: { page: 1, pageSize: 20, total: 3, totalPages: 1 },
      });

    renderCinemasPage();
    await screen.findByText('CineVN Quận 1');

    await user.click(screen.getByRole('button', { name: 'Thêm cụm rạp' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    expect(await within(dialog).findByText('Tên cụm rạp không được rỗng')).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledTimes(1);

    await user.type(within(dialog).getByLabelText('Tên'), 'CineVN Hà Nội');
    await user.type(within(dialog).getByLabelText('Slug'), 'cinevn-ha-noi');
    await user.type(within(dialog).getByLabelText('Địa chỉ'), '10 Cầu Giấy');
    await user.type(within(dialog).getByLabelText('Thành phố'), 'Ha Noi');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith(
        '/cinemas',
        expect.objectContaining({
          method: 'POST',
          body: expect.stringContaining('"slug":"cinevn-ha-noi"'),
        }),
      );
    });
  });

  it('displays server error message on 409 SLUG_EXISTS', async () => {
    const user = userEvent.setup();
    const err = new Error('Slug đã tồn tại');
    err.status = 409;
    err.code = 'SLUG_EXISTS';

    apiFetch
      .mockResolvedValueOnce({
        data: SAMPLE_CINEMAS,
        pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
      })
      .mockRejectedValueOnce(err);

    renderCinemasPage();
    await screen.findByText('CineVN Quận 1');

    await user.click(screen.getByRole('button', { name: 'Thêm cụm rạp' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Tên'), 'CineVN Trùng');
    await user.type(within(dialog).getByLabelText('Slug'), 'cinevn-quan-1');
    await user.type(within(dialog).getByLabelText('Địa chỉ'), '123 Lê Lợi');
    await user.type(within(dialog).getByLabelText('Thành phố'), 'Ho Chi Minh City');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    expect(await screen.findByText('Slug đã tồn tại')).toBeInTheDocument();
  });

  it('opens edit dialog prefilled and sends PATCH with only changed fields', async () => {
    const user = userEvent.setup();
    apiFetch
      .mockResolvedValueOnce({
        data: SAMPLE_CINEMAS,
        pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        data: { ...SAMPLE_CINEMAS[0], name: 'CineVN Q1 Mới' },
      })
      .mockResolvedValueOnce({
        data: SAMPLE_CINEMAS,
        pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
      });

    renderCinemasPage();
    await screen.findByText('CineVN Quận 1');

    await user.click(screen.getByRole('button', { name: 'Sửa CineVN Quận 1' }));
    const dialog = await screen.findByRole('dialog');
    const nameInput = within(dialog).getByLabelText('Tên');
    expect(nameInput).toHaveValue('CineVN Quận 1');

    await user.clear(nameInput);
    await user.type(nameInput, 'CineVN Q1 Mới');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith(
        `/cinemas/${SAMPLE_CINEMAS[0].id}`,
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({ name: 'CineVN Q1 Mới' }),
        }),
      );
    });
  });

  it('confirms deletion via AlertDialog and shows 409 RESOURCE_IN_USE error', async () => {
    const user = userEvent.setup();
    const inUseErr = new Error('Dữ liệu đang được tham chiếu, không thể thực hiện thao tác');
    inUseErr.status = 409;
    inUseErr.code = 'RESOURCE_IN_USE';

    apiFetch
      .mockResolvedValueOnce({
        data: SAMPLE_CINEMAS,
        pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
      })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        data: SAMPLE_CINEMAS,
        pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      })
      .mockRejectedValueOnce(inUseErr);

    renderCinemasPage();
    await screen.findByText('CineVN Quận 1');

    // Cancel first -> no DELETE call
    await user.click(screen.getByRole('button', { name: 'Xóa CineVN Quận 1' }));
    const alertDialog1 = await screen.findByRole('alertdialog');
    await user.click(within(alertDialog1).getByRole('button', { name: 'Hủy' }));
    expect(apiFetch).toHaveBeenCalledTimes(1);

    // Confirm delete -> DELETE called
    await user.click(screen.getByRole('button', { name: 'Xóa CineVN Quận 1' }));
    const alertDialog2 = await screen.findByRole('alertdialog');
    await user.click(within(alertDialog2).getByRole('button', { name: 'Xóa' }));

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith(
        `/cinemas/${SAMPLE_CINEMAS[0].id}`,
        expect.objectContaining({ method: 'DELETE' }),
      );
    });

    // Second delete fails with 409 RESOURCE_IN_USE
    await user.click(screen.getByRole('button', { name: 'Xóa CineVN Thủ Đức' }));
    const alertDialog3 = await screen.findByRole('alertdialog');
    await user.click(within(alertDialog3).getByRole('button', { name: 'Xóa' }));

    expect(
      await screen.findByText('Dữ liệu đang được tham chiếu, không thể thực hiện thao tác'),
    ).toBeInTheDocument();
  });

  it('allows toggling isActive to false in edit modal and sends PATCH with isActive: false', async () => {
    const user = userEvent.setup();
    apiFetch
      .mockResolvedValueOnce({
        data: SAMPLE_CINEMAS,
        pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        data: { ...SAMPLE_CINEMAS[0], isActive: false },
      })
      .mockResolvedValueOnce({
        data: [SAMPLE_CINEMAS[1]],
        pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      });

    renderCinemasPage();
    await screen.findByText('CineVN Quận 1');

    await user.click(screen.getByRole('button', { name: 'Sửa CineVN Quận 1' }));
    const dialog = await screen.findByRole('dialog');
    const activeToggle = within(dialog).getByLabelText('Trạng thái hoạt động');
    expect(activeToggle).toBeChecked();

    await user.click(activeToggle);
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith(
        `/cinemas/${SAMPLE_CINEMAS[0].id}`,
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({ isActive: false }),
        }),
      );
    });
  });

  it('shows error alert with Retry button when GET /cinemas fails and recovers on retry', async () => {
    const user = userEvent.setup();
    apiFetch
      .mockRejectedValueOnce(new Error('Lỗi tải danh sách cụm rạp'))
      .mockResolvedValueOnce({
        data: SAMPLE_CINEMAS,
        pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
      });

    renderCinemasPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Lỗi tải danh sách cụm rạp');
    expect(screen.queryByText('Chưa có cụm rạp nào.')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('CineVN Quận 1')).toBeInTheDocument();
  });
});
