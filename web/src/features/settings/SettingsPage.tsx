import { LayoutGrid, List, LogOut, Monitor, Moon, Sun } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { useAuth } from '@/app/AuthProvider';
import { useTheme } from '@/app/ThemeProvider';
import type { ThemeMode } from '@/app/ThemeProvider';
import { Button, Skeleton, useToast } from '@/common/components';
import { cn } from '@/common/lib/cn';
import { detectBrowserTimeZone, formatDateInTimeZone } from '@/common/lib/format';
import type { InboxViewMode } from '@/features/inbox/components/InboxFiltersBar';
import { TelegramSection } from './TelegramSection';

const INBOX_VIEW_MODE_KEY = 'cheanota.inbox.viewMode';

function readDefaultViewMode(): InboxViewMode {
  try {
    return window.localStorage.getItem(INBOX_VIEW_MODE_KEY) === 'list' ? 'list' : 'grid';
  } catch {
    return 'grid';
  }
}

const themeOptions: Array<{ value: ThemeMode; label: string; icon: ReactNode }> = [
  { value: 'light', label: 'Claro', icon: <Sun className="h-4 w-4" aria-hidden="true" /> },
  { value: 'dark', label: 'Oscuro', icon: <Moon className="h-4 w-4" aria-hidden="true" /> },
  {
    value: 'system',
    label: 'Sistema',
    icon: <Monitor className="h-4 w-4" aria-hidden="true" />,
  },
];

export function SettingsPage() {
  const { user, session, isLoadingUser, signOut } = useAuth();
  const { mode, setMode } = useTheme();
  const { notify } = useToast();
  const [defaultViewMode, setDefaultViewMode] = useState<InboxViewMode>(() =>
    readDefaultViewMode(),
  );

  const timeZoneId = user?.timeZoneId ?? detectBrowserTimeZone();

  function handleViewModeChange(nextMode: InboxViewMode) {
    setDefaultViewMode(nextMode);
    try {
      window.localStorage.setItem(INBOX_VIEW_MODE_KEY, nextMode);
      notify(
        nextMode === 'list'
          ? 'Vista por defecto establecida en lista.'
          : 'Vista por defecto establecida en grilla.',
        'ok',
      );
    } catch {
      notify('No se pudo guardar la preferencia en este navegador.', 'danger');
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
      <header className="space-y-1">
        <h1 className="text-xl font-semibold tracking-tight text-text-primary">
          Cuenta y preferencias
        </h1>
        <p className="text-sm text-text-secondary">
          Datos de tu sesión y ajustes locales de este navegador.
        </p>
      </header>

      <section
        aria-labelledby="account-section-heading"
        className="space-y-4 rounded-lg border border-border-subtle bg-surface p-5"
      >
        <div className="space-y-1">
          <h2 id="account-section-heading" className="text-sm font-semibold text-text-primary">
            Cuenta
          </h2>
          <p className="text-xs text-text-muted">
            La zona horaria se define al registrarte y todavía no se puede modificar desde la API.
          </p>
        </div>

        {isLoadingUser ? (
          <div className="space-y-3" aria-busy="true" aria-label="Cargando datos de cuenta">
            <Skeleton className="h-4 w-56" />
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-4 w-48" />
          </div>
        ) : user ? (
          <dl className="divide-y divide-border-subtle text-sm">
            <div className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between">
              <dt className="text-text-muted">Email</dt>
              <dd className="break-all font-medium text-text-primary">{user.email}</dd>
            </div>
            <div className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between">
              <dt className="text-text-muted">Rol</dt>
              <dd className="text-text-primary">
                {user.role === 'Admin' ? 'Administrador' : 'Usuario'}
              </dd>
            </div>
            <div className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between">
              <dt className="text-text-muted">Zona horaria</dt>
              <dd className="font-mono text-xs text-text-primary">{user.timeZoneId}</dd>
            </div>
            <div className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between">
              <dt className="text-text-muted">Alta de cuenta</dt>
              <dd className="text-xs text-text-secondary tabular-nums">
                {formatDateInTimeZone(user.createdAtUtc, timeZoneId, true)}
              </dd>
            </div>
            {session && (
              <div className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                <dt className="text-text-muted">Expiración de sesión</dt>
                <dd className="text-xs text-text-secondary tabular-nums">
                  {formatDateInTimeZone(session.expiresAtUtc, timeZoneId, true)}
                </dd>
              </div>
            )}
          </dl>
        ) : (
          <p className="text-sm text-text-secondary">
            No se pudieron recuperar los datos de la cuenta en este momento.
          </p>
        )}
      </section>

      <TelegramSection />

      <section
        aria-labelledby="preferences-section-heading"
        className="space-y-5 rounded-lg border border-border-subtle bg-surface p-5"
      >
        <div className="space-y-1">
          <h2
            id="preferences-section-heading"
            className="text-sm font-semibold text-text-primary"
          >
            Preferencias locales
          </h2>
          <p className="text-xs text-text-muted">
            Se guardan únicamente en este navegador.
          </p>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium text-text-primary">Tema de interfaz</p>
          <div
            role="group"
            aria-label="Seleccionar tema de interfaz"
            className="grid max-w-sm grid-cols-3 gap-1 rounded-md border border-border-subtle bg-canvas p-1"
          >
            {themeOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={mode === option.value}
                onClick={() => setMode(option.value)}
                className={cn(
                  'flex h-9 items-center justify-center gap-2 rounded text-xs font-medium transition-colors cursor-pointer',
                  mode === option.value
                    ? 'bg-elevated text-text-primary'
                    : 'text-text-muted hover:text-text-primary',
                )}
              >
                {option.icon}
                <span>{option.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2 border-t border-border-subtle pt-4">
          <p className="text-sm font-medium text-text-primary">Vista por defecto del inbox</p>
          <div
            role="group"
            aria-label="Seleccionar vista por defecto del inbox"
            className="grid max-w-xs grid-cols-2 gap-1 rounded-md border border-border-subtle bg-canvas p-1"
          >
            <button
              type="button"
              aria-pressed={defaultViewMode === 'grid'}
              onClick={() => handleViewModeChange('grid')}
              className={cn(
                'flex h-9 items-center justify-center gap-2 rounded text-xs font-medium transition-colors cursor-pointer',
                defaultViewMode === 'grid'
                  ? 'bg-elevated text-text-primary'
                  : 'text-text-muted hover:text-text-primary',
              )}
            >
              <LayoutGrid className="h-4 w-4" aria-hidden="true" />
              <span>Grilla</span>
            </button>
            <button
              type="button"
              aria-pressed={defaultViewMode === 'list'}
              onClick={() => handleViewModeChange('list')}
              className={cn(
                'flex h-9 items-center justify-center gap-2 rounded text-xs font-medium transition-colors cursor-pointer',
                defaultViewMode === 'list'
                  ? 'bg-elevated text-text-primary'
                  : 'text-text-muted hover:text-text-primary',
              )}
            >
              <List className="h-4 w-4" aria-hidden="true" />
              <span>Lista</span>
            </button>
          </div>
        </div>
      </section>

      <section
        aria-labelledby="session-section-heading"
        className="flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-5 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="space-y-1">
          <h2 id="session-section-heading" className="text-sm font-semibold text-text-primary">
            Sesión
          </h2>
          <p className="text-xs text-text-muted">
            Cierra la sesión y limpia la caché local de este dispositivo.
          </p>
        </div>

        <Button variant="secondary" onClick={() => signOut()}>
          <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Cerrar sesión</span>
        </Button>
      </section>
    </div>
  );
}