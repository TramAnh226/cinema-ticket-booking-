# Shared UI

## Component hiện có

| Component     | Mục đích                                                 |
| ------------- | -------------------------------------------------------- |
| `Button`      | Nút hành động hoặc liên kết có kiểu nút                  |
| `Badge`       | Nhãn trạng thái hoặc phân loại                           |
| `Card`        | Khung nhóm nội dung với tiêu đề, mô tả, thân và chân thẻ |
| `Dialog`      | Hộp thoại cho nội dung hoặc thao tác ngắn                |
| `AlertDialog` | Hộp thoại xác nhận với thao tác tiếp tục và hủy          |
| `Field`       | Nhóm trường biểu mẫu, nhãn, mô tả và lỗi                 |
| `Input`       | Ô nhập liệu                                              |
| `Label`       | Nhãn cho điều khiển biểu mẫu                             |
| `Select`      | Chọn một giá trị từ danh sách                            |
| `Separator`   | Đường phân cách nội dung                                 |
| `Skeleton`    | Khung giữ chỗ khi đang tải                               |
| `Toaster`     | Hiển thị thông báo ngắn từ Sonner                        |

Import theo file chữ thường từ `@/components/ui/...`, ví dụ `import { Button } from '@/components/ui/button'`. Khi cần ghép class, dùng `import { cn } from '@/lib/utils'`.

## Màu và theme

| Class theo token                                                  | Vai trò                                                      |
| ----------------------------------------------------------------- | ------------------------------------------------------------ |
| `bg-background`, `text-foreground`                                | Nền và chữ chính                                             |
| `bg-card`, `text-card-foreground`                                 | Nền và chữ trên khung nội dung                               |
| `bg-popover`, `text-popover-foreground`                           | Nền và chữ cho hộp thoại, menu nổi                           |
| `bg-muted`, `text-muted-foreground`                               | Nền phụ và chữ mô tả                                         |
| `bg-primary`, `text-primary-foreground`, `hover:bg-primary-hover` | Hành động chính và trạng thái hover                          |
| `bg-secondary`, `text-secondary-foreground`                       | Hành động phụ                                                |
| `bg-accent`, `text-accent-foreground`                             | Vùng nhấn như mục đang được trỏ hoặc focus                   |
| `border-border`, `border-input`, `focus-visible:ring-ring`        | Viền thông thường, viền ô nhập và màu vòng focus             |
| `text-brand`                                                      | Chữ và biểu tượng thương hiệu                                |
| `text-destructive`, `bg-destructive/10`, `border-destructive/40`  | Chữ, nền và viền cho trạng thái lỗi hoặc hành động nguy hiểm |

Chọn token theo vai trò thay cho mã hex hoặc class màu cố định như `text-slate-300`. Ghép token nền với token chữ tương ứng và kiểm tra độ tương phản khi dùng nền trong suốt hoặc gradient.

Ứng dụng dùng `ThemeProvider` tự viết trong `contexts/ThemeContext.jsx`, được gắn ở `main.jsx`, mặc định dark. Nút mặt trời/mặt trăng trên header chuyển light/dark và lưu lựa chọn vào localStorage với khóa `cinema-theme`. Provider cập nhật class trên `<html>`; token light ở `:root`, dark ở `:root.dark` trong `apps/web/src/index.css`.

Trong component con, dùng `useTheme` từ `@/hooks/useTheme` để lấy `{ theme, setTheme }`. Chỉ truyền `'light'` hoặc `'dark'` vào `setTheme`; không tự sửa class `<html>` ở từng trang.

## Mẫu sử dụng

### Liên kết có kiểu nút

Dùng `Button asChild` với một `Link` con để kết quả render là một liên kết.

```jsx
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';

<Button asChild>
  <Link to="/lookup">Tra cứu vé</Link>
</Button>;
```

### Input có nhãn và thông báo lỗi

Khớp `htmlFor` với `id` của ô nhập. Khi có lỗi, đặt `aria-invalid` và dùng `aria-describedby` trỏ tới thông báo.

```jsx
import { useId } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

function EmailField({ error }) {
  const id = useId();
  const errorId = `${id}-error`;

  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>Email</Label>
      <Input
        id={id}
        name="email"
        type="email"
        autoComplete="email"
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
      />
      {error && <p id={errorId} className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
```

### Dialog có tiêu đề và mô tả

```jsx
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

<Dialog>
  <DialogTrigger asChild>
    <Button variant="outline">Xem chi tiết</Button>
  </DialogTrigger>
  <DialogContent>
    <DialogTitle>Chi tiết suất chiếu</DialogTitle>
    <DialogDescription>Suất chiếu bắt đầu lúc 19:30.</DialogDescription>
  </DialogContent>
</Dialog>;
```

### Select có tên truy cập

Đặt tên cho `SelectTrigger` qua `aria-label` hoặc `aria-labelledby` nếu đã có nhãn hiển thị.

```jsx
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

<Select>
  <SelectTrigger aria-label="Định dạng chiếu">
    <SelectValue placeholder="Chọn định dạng" />
  </SelectTrigger>
  <SelectContent>
    <SelectItem value="2d">2D</SelectItem>
    <SelectItem value="3d">3D</SelectItem>
  </SelectContent>
</Select>;
```

### Thông báo toast

`RootLayout` đã gắn `<Toaster />` cho các trang và tự đồng bộ theme qua `useTheme` từ `@/hooks/useTheme`. Trong handler của trang, import `toast` từ `sonner` rồi gọi `toast.success('Đã lưu thay đổi')` hoặc `toast.error('Không thể lưu thay đổi')`. Dùng chung Toaster của layout.

## Kiểm tra

### Tự động

Chạy từ thư mục gốc của repo.

```sh
npm run lint
npm run test --workspace=@cinema/web
npm run build
```
