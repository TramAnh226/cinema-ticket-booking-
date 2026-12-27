import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fetchAdminAnalytics } from '@/lib/adminAnalyticsApi';
import { Link } from 'react-router';
import { formatDateVN, formatVND, ROLES, TIMEZONE } from '@cinema/shared';
import { useOptionalAuth } from '@/contexts/AuthContext';

const axisTick = { fill: 'var(--axis-label)' };
const vietnamDate = new Intl.DateTimeFormat('sv-SE', { timeZone: TIMEZONE });

function shiftDate(day, days) {
  const date = new Date(day);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const revenueTick = new Intl.NumberFormat('vi-VN', { notation: 'compact', maximumSignificantDigits: 4 }).format;
const numberTick = new Intl.NumberFormat('vi-VN').format;

function money(value) {
  return formatVND(value);
}

export default function AdminDashboardPage() {
  const { user } = useOptionalAuth() ?? {};
  if (user?.role === ROLES.STAFF) {
    return (
      <section className="space-y-4">
        <h1 className="text-xl font-bold">Bảng điều khiển Vận hành & Quản trị</h1>
        <Link className="text-primary underline dark:text-brand" to="/staff/check-in">Soát vé</Link>
      </section>
    );
  }
  if (![ROLES.ADMIN, ROLES.MANAGER].includes(user?.role)) return null;
  return <AnalyticsDashboard user={user} />;
}

function AnalyticsDashboard({ user }) {
  const [to, setTo] = useState(() => vietnamDate.format(new Date()));
  const [from, setFrom] = useState(() => shiftDate(to, -29));
  const isRangeValid = Boolean(from && to && from <= to);
  const query = useQuery({
    queryKey: ['admin-analytics', user.id, user.role, user.cinemaIds, from, to],
    queryFn: () => fetchAdminAnalytics({
      from: `${from}T00:00:00+07:00`,
      to: `${shiftDate(to, 1)}T00:00:00+07:00`,
    }),
    enabled: isRangeValid,
  });
  const data = query.data?.data;
  const daily = useMemo(
    () => (data?.daily ?? []).map((row) => ({ ...row, date: formatDateVN(row.date) })),
    [data?.daily],
  );

  return (
    <section className="space-y-6 rounded-2xl border border-border bg-card p-6 text-card-foreground">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold">Dashboard thống kê</h1>
          <p className="mt-2 text-sm text-muted-foreground">Doanh thu, số vé và tỉ lệ lấp đầy theo thời gian.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <label className="grid gap-1 text-sm">Từ ngày<input className="rounded-md border border-input bg-background px-3 py-2" type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
          <label className="grid gap-1 text-sm">Đến ngày<input className="rounded-md border border-input bg-background px-3 py-2" type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
        </div>
      </div>
      {from && to && from > to && <p role="alert" className="text-sm text-destructive">Ngày bắt đầu không được sau ngày kết thúc.</p>}
      {isRangeValid && query.isLoading && <p role="status" className="text-sm text-muted-foreground">Đang tải thống kê...</p>}
      {query.isError && <p role="alert" className="text-sm text-destructive">Không thể tải dashboard. Vui lòng thử lại.</p>}
      {data && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Metric label="Doanh thu" value={money(data.totals.revenue)} />
            <Metric label="Đơn đã xác nhận" value={data.totals.bookings.toLocaleString('vi-VN')} />
            <Metric label="Vé đã bán" value={data.totals.tickets.toLocaleString('vi-VN')} />
            <Metric label="Tỉ lệ lấp đầy" value={`${data.totals.occupancyRate}%`} />
          </div>
          <div className="grid gap-5 xl:grid-cols-2">
            <ChartPanel title="Doanh thu theo ngày">
              <ResponsiveContainer width="100%" height="100%"><LineChart data={daily}><CartesianGrid strokeDasharray="3 3" /><XAxis tick={axisTick} dataKey="date" /><YAxis tick={axisTick} tickFormatter={revenueTick} /><Tooltip contentStyle={{ backgroundColor: 'var(--popover)' }} labelStyle={{ color: 'var(--popover-foreground)' }} itemStyle={{ color: 'var(--popover-foreground)' }} formatter={(value) => money(value)} /><Line type="monotone" dataKey="revenue" name="Doanh thu" stroke="var(--brand)" strokeWidth={2} /></LineChart></ResponsiveContainer>
            </ChartPanel>
            <ChartPanel title="Tỉ lệ lấp đầy theo ngày">
              <ResponsiveContainer width="100%" height="100%"><LineChart data={daily}><CartesianGrid strokeDasharray="3 3" /><XAxis tick={axisTick} dataKey="date" /><YAxis tick={axisTick} domain={[0, 100]} unit="%" /><Tooltip contentStyle={{ backgroundColor: 'var(--popover)' }} labelStyle={{ color: 'var(--popover-foreground)' }} itemStyle={{ color: 'var(--popover-foreground)' }} formatter={(value) => `${value}%`} /><Line type="monotone" dataKey="occupancyRate" name="Lấp đầy" stroke="#16a34a" strokeWidth={2} /></LineChart></ResponsiveContainer>
            </ChartPanel>
            <ChartPanel title="Số vé bán theo ngày">
              <ResponsiveContainer width="100%" height="100%"><BarChart data={daily}><CartesianGrid strokeDasharray="3 3" /><XAxis tick={axisTick} dataKey="date" /><YAxis tick={axisTick} allowDecimals={false} tickFormatter={numberTick} /><Tooltip contentStyle={{ backgroundColor: 'var(--popover)' }} labelStyle={{ color: 'var(--popover-foreground)' }} itemStyle={{ color: 'var(--popover-foreground)' }} formatter={(value) => numberTick(value)} /><Bar dataKey="tickets" name="Vé đã bán" fill="#ea580c" /></BarChart></ResponsiveContainer>
            </ChartPanel>
            <ChartPanel title="Doanh thu theo phim">
              <ResponsiveContainer width="100%" height="100%"><BarChart data={data.movies} layout="vertical" margin={{ left: 24 }}><CartesianGrid strokeDasharray="3 3" /><XAxis tick={axisTick} type="number" tickFormatter={revenueTick} /><YAxis tick={axisTick} type="category" dataKey="label" width={130} /><Tooltip contentStyle={{ backgroundColor: 'var(--popover)' }} labelStyle={{ color: 'var(--popover-foreground)' }} itemStyle={{ color: 'var(--popover-foreground)' }} formatter={(value) => money(value)} /><Legend formatter={(value) => <span className="text-card-foreground">{value}</span>} /><Bar dataKey="revenue" name="Doanh thu" fill="var(--brand)" /></BarChart></ResponsiveContainer>
            </ChartPanel>
            <ChartPanel title="Số vé bán theo phim">
              <ResponsiveContainer width="100%" height="100%"><BarChart data={data.movies} layout="vertical" margin={{ left: 24 }}><CartesianGrid strokeDasharray="3 3" /><XAxis tick={axisTick} allowDecimals={false} type="number" tickFormatter={numberTick} /><YAxis tick={axisTick} type="category" dataKey="label" width={130} /><Tooltip contentStyle={{ backgroundColor: 'var(--popover)' }} labelStyle={{ color: 'var(--popover-foreground)' }} itemStyle={{ color: 'var(--popover-foreground)' }} formatter={(value) => numberTick(value)} /><Bar dataKey="tickets" name="Vé đã bán" fill="#ea580c" /></BarChart></ResponsiveContainer>
            </ChartPanel>
            <ChartPanel title="Tỉ lệ lấp đầy theo phim">
              <ResponsiveContainer width="100%" height="100%"><BarChart data={data.movies} layout="vertical" margin={{ left: 24 }}><CartesianGrid strokeDasharray="3 3" /><XAxis tick={axisTick} type="number" domain={[0, 100]} unit="%" /><YAxis tick={axisTick} type="category" dataKey="label" width={130} /><Tooltip contentStyle={{ backgroundColor: 'var(--popover)' }} labelStyle={{ color: 'var(--popover-foreground)' }} itemStyle={{ color: 'var(--popover-foreground)' }} formatter={(value) => `${value}%`} /><Bar dataKey="occupancyRate" name="Lấp đầy" fill="#16a34a" /></BarChart></ResponsiveContainer>
            </ChartPanel>
            <ChartPanel title="Doanh thu theo cụm rạp">
              <ResponsiveContainer width="100%" height="100%"><BarChart data={data.cinemas}><CartesianGrid strokeDasharray="3 3" /><XAxis tick={axisTick} dataKey="label" /><YAxis tick={axisTick} tickFormatter={revenueTick} /><Tooltip contentStyle={{ backgroundColor: 'var(--popover)' }} labelStyle={{ color: 'var(--popover-foreground)' }} itemStyle={{ color: 'var(--popover-foreground)' }} formatter={(value) => money(value)} /><Bar dataKey="revenue" name="Doanh thu" fill="var(--cinema-bar)" /></BarChart></ResponsiveContainer>
            </ChartPanel>
            <ChartPanel title="Số vé bán theo cụm rạp">
              <ResponsiveContainer width="100%" height="100%"><BarChart data={data.cinemas}><CartesianGrid strokeDasharray="3 3" /><XAxis tick={axisTick} dataKey="label" /><YAxis tick={axisTick} allowDecimals={false} tickFormatter={numberTick} /><Tooltip contentStyle={{ backgroundColor: 'var(--popover)' }} labelStyle={{ color: 'var(--popover-foreground)' }} itemStyle={{ color: 'var(--popover-foreground)' }} formatter={(value) => numberTick(value)} /><Bar dataKey="tickets" name="Vé đã bán" fill="#ea580c" /></BarChart></ResponsiveContainer>
            </ChartPanel>
            <ChartPanel title="Tỉ lệ lấp đầy theo cụm rạp">
              <ResponsiveContainer width="100%" height="100%"><BarChart data={data.cinemas}><CartesianGrid strokeDasharray="3 3" /><XAxis tick={axisTick} dataKey="label" /><YAxis tick={axisTick} domain={[0, 100]} unit="%" /><Tooltip contentStyle={{ backgroundColor: 'var(--popover)' }} labelStyle={{ color: 'var(--popover-foreground)' }} itemStyle={{ color: 'var(--popover-foreground)' }} formatter={(value) => `${value}%`} /><Bar dataKey="occupancyRate" name="Lấp đầy" fill="#16a34a" /></BarChart></ResponsiveContainer>
            </ChartPanel>
          </div>
        </>
      )}
    </section>
  );
}

function Metric({ label, value }) {
  return <article className="rounded-xl border border-border p-4"><p className="text-sm text-muted-foreground">{label}</p><p className="mt-2 text-xl font-semibold">{value}</p></article>;
}

function ChartPanel({ title, children }) {
  return <section className="rounded-xl border border-border p-4"><h2 className="mb-4 font-semibold">{title}</h2><div className="h-64 [--cinema-bar:#7c3aed] dark:[--cinema-bar:#a78bfa] [--axis-label:#666] dark:[--axis-label:var(--muted-foreground)]">{children}</div></section>;
}
