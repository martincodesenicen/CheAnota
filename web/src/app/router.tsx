import { createBrowserRouter, Navigate } from 'react-router';
import { LoginPage } from '@/features/auth/LoginPage';
import { RegisterPage } from '@/features/auth/RegisterPage';
import { InboxDetailPage } from '@/features/inbox/InboxDetailPage';
import { InboxPage } from '@/features/inbox/InboxPage';
import { RulesPage } from '@/features/rules/RulesPage';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { TagsPage } from '@/features/tags/TagsPage';
import { TodayPage } from '@/features/today/TodayPage';
import { AppShell } from './AppShell';
import { GuestRoute, ProtectedRoute } from './RouteGuards';

export const router = createBrowserRouter([
  {
    element: <GuestRoute />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/register', element: <RegisterPage /> },
    ],
  },
  {
    element: <ProtectedRoute />,
    children: [
      {
        path: '/',
        element: <AppShell />,
        children: [
          { index: true, element: <Navigate to="/today" replace /> },
          { path: 'today', element: <TodayPage /> },
          { path: 'inbox', element: <InboxPage /> },
          { path: 'inbox/:id', element: <InboxDetailPage /> },
          { path: 'rules', element: <RulesPage /> },
          { path: 'tags', element: <TagsPage /> },
          { path: 'settings', element: <SettingsPage /> },
          { path: '*', element: <Navigate to="/today" replace /> },
        ],
      },
    ],
  },
]);