import { createBrowserRouter, Outlet } from 'react-router';
import { ROLES } from '@cinema/shared';
import RequireAdmin from './components/admin/RequireAdmin';
import RequireCustomer from './components/auth/RequireCustomer';
import AdminLayout from './layouts/AdminLayout';
import AdminSeatsPage from './pages/admin/AdminSeatsPage';
import AdminCombosPage from './pages/admin/AdminCombosPage';
import AdminPricingPage from './pages/admin/AdminPricingPage';
import { RootLayout } from './layouts/RootLayout';
import {
  AdminCinemasRoute,
  AdminDashboardRoute,
  AdminGenresRoute,
  AdminMovieFormRoute,
  AdminMoviesRoute,
  AdminScreensRoute,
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
                <AdminSeatsPage />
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
            element: (
              <RequireAdmin>
                <Outlet />
              </RequireAdmin>
            ),
            children: [
              { path: 'genres', element: <AdminGenresRoute /> },
              { path: 'movies', element: <AdminMoviesRoute /> },
              { path: 'movies/new', element: <AdminMovieFormRoute /> },
              { path: 'movies/:id/edit', element: <AdminMovieFormRoute /> },
            ],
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
