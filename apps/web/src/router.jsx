import { createBrowserRouter } from 'react-router';
import { ROLES } from '@cinema/shared';
import RequireAdmin from './components/admin/RequireAdmin';
import AdminLayout from './layouts/AdminLayout';
import { RootLayout } from './layouts/RootLayout';
import {
  AdminCinemasRoute,
  AdminDashboardRoute,
  AdminScreensRoute,
  AdminUsersRoute,
  ForgotPasswordRoute,
  HomeRoute,
  LoginRoute,
  LookupRoute,
  MovieListRoute,
  MovieOverviewRoute,
  ProfileRoute,
  RegisterRoute,
  ResetPasswordRoute,
  StaffCheckinRoute,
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
      { path: 'staff/check-in', element: <StaffCheckinRoute /> },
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
