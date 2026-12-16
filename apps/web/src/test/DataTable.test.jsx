import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DataTable } from '@/components/ui/DataTable';

const BASE_COLUMNS = [
  { key: 'name', header: 'Tên' },
  { key: 'city', header: 'Thành phố', accessor: (row) => row.meta?.city },
  { key: 'phone', header: 'Điện thoại' },
  {
    key: 'status',
    header: 'Trạng thái',
    cell: (row) => <span>{row.active ? 'Hoạt động' : 'Đã ẩn'}</span>,
  },
];

const SAMPLE_ROWS = [
  { id: '1', name: 'CineVN Quận 1', meta: { city: 'HCM' }, phone: '0281234567', active: true },
  { id: '2', name: 'CineVN Thủ Đức', meta: { city: 'HCM' }, phone: null, active: false },
];

describe('DataTable', () => {
  it('renders column headers, accessor/key values, custom cell and fallback dash for null/undefined', () => {
    render(<DataTable columns={BASE_COLUMNS} data={SAMPLE_ROWS} ariaLabel="Bảng cụm rạp" />);

    const table = screen.getByRole('table', { name: 'Bảng cụm rạp' });
    expect(table).toBeInTheDocument();

    for (const header of ['Tên', 'Thành phố', 'Điện thoại', 'Trạng thái']) {
      expect(screen.getByRole('columnheader', { name: header })).toBeInTheDocument();
    }

    expect(screen.getByText('CineVN Quận 1')).toBeInTheDocument();
    expect(screen.getByText('CineVN Thủ Đức')).toBeInTheDocument();
    expect(screen.getAllByText('HCM')).toHaveLength(2);
    expect(screen.getByText('0281234567')).toBeInTheDocument();
    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.getByText('Hoạt động')).toBeInTheDocument();
    expect(screen.getByText('Đã ẩn')).toBeInTheDocument();
  });

  it('sets aria-busy="true" and hides emptyMessage while loading', () => {
    render(
      <DataTable
        columns={BASE_COLUMNS}
        data={[]}
        isLoading
        emptyMessage="Không có bản ghi nào"
        ariaLabel="Bảng đang tải"
      />,
    );

    expect(screen.getByRole('table', { name: 'Bảng đang tải' })).toHaveAttribute(
      'aria-busy',
      'true',
    );
    expect(screen.queryByText('Không có bản ghi nào')).not.toBeInTheDocument();
  });

  it('shows default and custom emptyMessage when data is empty', () => {
    const { rerender } = render(<DataTable columns={BASE_COLUMNS} data={[]} />);
    expect(screen.getByText('Không có dữ liệu.')).toBeInTheDocument();

    rerender(<DataTable columns={BASE_COLUMNS} data={[]} emptyMessage="Chưa có rạp chiếu nào." />);
    expect(screen.getByText('Chưa có rạp chiếu nào.')).toBeInTheDocument();
  });

  it('shows role="alert" for string and Error messages and invokes onRetry once when clicked', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();

    const { rerender } = render(
      <DataTable columns={BASE_COLUMNS} data={[]} error="Lỗi kết nối máy chủ" onRetry={onRetry} />,
    );

    const alert1 = screen.getByRole('alert');
    expect(alert1).toHaveTextContent('Lỗi kết nối máy chủ');

    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    rerender(
      <DataTable
        columns={BASE_COLUMNS}
        data={[]}
        error={new Error('Không tải được danh sách')}
        onRetry={onRetry}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Không tải được danh sách');
  });

  it('renders searchbox only when onSearchChange is provided and emits search input', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<DataTable columns={BASE_COLUMNS} data={SAMPLE_ROWS} />);
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();

    const onSearchChange = vi.fn();
    rerender(
      <DataTable
        columns={BASE_COLUMNS}
        data={SAMPLE_ROWS}
        searchValue=""
        onSearchChange={onSearchChange}
        searchPlaceholder="Tìm theo tên rạp..."
      />,
    );

    const searchbox = screen.getByRole('searchbox');
    expect(searchbox).toHaveAttribute('placeholder', 'Tìm theo tên rạp...');

    await user.type(searchbox, 'Q1');
    expect(onSearchChange).toHaveBeenCalled();
    expect(onSearchChange).toHaveBeenCalledWith('Q');
  });

  it('exposes aria-sort and calls onSortChange only for sortable columns', async () => {
    const user = userEvent.setup();
    const onSortChange = vi.fn();
    const sortableColumns = [
      { key: 'name', header: 'Tên', sortable: true },
      { key: 'city', header: 'Thành phố', sortable: true },
      { key: 'phone', header: 'Điện thoại' },
    ];

    const { rerender } = render(
      <DataTable
        columns={sortableColumns}
        data={SAMPLE_ROWS}
        sortBy="name"
        sortOrder="asc"
        onSortChange={onSortChange}
      />,
    );

    const nameHeader = screen.getByRole('columnheader', { name: 'Tên' });
    const cityHeader = screen.getByRole('columnheader', { name: 'Thành phố' });
    const phoneHeader = screen.getByRole('columnheader', { name: 'Điện thoại' });

    expect(nameHeader).toHaveAttribute('aria-sort', 'ascending');
    expect(cityHeader).toHaveAttribute('aria-sort', 'none');
    expect(within(phoneHeader).queryByRole('button')).not.toBeInTheDocument();

    await user.click(within(nameHeader).getByRole('button', { name: 'Tên' }));
    expect(onSortChange).toHaveBeenLastCalledWith('name', 'desc');

    await user.click(within(cityHeader).getByRole('button', { name: 'Thành phố' }));
    expect(onSortChange).toHaveBeenLastCalledWith('city', 'asc');

    rerender(
      <DataTable
        columns={sortableColumns}
        data={SAMPLE_ROWS}
        sortBy="name"
        sortOrder="desc"
        onSortChange={onSortChange}
      />,
    );
    expect(screen.getByRole('columnheader', { name: 'Tên' })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
  });

  it('renders pagination status and disables prev/next buttons at boundaries', async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();

    const { rerender } = render(
      <DataTable
        columns={BASE_COLUMNS}
        data={SAMPLE_ROWS}
        pagination={{ page: 1, pageSize: 2, total: 6, totalPages: 3 }}
        onPageChange={onPageChange}
      />,
    );

    expect(screen.getByText('Trang 1 / 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Trang trước' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Trang sau' }));
    expect(onPageChange).toHaveBeenLastCalledWith(2);

    rerender(
      <DataTable
        columns={BASE_COLUMNS}
        data={SAMPLE_ROWS}
        pagination={{ page: 3, pageSize: 2, total: 6, totalPages: 3 }}
        onPageChange={onPageChange}
      />,
    );

    expect(screen.getByText('Trang 3 / 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Trang sau' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Trang trước' }));
    expect(onPageChange).toHaveBeenLastCalledWith(2);
  });

  it('supports rowKey as a function when rows have no id field', () => {
    const rowsWithoutId = [
      { code: 'R1', name: 'Phòng 1' },
      { code: 'R2', name: 'Phòng 2' },
    ];
    const columns = [
      { key: 'code', header: 'Mã' },
      { key: 'name', header: 'Tên' },
    ];

    render(<DataTable columns={columns} data={rowsWithoutId} rowKey={(row) => row.code} />);

    expect(screen.getByText('R1')).toBeInTheDocument();
    expect(screen.getByText('Phòng 1')).toBeInTheDocument();
    expect(screen.getByText('R2')).toBeInTheDocument();
    expect(screen.getByText('Phòng 2')).toBeInTheDocument();
  });
});
