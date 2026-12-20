
import { lazy, Suspense } from 'react';

const LazyHomePage = lazy(() => import('../pages/HomePage'));
const LazyMovieListPage = lazy(() => import('../pages/MovieListPage'));
const LazyMovieOverviewPage = lazy(() => import('../pages/MovieOverviewPage'));
const LazyLoginPage = lazy(() => import('../pages/LoginPage'));
const LazyRegisterPage = lazy(() => import('../pages/RegisterPage'));
const LazyVerifyEmailPage = lazy(() => import('../pages/VerifyEmailPage'));
const LazyForgotPasswordPage = lazy(() => import('../pages/ForgotPasswordPage'));
const LazyResetPasswordPage = lazy(() => import('../pages/ResetPasswordPage'));
const LazyProfilePage = lazy(() => import('../pages/ProfilePage'));
const LazyLookupPage = lazy(() => import('../pages/LookupPage'));
const LazyAdminDashboardPage = lazy(() => import('../pages/AdminDashboardPage'));
const LazyAdminCinemasPage = lazy(() => import('../pages/admin/AdminCinemasPage'));
const LazyAdminScreensPage = lazy(() => import('../pages/admin/AdminScreensPage'));
const LazyAdminUsersPage = lazy(() => import('../pages/AdminUsersPage'));

function PageSuspense({ children }) {
  return (
    <Suspense fallback={<div className="py-12 text-center text-sm text-muted-foreground">Đang tải...</div>}>
      {children}
    </Suspense>
  );
}

export function HomeRoute() {
  return (
    <PageSuspense>
      <LazyHomePage />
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

export function LookupRoute() {
  return (
    <PageSuspense>
      <LazyLookupPage />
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
    <PageSuspense>
      <LazyMovieListPage />
    </PageSuspense>
  );
}

export function MovieOverviewRoute() {
  return (
    <PageSuspense>
      <LazyMovieOverviewPage />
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

export function AdminUsersRoute() {
  return (
    <PageSuspense>
      <LazyAdminUsersPage />
    </PageSuspense>
  );
}
