import { createBrowserRouter, Navigate } from 'react-router';
import { AppShell } from './AppShell';

function StagePlaceholder({ title, stage }: { title: string; stage: string }) {
  return (
    <section className="space-y-2">
      <h1 className="text-xl font-semibold text-text-primary">{title}</h1>
      <p className="text-sm text-text-secondary">
        Estructura base lista. La integración con el backend se implementa en la {stage}.
      </p>
    </section>
  );
}

export const router = createBrowserRouter([
  {
    path: '/login',
    element: (
      <main className="mx-auto flex min-h-screen max-w-md items-center px-4">
        <StagePlaceholder title="Inicio de sesión" stage="Etapa 2" />
      </main>
    ),
  },
  {
    path: '/register',
    element: (
      <main className="mx-auto flex min-h-screen max-w-md items-center px-4">
        <StagePlaceholder title="Registro de cuenta" stage="Etapa 2" />
      </main>
    ),
  },
  {
    path: '/',
    element: <AppShell />,
    children: [
      { index: true, element: <Navigate to="/today" replace /> },
      { path: 'today', element: <StagePlaceholder title="Hoy" stage="Etapa 2" /> },
      { path: 'inbox', element: <StagePlaceholder title="Inbox" stage="Etapa 3" /> },
      { path: 'inbox/:id', element: <StagePlaceholder title="Detalle de ítem" stage="Etapa 3" /> },
      { path: 'rules', element: <StagePlaceholder title="Reglas automáticas" stage="Etapa 4" /> },
      { path: 'tags', element: <StagePlaceholder title="Etiquetas" stage="Etapa 4" /> },
      { path: 'settings', element: <StagePlaceholder title="Cuenta y tema" stage="Etapa 4" /> },
      { path: '*', element: <Navigate to="/today" replace /> },
    ],
  },
]);