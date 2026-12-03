export default function AdminDashboardPage() {
  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
      <h1 className="text-xl font-bold">Bảng điều khiển Vận hành & Quản trị</h1>
      <p className="mt-2 text-sm text-slate-300">
        Route được tách bundle riêng bằng React.lazy() để giữ kích thước tải ban đầu nhỏ hơn 250 KB
        (gzip).
      </p>
    </section>
  );
}
