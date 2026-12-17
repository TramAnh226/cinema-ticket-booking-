import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { Toaster } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdminScreensPage from '@/pages/admin/AdminScreensPage';
import { apiFetch } from '@/lib/apiClient';
import { AuthProvider } from '@/contexts/AuthContext';

vi.mock('@/lib/apiClient', () => ({
  apiFetch: vi.fn(),
  refreshAccessToken: vi.fn(),
  registerAuthHandlers: vi.fn(),
  setInMemoryAccessToken: vi.fn(),
}));

const CINEMA_ID = '00000000-0000-4000-8000-000000000001';
const SCREEN_ID = '00000000-0000-4000-8000-000000000010';

const SAMPLE_CINEMAS = [
  { id: CINEMA_ID, name: 'CineVN Quận 1', slug: 'cinevn-quan-1', city: 'HCM', address: '123' },
];
const SAMPLE_SCREENS = [{ id: SCREEN_ID, cinemaId: CINEMA_ID, name: 'Screen 1', isActive: true }];

function renderScreensPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>
        <AuthProvider skipInitialRefresh>
          <AdminScreensPage />
          <Toaster />
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe('AdminScreensPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows prompt before selecting a cinema and loads screens after selecting one', async () => {
    const user = userEvent.setup();
    apiFetch
      .mockResolvedValueOnce({
        data: SAMPLE_CINEMAS,
        pagination: { page: 1, pageSize: 100, total: 1, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        data: SAMPLE_SCREENS,
        pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      });

    renderScreensPage();

    expect(screen.getByRole('heading', { name: 'Quản lý phòng chiếu' })).toBeInTheDocument();
    expect(screen.getByText('Chọn một cụm rạp để xem phòng chiếu')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'CineVN Quận 1' })).toBeInTheDocument();
    });
    expect(apiFetch).not.toHaveBeenCalledWith(expect.stringContaining('/screens'));

    await user.selectOptions(screen.getByLabelText('Cụm rạp'), CINEMA_ID);

    expect(await screen.findByText('Screen 1')).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledWith(expect.stringContaining(`/screens?cinemaId=${CINEMA_ID}`));
  });

  it('validates empty name, creates screen and shows 409 NAME_EXISTS error', async () => {
    const user = userEvent.setup();
    const dupErr = new Error('Tên phòng chiếu đã tồn tại');
    dupErr.status = 409;
    dupErr.code = 'NAME_EXISTS';

    apiFetch
      .mockResolvedValueOnce({
        data: SAMPLE_CINEMAS,
        pagination: { page: 1, pageSize: 100, total: 1, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        data: SAMPLE_SCREENS,
        pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        data: { id: '00000000-0000-4000-8000-000000000011', cinemaId: CINEMA_ID, name: 'Screen 2', isActive: true },
      })
      .mockResolvedValueOnce({
        data: SAMPLE_SCREENS,
        pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
      })
      .mockRejectedValueOnce(dupErr);

    renderScreensPage();
    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'CineVN Quận 1' })).toBeInTheDocument();
    });
    await user.selectOptions(screen.getByLabelText('Cụm rạp'), CINEMA_ID);
    await screen.findByText('Screen 1');

    // Empty name validation
    await user.click(screen.getByRole('button', { name: 'Thêm phòng chiếu' }));
    const dialog1 = await screen.findByRole('dialog');
    await user.click(within(dialog1).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog1).findByText('Tên phòng chiếu không được rỗng')).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledTimes(2);

    // Valid submit
    await user.type(within(dialog1).getByLabelText('Tên'), 'Screen 2');
    await user.click(within(dialog1).getByRole('button', { name: 'Lưu' }));

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith(
        '/screens',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ cinemaId: CINEMA_ID, name: 'Screen 2' }),
        }),
      );
    });

    // Duplicate 409 NAME_EXISTS
    await user.click(screen.getByRole('button', { name: 'Thêm phòng chiếu' }));
    const dialog2 = await screen.findByRole('dialog');
    await user.type(within(dialog2).getByLabelText('Tên'), 'Screen 1');
    await user.click(within(dialog2).getByRole('button', { name: 'Lưu' }));

    expect(await screen.findByText('Tên phòng chiếu đã tồn tại')).toBeInTheDocument();
  });

  it('updates screen name via PATCH and deletes screen via AlertDialog', async () => {
    const user = userEvent.setup();
    apiFetch
      .mockResolvedValueOnce({
        data: SAMPLE_CINEMAS,
        pagination: { page: 1, pageSize: 100, total: 1, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        data: SAMPLE_SCREENS,
        pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        data: { ...SAMPLE_SCREENS[0], name: 'Screen 1 VIP' },
      })
      .mockResolvedValueOnce({
        data: SAMPLE_SCREENS,
        pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        data: [],
        pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
      });

    renderScreensPage();
    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'CineVN Quận 1' })).toBeInTheDocument();
    });
    await user.selectOptions(screen.getByLabelText('Cụm rạp'), CINEMA_ID);
    await screen.findByText('Screen 1');

    // Edit
    await user.click(screen.getByRole('button', { name: 'Sửa Screen 1' }));
    const dialog = await screen.findByRole('dialog');
    const nameInput = within(dialog).getByLabelText('Tên');
    await user.clear(nameInput);
    await user.type(nameInput, 'Screen 1 VIP');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith(
        `/screens/${SCREEN_ID}`,
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({ name: 'Screen 1 VIP' }),
        }),
      );
    });

    // Delete
    await user.click(screen.getByRole('button', { name: 'Xóa Screen 1' }));
    const alertDialog = await screen.findByRole('alertdialog');
    await user.click(within(alertDialog).getByRole('button', { name: 'Xóa' }));

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith(
        `/screens/${SCREEN_ID}`,
        expect.objectContaining({ method: 'DELETE' }),
      );
    });
  });

  it('filters hidden screens with isActive=false when status filter changes to Đã ẩn', async () => {
    const user = userEvent.setup();
    apiFetch
      .mockResolvedValueOnce({
        data: SAMPLE_CINEMAS,
        pagination: { page: 1, pageSize: 100, total: 1, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        data: SAMPLE_SCREENS,
        pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        data: [{ id: '00000000-0000-4000-8000-000000000012', cinemaId: CINEMA_ID, name: 'Screen Ẩn', isActive: false }],
        pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      });

    renderScreensPage();
    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'CineVN Quận 1' })).toBeInTheDocument();
    });
    await user.selectOptions(screen.getByLabelText('Cụm rạp'), CINEMA_ID);
    await screen.findByText('Screen 1');

    await user.selectOptions(screen.getByLabelText('Trạng thái hiển thị'), 'false');

    expect(await screen.findByText('Screen Ẩn')).toBeInTheDocument();
    expect(apiFetch).toHaveBeenLastCalledWith(expect.stringContaining('isActive=false'));
  });

  it('shows error alert with Retry button when GET /screens fails and recovers on retry', async () => {
    const user = userEvent.setup();
    apiFetch
      .mockResolvedValueOnce({
        data: SAMPLE_CINEMAS,
        pagination: { page: 1, pageSize: 100, total: 1, totalPages: 1 },
      })
      .mockRejectedValueOnce(new Error('Lỗi tải danh sách phòng chiếu'))
      .mockResolvedValueOnce({
        data: SAMPLE_SCREENS,
        pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      });

    renderScreensPage();
    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'CineVN Quận 1' })).toBeInTheDocument();
    });
    await user.selectOptions(screen.getByLabelText('Cụm rạp'), CINEMA_ID);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Lỗi tải danh sách phòng chiếu');
    expect(screen.queryByText('Chưa có phòng chiếu nào.')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Screen 1')).toBeInTheDocument();
  });

  it('only renders Đang hoạt động and Đã ẩn filter options and always passes isActive in GET /screens', async () => {
    const user = userEvent.setup();
    apiFetch
      .mockResolvedValueOnce({
        data: SAMPLE_CINEMAS,
        pagination: { page: 1, pageSize: 100, total: 1, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        data: SAMPLE_SCREENS,
        pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        data: [
          {
            id: '00000000-0000-4000-8000-000000000012',
            cinemaId: CINEMA_ID,
            name: 'Screen Ẩn',
            isActive: false,
          },
        ],
        pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      });

    renderScreensPage();
    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'CineVN Quận 1' })).toBeInTheDocument();
    });
    await user.selectOptions(screen.getByLabelText('Cụm rạp'), CINEMA_ID);
    await screen.findByText('Screen 1');

    const statusSelect = screen.getByLabelText('Trạng thái hiển thị');
    const options = within(statusSelect).getAllByRole('option');
    expect(options.map((opt) => opt.textContent)).toEqual(['Đang hoạt động', 'Đã ẩn']);
    expect(options.map((opt) => opt.value)).toEqual(['true', 'false']);
    expect(within(statusSelect).queryByRole('option', { name: 'Tất cả' })).not.toBeInTheDocument();

    await user.selectOptions(statusSelect, 'false');
    expect(await screen.findByText('Screen Ẩn')).toBeInTheDocument();

    const screenCalls = apiFetch.mock.calls
      .map(([url]) => url)
      .filter((url) => typeof url === 'string' && url.includes('/screens'));
    expect(screenCalls).toHaveLength(2);
    for (const url of screenCalls) {
      expect(url).toMatch(/isActive=(true|false)/);
    }
  });

  it('allows disabling isActive in edit modal and sends PATCH with only isActive: false', async () => {
    const user = userEvent.setup();
    apiFetch
      .mockResolvedValueOnce({
        data: SAMPLE_CINEMAS,
        pagination: { page: 1, pageSize: 100, total: 1, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        data: SAMPLE_SCREENS,
        pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        data: { ...SAMPLE_SCREENS[0], isActive: false },
      })
      .mockResolvedValueOnce({
        data: [],
        pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
      });

    renderScreensPage();
    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'CineVN Quận 1' })).toBeInTheDocument();
    });
    await user.selectOptions(screen.getByLabelText('Cụm rạp'), CINEMA_ID);
    await screen.findByText('Screen 1');

    await user.click(screen.getByRole('button', { name: 'Sửa Screen 1' }));
    const dialog = await screen.findByRole('dialog');
    const activeCheckbox = within(dialog).getByLabelText('Trạng thái hoạt động');
    expect(activeCheckbox).toBeChecked();

    await user.click(activeCheckbox);
    expect(activeCheckbox).not.toBeChecked();
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith(
        `/screens/${SCREEN_ID}`,
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({ isActive: false }),
        }),
      );
    });
  });

  it('allows re-enabling a hidden screen in edit modal and sends PATCH with only isActive: true', async () => {
    const user = userEvent.setup();
    const hiddenScreenId = '00000000-0000-4000-8000-000000000012';
    const hiddenScreen = {
      id: hiddenScreenId,
      cinemaId: CINEMA_ID,
      name: 'Screen Ẩn',
      isActive: false,
    };

    apiFetch
      .mockResolvedValueOnce({
        data: SAMPLE_CINEMAS,
        pagination: { page: 1, pageSize: 100, total: 1, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        data: SAMPLE_SCREENS,
        pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        data: [hiddenScreen],
        pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        data: { ...hiddenScreen, isActive: true },
      })
      .mockResolvedValueOnce({
        data: [],
        pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
      });

    renderScreensPage();
    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'CineVN Quận 1' })).toBeInTheDocument();
    });
    await user.selectOptions(screen.getByLabelText('Cụm rạp'), CINEMA_ID);
    await screen.findByText('Screen 1');

    await user.selectOptions(screen.getByLabelText('Trạng thái hiển thị'), 'false');
    await screen.findByText('Screen Ẩn');

    await user.click(screen.getByRole('button', { name: 'Sửa Screen Ẩn' }));
    const dialog = await screen.findByRole('dialog');
    const activeCheckbox = within(dialog).getByLabelText('Trạng thái hoạt động');
    expect(activeCheckbox).not.toBeChecked();

    await user.click(activeCheckbox);
    expect(activeCheckbox).toBeChecked();
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith(
        `/screens/${hiddenScreenId}`,
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({ isActive: true }),
        }),
      );
    });
  });

  it('sends both name and isActive in PATCH when both fields change without extra keys', async () => {
    const user = userEvent.setup();
    apiFetch
      .mockResolvedValueOnce({
        data: SAMPLE_CINEMAS,
        pagination: { page: 1, pageSize: 100, total: 1, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        data: SAMPLE_SCREENS,
        pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        data: { ...SAMPLE_SCREENS[0], name: 'Screen 1 Deluxe', isActive: false },
      })
      .mockResolvedValueOnce({
        data: [],
        pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
      });

    renderScreensPage();
    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'CineVN Quận 1' })).toBeInTheDocument();
    });
    await user.selectOptions(screen.getByLabelText('Cụm rạp'), CINEMA_ID);
    await screen.findByText('Screen 1');

    await user.click(screen.getByRole('button', { name: 'Sửa Screen 1' }));
    const dialog = await screen.findByRole('dialog');
    const nameInput = within(dialog).getByLabelText('Tên');
    await user.clear(nameInput);
    await user.type(nameInput, 'Screen 1 Deluxe');
    await user.click(within(dialog).getByLabelText('Trạng thái hoạt động'));
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    await waitFor(() => {
      const patchCall = apiFetch.mock.calls.find(
        ([url, opts]) => url === `/screens/${SCREEN_ID}` && opts?.method === 'PATCH',
      );
      expect(patchCall).toBeDefined();
      expect(JSON.parse(patchCall[1].body)).toEqual({
        name: 'Screen 1 Deluxe',
        isActive: false,
      });
    });
  });

  it('shows error alert and keeps edit modal open when PATCH /screens/:id fails', async () => {
    const user = userEvent.setup();
    const patchErr = new Error('Tên phòng chiếu đã tồn tại');
    patchErr.status = 409;
    patchErr.code = 'NAME_EXISTS';

    apiFetch
      .mockResolvedValueOnce({
        data: SAMPLE_CINEMAS,
        pagination: { page: 1, pageSize: 100, total: 1, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        data: SAMPLE_SCREENS,
        pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      })
      .mockRejectedValueOnce(patchErr);

    renderScreensPage();
    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'CineVN Quận 1' })).toBeInTheDocument();
    });
    await user.selectOptions(screen.getByLabelText('Cụm rạp'), CINEMA_ID);
    await screen.findByText('Screen 1');

    await user.click(screen.getByRole('button', { name: 'Sửa Screen 1' }));
    const dialog = await screen.findByRole('dialog');
    const nameInput = within(dialog).getByLabelText('Tên');
    await user.clear(nameInput);
    await user.type(nameInput, 'Screen 2');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Tên phòng chiếu đã tồn tại');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
