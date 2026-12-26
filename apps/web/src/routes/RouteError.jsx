import { isRouteErrorResponse, Link, useRouteError } from 'react-router';
import { Button } from '@/components/ui/button';

export default function RouteError() {
  const error = useRouteError();
  const missing = isRouteErrorResponse(error) && error.status === 404;

  return (
    <main className="mx-auto max-w-xl space-y-5 px-4 py-16 text-center">
      <h1 className="text-2xl font-bold">
        {missing ? '404 · Không tìm thấy trang' : 'Không thể hiển thị trang'}
      </h1>
      <p role="alert">
        {missing ? 'Vui lòng kiểm tra lại đường dẫn.' : 'Đã xảy ra lỗi. Vui lòng tải lại trang.'}
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <Button asChild><Link to="/">Về trang chủ</Link></Button>
        {!missing && (
          <Button variant="outline" onClick={() => window.location.reload()}>Tải lại trang</Button>
        )}
      </div>
    </main>
  );
}
