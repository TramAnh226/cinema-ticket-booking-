import { createBrowserRouter } from 'react-router';
import { RootLayout } from './layouts/RootLayout';
import {
  AdminDashboardRoute,
  HomeRoute,
  LoginRoute,
  LookupRoute,
  MovieDetailRoute,
  RegisterRoute,
  VerifyEmailRoute,
} from './routes/LazyPages';

export const router = createBrowserRouter([
  {
    path: '/',
    element: <RootLayout />,
    children: [
      { index: true, element: <HomeRoute /> },
      { path: 'login', element: <LoginRoute /> },
      { path: 'register', element: <RegisterRoute /> },
      { path: 'verify-email', element: <VerifyEmailRoute /> },
      { path: 'lookup', element: <LookupRoute /> },
      { path: 'movies/:slug', element: <MovieDetailRoute /> },
      { path: 'admin', element: <AdminDashboardRoute /> },
    ],
  },
]);
