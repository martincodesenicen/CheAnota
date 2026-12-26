import {
  Calendar,
  CheckSquare,
  Inbox,
  Link2,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  StickyNote,
  Sun,
  Tag,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router';
import { Button, Input } from '@/common/components';
import { cn } from '@/common/lib/cn';
import { CaptureContext } from '@/features/inbox/CaptureContext';
import { CaptureModal } from '@/features/inbox/CaptureModal';
import { useAuth } from './AuthProvider';
import { useTheme } from './ThemeProvider';
import type { ThemeMode } from './ThemeProvider';

interface NavItemProps {
  to: string;
  label: string;
  icon: ReactNode;
  active?: boolean;
  onNavigate?: () => void;
}

function SidebarLink({ to, label, icon, active, onNavigate }: NavItemProps) {
  if (typeof active === 'boolean') {
    return (
      <Link
        to={to}
        onClick={onNavigate}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'flex min-h-9 items-center gap-2.5 rounded-md px-2.5 text-sm font-medium transition-colors',
          active
            ? 'bg-accent-soft text-accent-text'
            : 'text-text-secondary hover:bg-hover hover:text-text-primary',
        )}
      >
        {icon}
        <span className="truncate">{label}</span>
      </Link>
    );
  }

  return (
    <NavLink
      to={to}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          'flex min-h-9 items-center gap-2.5 rounded-md px-2.5 text-sm font-medium transition-colors',
          isActive
            ? 'bg-accent-soft text-accent-text'
            : 'text-text-secondary hover:bg-hover hover:text-text-primary',
        )
      }
    >
      {icon}
      <span className="truncate">{label}</span>
    </NavLink>
  );
}

const themeOptions: Array<{ value: ThemeMode; label: string; icon: ReactNode }> = [
  { value: 'light', label: 'Claro', icon: <Sun className="h-3.5 w-3.5" aria-hidden="true" /> },
  { value: 'dark', label: 'Oscuro', icon: <Moon className="h-3.5 w-3.5" aria-hidden="true" /> },
  {
    value: 'system',
    label: 'Sistema',
    icon: <Monitor className="h-3.5 w-3.5" aria-hidden="true" />,
  },
];

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { mode, setMode } = useTheme();
  const { user, signOut } = useAuth();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const activeType = location.pathname === '/inbox' ? searchParams.get('type') : null;

  function handleSignOut() {
    onNavigate?.();
    signOut();
  }

  return (
    <div className="flex h-full flex-col bg-surface">
      <div className="flex h-14 items-center gap-2.5 border-b border-border-subtle px-4">
        <img
          src="/logo.png"
          alt="Logo de CheAnota"
          className="h-7 w-7 rounded object-contain"
        />
        <span className="text-sm font-semibold tracking-tight text-text-primary">
          CheAnota
        </span>
      </div>

      <nav aria-label="Navegación principal" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        <div className="space-y-1">
          <SidebarLink
            to="/today"
            label="Hoy"
            icon={<Calendar className="h-4 w-4 shrink-0" aria-hidden="true" />}
            onNavigate={onNavigate}
          />
          <SidebarLink
            to="/inbox"
            label="Inbox"
            active={location.pathname === '/inbox' && !activeType}
            icon={<Inbox className="h-4 w-4 shrink-0" aria-hidden="true" />}
            onNavigate={onNavigate}
          />
          <SidebarLink
            to="/tags"
            label="Etiquetas"
            icon={<Tag className="h-4 w-4 shrink-0" aria-hidden="true" />}
            onNavigate={onNavigate}
          />
          <SidebarLink
            to="/rules"
            label="Reglas"
            icon={<SlidersHorizontal className="h-4 w-4 shrink-0" aria-hidden="true" />}
            onNavigate={onNavigate}
          />
        </div>

        <div className="space-y-1">
          <p className="px-2.5 pb-1 text-xs font-medium text-text-muted">Por tipo</p>
          <SidebarLink
            to="/inbox?type=Note"
            label="Notas"
            active={activeType === 'Note'}
            icon={<StickyNote className="h-4 w-4 shrink-0" aria-hidden="true" />}
            onNavigate={onNavigate}
          />
          <SidebarLink
            to="/inbox?type=Task"
            label="Tareas"
            active={activeType === 'Task'}
            icon={<CheckSquare className="h-4 w-4 shrink-0" aria-hidden="true" />}
            onNavigate={onNavigate}
          />
          <SidebarLink
            to="/inbox?type=Link"
            label="Links"
            active={activeType === 'Link'}
            icon={<Link2 className="h-4 w-4 shrink-0" aria-hidden="true" />}
            onNavigate={onNavigate}
          />
        </div>
      </nav>

      <div className="space-y-3 border-t border-border-subtle p-3">
        <div
          role="group"
          aria-label="Tema de interfaz"
          className="grid grid-cols-3 gap-1 rounded-md border border-border-subtle bg-canvas p-0.5"
        >
          {themeOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setMode(option.value)}
              aria-pressed={mode === option.value}
              title={option.label}
              className={cn(
                'flex h-7 items-center justify-center rounded text-xs font-medium transition-colors cursor-pointer',
                mode === option.value
                  ? 'bg-elevated text-text-primary'
                  : 'text-text-muted hover:text-text-primary',
              )}
            >
              {option.icon}
              <span className="sr-only">{option.label}</span>
            </button>
          ))}
        </div>

        <SidebarLink
          to="/settings"
          label="Cuenta"
          icon={<Settings className="h-4 w-4 shrink-0" aria-hidden="true" />}
          onNavigate={onNavigate}
        />

        {user && (
          <p
            className="truncate px-2.5 text-xs text-text-muted"
            title={user.email}
          >
            {user.email}
          </p>
        )}

        <Button
          variant="ghost"
          size="sm"
          onClick={handleSignOut}
          className="w-full justify-start gap-2.5 px-2.5 text-text-secondary"
        >
          <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Cerrar sesión</span>
        </Button>
      </div>
    </div>
  );
}

export function AppShell() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const searchInputRef = useRef<HTMLInputElement>(null);

  const currentQuery = location.pathname === '/inbox' ? (searchParams.get('q') ?? '') : '';

  const openCapture = useCallback(() => {
    setDrawerOpen(false);
    setCaptureOpen(true);
  }, []);

  const captureContextValue = useMemo(() => ({ openCapture }), [openCapture]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (document.querySelector('dialog[open]')) return;

      const target = event.target as HTMLElement | null;
      const isEditing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;

      if (event.key === '/' && !isEditing && !drawerOpen) {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
      if (event.key.toLowerCase() === 'c' && !isEditing && !drawerOpen) {
        event.preventDefault();
        setCaptureOpen(true);
      }
      if (event.key === 'Escape' && drawerOpen) {
        setDrawerOpen(false);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [drawerOpen]);

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const raw = String(formData.get('q') ?? '').trim().slice(0, 200);
    const next = new URLSearchParams(location.pathname === '/inbox' ? searchParams : undefined);
    if (raw) {
      next.set('q', raw);
    } else {
      next.delete('q');
    }
    next.set('page', '1');
    navigate(`/inbox?${next.toString()}`);
  }

  return (
    <CaptureContext.Provider value={captureContextValue}>
      <div className="min-h-screen bg-canvas text-text-primary lg:grid lg:grid-cols-[240px_minmax(0,1fr)]">
        <aside className="hidden border-r border-border-subtle lg:sticky lg:top-0 lg:block lg:h-screen">
          <SidebarContent />
        </aside>

        {drawerOpen && (
          <div
            className="fixed inset-0 z-40 flex lg:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Menú de navegación"
          >
            <button
              type="button"
              aria-label="Cerrar menú"
              onClick={() => setDrawerOpen(false)}
              className="fixed inset-0 bg-[var(--overlay-scrim)] cursor-pointer"
            />
            <div className="relative z-10 flex h-full w-64 max-w-[85vw] flex-col border-r border-border-subtle bg-surface shadow-[var(--shadow-overlay)]">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setDrawerOpen(false)}
                aria-label="Cerrar menú"
                className="absolute top-2.5 right-2.5 min-h-[44px] min-w-[44px]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
              <SidebarContent onNavigate={() => setDrawerOpen(false)} />
            </div>
          </div>
        )}

        <div className="flex min-h-screen min-w-0 flex-col">
          <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-border-subtle bg-canvas/95 px-4 backdrop-blur lg:px-6">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setDrawerOpen(true)}
              aria-label="Abrir menú"
              className="min-h-[44px] min-w-[44px] lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </Button>

            <form
              role="search"
              onSubmit={handleSearchSubmit}
              className="relative flex max-w-md flex-1 items-center"
            >
              <Search
                className="pointer-events-none absolute left-2.5 h-4 w-4 text-text-muted"
                aria-hidden="true"
              />
              <Input
                ref={searchInputRef}
                key={`${location.pathname}-${currentQuery}`}
                type="search"
                name="q"
                maxLength={200}
                defaultValue={currentQuery}
                placeholder="Buscar notas, tareas o links"
                aria-label="Buscar en inbox"
                className="pl-8"
              />
            </form>

            <div className="ml-auto flex items-center gap-2">
              <Button variant="primary" onClick={openCapture}>
                <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Capturar</span>
              </Button>
            </div>
          </header>

          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 lg:px-6">
            <Outlet />
          </main>
        </div>

        <CaptureModal open={captureOpen} onClose={() => setCaptureOpen(false)} />
      </div>
    </CaptureContext.Provider>
  );
}