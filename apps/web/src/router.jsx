import { createBrowserRouter } from 'react-router';
import { RootLayout } from './layouts/RootLayout';
import { AdminDashboardRoute, HomeRoute, LoginRoute, LookupRoute } from './routes/LazyPages';

export const router = createBrowserRouter([
  {
    path: '/',
    element: <RootLayout />,
    children: [
      { index: true, element: <HomeRoute /> },
      { path: 'login', element: <LoginRoute /> },
      { path: 'lookup', element: <LookupRoute /> },
      { path: 'admin', element: <AdminDashboardRoute /> },
    ],
  },
]);
