import { createBrowserRouter } from 'react-router';
import { ROLES } from '@cinema/shared';
import RequireAdmin from './components/admin/RequireAdmin';
import RequireCustomer from './components/auth/RequireCustomer';
import AdminLayout from './layouts/AdminLayout';
import { RootLayout } from './layouts/RootLayout';
import {
  AdminCinemasRoute,
  AdminDashboardRoute,
  AdminScreensRoute,
  BookingDetailRoute,
  HomeRoute,
  MovieListRoute,
  MovieOverviewRoute,
  LoginRoute,
  LookupRoute,
  MyBookingsRoute,
  RegisterRoute,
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
      { path: 'lookup', element: <LookupRoute /> },
      {
        path: 'my-bookings',
        element: (
          <RequireCustomer>
            <MyBookingsRoute />
          </RequireCustomer>
        ),
      },
      {
        path: 'my-bookings/:id',
        element: (
          <RequireCustomer>
            <BookingDetailRoute />
          </RequireCustomer>
        ),
      },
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
        ],
      },
    ],
  },
]);
