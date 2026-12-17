import { createBrowserRouter } from 'react-router';
import { RootLayout } from './layouts/RootLayout';
import {
  AdminDashboardRoute,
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
  StaffCheckinRoute,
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
      { path: 'admin', element: <AdminDashboardRoute /> },
      { path: 'staff/check-in', element: <StaffCheckinRoute /> },
      { path: 'admin/users', element: <AdminUsersRoute /> },
    ],
  },
]);
