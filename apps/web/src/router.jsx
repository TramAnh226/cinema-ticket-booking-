import { createBrowserRouter } from 'react-router';
import { ROLES } from '@cinema/shared';
import RequireAdmin from './components/admin/RequireAdmin';
import AdminLayout from './layouts/AdminLayout';
import AdminCombosPage from './pages/admin/AdminCombosPage';
import AdminPricingPage from './pages/admin/AdminPricingPage';
import { RootLayout } from './layouts/RootLayout';
import {
  AdminCinemasRoute,
  AdminDashboardRoute,
  AdminScreensRoute,
  AdminUsersRoute,
  ForgotPasswordRoute,
  HomeRoute,
  MovieListRoute,
  MovieOverviewRoute,
  LoginRoute,
  LookupRoute,
  ProfileRoute,
  RegisterRoute,
  ResetPasswordRoute,
  VerifyEmailRoute,
} from './routes/LazyPages';

export const router = createBrowserRouter([
  {
    path: '/',
    element: <RootLayout />,
    children: [
      { index: true, element: <HomeRoute /> },
      { path: 'movies', element: <MovieListRoute /> },
      { path: 'movies/:slug', element: <MovieOverviewRoute /> },
      { path: 'login', element: <LoginRoute /> },
      { path: 'register', element: <RegisterRoute /> },
      { path: 'verify-email', element: <VerifyEmailRoute /> },
      { path: 'forgot-password', element: <ForgotPasswordRoute /> },
      { path: 'reset-password', element: <ResetPasswordRoute /> },
      { path: 'profile', element: <ProfileRoute /> },
      { path: 'lookup', element: <LookupRoute /> },
      {
        path: 'admin',
        element: (
          <RequireAdmin allowedRoles={[ROLES.ADMIN, ROLES.MANAGER, ROLES.STAFF]}>
            <AdminLayout />
          </RequireAdmin>
        ),
        children: [
          { index: true, element: <AdminDashboardRoute /> },
          {
            path: 'cinemas',
            element: (
              <RequireAdmin>
                <AdminCinemasRoute />
              </RequireAdmin>
            ),
          },
          {
            path: 'screens',
            element: (
              <RequireAdmin>
                <AdminScreensRoute />
              </RequireAdmin>
            ),
          },
          {
            path: 'combos',
            element: (
              <RequireAdmin>
                <AdminCombosPage />
              </RequireAdmin>
            ),
          },
          {
            path: 'pricing',
            element: (
              <RequireAdmin>
                <AdminPricingPage />
              </RequireAdmin>
            ),
          },
          {
            path: 'users',
            element: (
              <RequireAdmin>
                <AdminUsersRoute />
              </RequireAdmin>
            ),
          },
        ],
      },
    ],
  },
]);
