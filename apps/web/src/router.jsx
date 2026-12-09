import { createBrowserRouter, Navigate } from 'react-router';
import RequireAdmin from './components/admin/RequireAdmin';
import AdminLayout from './layouts/AdminLayout';
import { RootLayout } from './layouts/RootLayout';
import {
  AdminCinemasRoute,
  AdminScreensRoute,
  HomeRoute,
  LoginRoute,
  LookupRoute,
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
      {
        path: 'admin',
        element: (
          <RequireAdmin>
            <AdminLayout />
          </RequireAdmin>
        ),
        children: [
          { index: true, element: <Navigate to="cinemas" replace /> },
          { path: 'cinemas', element: <AdminCinemasRoute /> },
          { path: 'screens', element: <AdminScreensRoute /> },
        ],
      },
    ],
  },
]);
