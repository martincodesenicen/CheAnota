import { createBrowserRouter, Navigate } from 'react-router';
import { LoginPage } from '@/features/auth/LoginPage';
import { RegisterPage } from '@/features/auth/RegisterPage';
import { InboxDetailPage } from '@/features/inbox/InboxDetailPage';
import { InboxPage } from '@/features/inbox/InboxPage';
import { TodayPage } from '@/features/today/TodayPage';
import { AppShell } from './AppShell';
import { GuestRoute, ProtectedRoute } from './RouteGuards';

function StagePlaceholder({ title, stage }: { title: string; stage: string }) {
  return (
    <section className="space-y-2">
      <h1 className="text-xl font-semibold text-text-primary">{title}</h1>
      <p className="text-sm text-text-secondary">
        La integración completa de esta vista se implementa en la {stage}.
      </p>
    </section>
  );
}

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
          {
            path: 'rules',
            element: <StagePlaceholder title="Reglas automáticas" stage="Etapa 4" />,
          },
          { path: 'tags', element: <StagePlaceholder title="Etiquetas" stage="Etapa 4" /> },
          {
            path: 'settings',
            element: <StagePlaceholder title="Cuenta y tema" stage="Etapa 4" />,
          },
          { path: '*', element: <Navigate to="/today" replace /> },
        ],
      },
    ],
  },
]);