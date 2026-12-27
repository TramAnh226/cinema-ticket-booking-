import { lazy, Suspense } from 'react';
import { HomeSkeleton } from '@/components/catalog/HomeSkeleton';
import { MovieListSkeleton, OverviewSkeleton } from '@/components/catalog/CatalogSkeletons';
import { SeatPageSkeleton } from '@/components/booking/SeatSkeleton';

const LazyHomePage = lazy(() => import('../pages/HomePage'));
const LazyMovieListPage = lazy(() => import('../pages/MovieListPage'));
const LazyMovieOverviewPage = lazy(() => import('../pages/MovieOverviewPage'));
const LazySeatMapPage = lazy(() => import('../pages/SeatMapPage'));
const LazyCheckoutPage = lazy(() => import('../pages/CheckoutShowtimePage'));
const LazyLoginPage = lazy(() => import('../pages/LoginPage'));
const LazyRegisterPage = lazy(() => import('../pages/RegisterPage'));
const LazyVerifyEmailPage = lazy(() => import('../pages/VerifyEmailPage'));
const LazyForgotPasswordPage = lazy(() => import('../pages/ForgotPasswordPage'));
const LazyResetPasswordPage = lazy(() => import('../pages/ResetPasswordPage'));
const LazyProfilePage = lazy(() => import('../pages/ProfilePage'));
const LazyLookupPage = lazy(() => import('../pages/LookupPage'));
const LazyMyBookingsPage = lazy(() => import('../pages/MyBookingsPage'));
const LazyBookingDetailPage = lazy(() => import('../pages/BookingDetailPage'));
const LazyAdminDashboardPage = lazy(() => import('../pages/AdminDashboardPage'));
const LazyStaffCheckinPage = lazy(() => import('../pages/StaffCheckinPage'));
const LazyAdminCinemasPage = lazy(() => import('../pages/admin/AdminCinemasPage'));
const LazyAdminScreensPage = lazy(() => import('../pages/admin/AdminScreensPage'));
const LazyAdminSeatsPage = lazy(() => import('../pages/admin/AdminSeatsPage'));
const LazyAdminCombosPage = lazy(() => import('../pages/admin/AdminCombosPage'));
const LazyAdminPricingPage = lazy(() => import('../pages/admin/AdminPricingPage'));
const LazyAdminShowtimesPage = lazy(() => import('../pages/admin/AdminShowtimesPage'));
const LazyAdminMoviesPage = lazy(() => import('../pages/admin/AdminMoviesPage'));
const LazyAdminMovieFormPage = lazy(() => import('../pages/admin/AdminMovieFormPage'));
const LazyAdminUsersPage = lazy(() => import('../pages/AdminUsersPage'));
const LazyAdminBookingsPage = lazy(() => import('../pages/admin/AdminBookingsPage'));

function PageSuspense({ children }) {
  return (
    <Suspense
      fallback={
        <div role="status" className="py-12 text-center text-sm text-muted-foreground">
          Đang tải...
        </div>
      }
    >
      {children}
    </Suspense>
  );
}

export function HomeRoute() {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <LazyHomePage />
    </Suspense>
  );
}

export function CheckoutRoute() {
  return (
    <PageSuspense>
      <LazyCheckoutPage />
    </PageSuspense>
  );
}

export function LoginRoute() {
  return (
    <PageSuspense>
      <LazyLoginPage />
    </PageSuspense>
  );
}

export function RegisterRoute() {
  return (
    <PageSuspense>
      <LazyRegisterPage />
    </PageSuspense>
  );
}

export function VerifyEmailRoute() {
  return (
    <PageSuspense>
      <LazyVerifyEmailPage />
    </PageSuspense>
  );
}

export function ForgotPasswordRoute() {
  return (
    <PageSuspense>
      <LazyForgotPasswordPage />
    </PageSuspense>
  );
}

export function ResetPasswordRoute() {
  return (
    <PageSuspense>
      <LazyResetPasswordPage />
    </PageSuspense>
  );
}

export function ProfileRoute() {
  return (
    <PageSuspense>
      <LazyProfilePage />
    </PageSuspense>
  );
}

export function LookupRoute() {
  return (
    <PageSuspense>
      <LazyLookupPage />
    </PageSuspense>
  );
}

export function MyBookingsRoute() {
  return (
    <PageSuspense>
      <LazyMyBookingsPage />
    </PageSuspense>
  );
}

export function BookingDetailRoute() {
  return (
    <PageSuspense>
      <LazyBookingDetailPage />
    </PageSuspense>
  );
}

export function AdminDashboardRoute() {
  return (
    <PageSuspense>
      <LazyAdminDashboardPage />
    </PageSuspense>
  );
}

export function MovieListRoute() {
  return (
    <Suspense fallback={<MovieListSkeleton />}>
      <LazyMovieListPage />
    </Suspense>
  );
}

export function MovieOverviewRoute() {
  return (
    <Suspense fallback={<OverviewSkeleton />}>
      <LazyMovieOverviewPage />
    </Suspense>
  );
}

export function StaffCheckinRoute() {
  return (
    <PageSuspense>
      <LazyStaffCheckinPage />
    </PageSuspense>
  );
}

export function SeatMapRoute() {
  return (
    <Suspense fallback={<SeatPageSkeleton />}>
      <LazySeatMapPage />
    </Suspense>
  );
}

export function AdminCinemasRoute() {
  return (
    <PageSuspense>
      <LazyAdminCinemasPage />
    </PageSuspense>
  );
}

export function AdminScreensRoute() {
  return (
    <PageSuspense>
      <LazyAdminScreensPage />
    </PageSuspense>
  );
}

export function AdminSeatsRoute() {
  return (
    <PageSuspense>
      <LazyAdminSeatsPage />
    </PageSuspense>
  );
}

export function AdminCombosRoute() {
  return (
    <PageSuspense>
      <LazyAdminCombosPage />
    </PageSuspense>
  );
}

export function AdminPricingRoute() {
  return (
    <PageSuspense>
      <LazyAdminPricingPage />
    </PageSuspense>
  );
}

export function AdminShowtimesRoute() {
  return (
    <PageSuspense>
      <LazyAdminShowtimesPage />
    </PageSuspense>
  );
}

export function AdminMoviesRoute() {
  return (
    <PageSuspense>
      <LazyAdminMoviesPage />
    </PageSuspense>
  );
}

export function AdminMovieFormRoute() {
  return (
    <PageSuspense>
      <LazyAdminMovieFormPage />
    </PageSuspense>
  );
}

export function AdminUsersRoute() {
  return (
    <PageSuspense>
      <LazyAdminUsersPage />
    </PageSuspense>
  );
}

export function AdminBookingsRoute() {
  return (
    <PageSuspense>
      <LazyAdminBookingsPage />
    </PageSuspense>
  );
}
