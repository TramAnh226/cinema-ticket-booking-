import { createBrowserRouter, Outlet } from 'react-router';
import { ROLES } from '@cinema/shared/constants';
import RequireAdmin from './components/admin/RequireAdmin';
import AdminLayout from './layouts/AdminLayout';
import { RootLayout } from './layouts/RootLayout';
import {
  AdminCinemasRoute,
  AdminCombosRoute,
  AdminDashboardRoute,
  AdminPricingRoute,
  AdminScreensRoute,
  AdminSeatsRoute,
  AdminGenresRoute,
  AdminMoviesRoute,
  AdminMovieFormRoute,
  AdminUsersRoute,
  CheckoutRoute,
  ForgotPasswordRoute,
  HomeRoute,
  MovieListRoute,
  MovieOverviewRoute,
  SeatMapRoute,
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
      { path: 'showtimes/:showtimeId/seats', element: <SeatMapRoute /> },
      { path: 'showtimes/:showtimeId/checkout', element: <CheckoutRoute /> },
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
            path: 'seats',
            element: (
              <RequireAdmin>
                <AdminSeatsRoute />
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
