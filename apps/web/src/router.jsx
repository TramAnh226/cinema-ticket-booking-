import { createBrowserRouter, Outlet } from 'react-router';
import RouteError from './routes/RouteError';
import { ROLES } from '@cinema/shared';
import RequireAdmin from './components/admin/RequireAdmin';
import RequireCustomer from './components/auth/RequireCustomer';
import AdminLayout from './layouts/AdminLayout';
import { RootLayout } from './layouts/RootLayout';
import { queryClient } from './lib/queryClient';
import { createAdminGenresRoute } from './routes/adminGenresData';
import {
  AdminBookingsRoute,
  AdminCinemasRoute,
  AdminCombosRoute,
  AdminDashboardRoute,
  AdminMovieFormRoute,
  AdminMoviesRoute,
  AdminPricingRoute,
  AdminScreensRoute,
  AdminSeatsRoute,
  AdminShowtimesRoute,
  AdminUsersRoute,
  BookingDetailRoute,
  CheckoutRoute,
  ForgotPasswordRoute,
  HomeRoute,
  LoginRoute,
  LookupRoute,
  MovieListRoute,
  MovieOverviewRoute,
  MyBookingsRoute,
  ProfileRoute,
  RegisterRoute,
  ResetPasswordRoute,
  SeatMapRoute,
  StaffCheckinRoute,
  VerifyEmailRoute,
} from './routes/LazyPages';

export const router = createBrowserRouter([
  {
    path: '/',
    element: <RootLayout />,
    ErrorBoundary: RouteError,
    children: [
      { index: true, element: <HomeRoute /> },
      { path: 'movies', element: <MovieListRoute /> },
      { path: 'movies/:slug', element: <MovieOverviewRoute /> },
      { path: 'showtimes/:showtimeId/seats', element: <SeatMapRoute /> },
      { path: 'showtimes/:showtimeId/checkout', element: <CheckoutRoute /> },
      { path: 'login', element: <LoginRoute /> },
      { path: 'register', element: <RegisterRoute /> },
      { path: 'verify-email', element: <VerifyEmailRoute /> },
      { path: 'forgot-password', element: <ForgotPasswordRoute /> },
      { path: 'reset-password', element: <ResetPasswordRoute /> },
      { path: 'profile', element: <ProfileRoute /> },
      { path: 'lookup', element: <LookupRoute /> },
      { path: 'staff/check-in', element: <StaffCheckinRoute /> },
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
          {
            path: 'seats',
            element: (
              <RequireAdmin>
                <AdminSeatsRoute />
              </RequireAdmin>
            ),
          },
          {
            path: 'showtimes',
            element: (
              <RequireAdmin allowedRoles={[ROLES.ADMIN, ROLES.MANAGER]}>
                <AdminShowtimesRoute />
              </RequireAdmin>
            ),
          },
          {
            path: 'bookings',
            element: (
              <RequireAdmin allowedRoles={[ROLES.ADMIN, ROLES.MANAGER]}>
                <AdminBookingsRoute />
              </RequireAdmin>
            ),
          },
          {
            element: (
              <RequireAdmin>
                <Outlet />
              </RequireAdmin>
            ),
            children: [
              createAdminGenresRoute(queryClient),
              { path: 'movies', element: <AdminMoviesRoute /> },
              { path: 'movies/new', element: <AdminMovieFormRoute /> },
              { path: 'movies/:id/edit', element: <AdminMovieFormRoute /> },
            ],
          },
          {
            path: 'combos',
            element: (
              <RequireAdmin>
                <AdminCombosRoute />
              </RequireAdmin>
            ),
          },
          {
            path: 'pricing',
            element: (
              <RequireAdmin>
                <AdminPricingRoute />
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
