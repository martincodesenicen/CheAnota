import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Copy,
  ExternalLink,
  RefreshCw,
  Send,
  Unlink,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAuth } from '@/app/AuthProvider';
import { isApiError } from '@/common/api/errors';
import type { TelegramLinkResponse } from '@/common/api/types';
import { Badge, Button, ConfirmDialog, Skeleton, useToast } from '@/common/components';
import { detectBrowserTimeZone, formatDateInTimeZone } from '@/common/lib/format';
import {
  createTelegramLink,
  getTelegramStatus,
  sendTelegramTest,
  settingsQueryKeys,
  unlinkTelegram,
} from './api';

export function TelegramSection() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { notify } = useToast();
  const timeZoneId = user?.timeZoneId ?? detectBrowserTimeZone();

  const [pendingLink, setPendingLink] = useState<TelegramLinkResponse | null>(null);
  const [unlinkOpen, setUnlinkOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!pendingLink) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, [pendingLink]);

  const hasActivePendingLink =
    pendingLink !== null && Date.parse(pendingLink.expiresAtUtc) > nowMs;

  const statusQuery = useQuery({
    queryKey: settingsQueryKeys.telegram,
    queryFn: ({ signal }) => getTelegramStatus(signal),
    refetchInterval: (query) => {
      const data = query.state.data;
      if (data?.linked) return false;
      const now = Date.now();
      const hasToken =
        (pendingLink !== null && Date.parse(pendingLink.expiresAtUtc) > now) ||
        (data?.hasPendingLink &&
          data.pendingLinkExpiresAtUtc !== null &&
          Date.parse(data.pendingLinkExpiresAtUtc) > now);
      return hasToken ? 3000 : false;
    },
  });

  useEffect(() => {
    if (statusQuery.data?.linked && pendingLink !== null) {
      setPendingLink(null);
      notify('Telegram vinculado.', 'ok');
    }
  }, [statusQuery.data?.linked, pendingLink, notify]);

  const linkMutation = useMutation({
    mutationFn: () => createTelegramLink(),
    onSuccess: async (data) => {
      setNowMs(Date.now());
      setPendingLink(data);
      await queryClient.invalidateQueries({ queryKey: settingsQueryKeys.telegram });
    },
    onError: (error) => {
      notify(
        isApiError(error)
          ? error.detail ?? error.title
          : 'No se pudo generar el enlace de vinculación.',
        'danger',
      );
    },
  });

  const testMutation = useMutation({
    mutationFn: () => sendTelegramTest(),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: settingsQueryKeys.telegram });
      notify('Notificación de prueba enviada a tu Telegram.', 'ok');
    },
    onError: async (error) => {
      await queryClient.invalidateQueries({ queryKey: settingsQueryKeys.telegram });
      notify(
        isApiError(error)
          ? error.detail ?? error.title
          : 'No se pudo enviar la notificación de prueba.',
        'danger',
      );
    },
  });

  const unlinkMutation = useMutation({
    mutationFn: () => unlinkTelegram(),
    onSuccess: async () => {
      setPendingLink(null);
      setUnlinkOpen(false);
      await queryClient.invalidateQueries({ queryKey: settingsQueryKeys.telegram });
      notify('Telegram desvinculado.', 'ok');
    },
    onError: (error) => {
      notify(
        isApiError(error)
          ? error.detail ?? error.title
          : 'No se pudo desvincular Telegram.',
        'danger',
      );
    },
  });

  async function handleCopyLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      notify('Enlace copiado.', 'ok');
    } catch {
      notify('No se pudo copiar el enlace.', 'danger');
    }
  }

  const status = statusQuery.data;

  return (
    <section
      aria-labelledby="telegram-section-heading"
      className="space-y-4 rounded-lg border border-border-subtle bg-surface p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <h2 id="telegram-section-heading" className="text-sm font-semibold text-text-primary">
            Notificaciones en Telegram
          </h2>
          <p className="text-xs text-text-muted">
            Vinculá tu chat privado para enviar una prueba inmediata y recibir el resumen diario a las 08:00 AM (hora Argentina).
          </p>
        </div>

        {status && (
          <Badge
            tone={
              status.linked && status.isEnabled
                ? 'ok'
                : status.linked && !status.isEnabled
                  ? 'warn'
                  : 'neutral'
            }
          >
            {status.linked
              ? status.isEnabled
                ? 'Vinculado'
                : 'Pausado'
              : 'Sin vincular'}
          </Badge>
        )}
      </div>

      {statusQuery.isPending ? (
        <div className="space-y-2.5" aria-busy="true" aria-label="Cargando estado de Telegram">
          <Skeleton className="h-4 w-56" />
          <Skeleton className="h-9 w-40" />
        </div>
      ) : statusQuery.isError ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-danger-border bg-danger-bg px-3 py-2.5 text-sm text-danger-text"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>No se pudo consultar el estado de Telegram.</p>
        </div>
      ) : !status?.botConfigured ? (
        <p className="text-sm text-text-secondary">
          El bot de Telegram todavía no está habilitado en este servidor.
        </p>
      ) : status.linked ? (
        <div className="space-y-4">
          <dl className="divide-y divide-border-subtle text-sm">
            {status.externalUsername && (
              <div className="flex flex-col gap-1 py-2 sm:flex-row sm:items-center sm:justify-between">
                <dt className="text-text-muted">Usuario</dt>
                <dd className="font-mono text-xs text-text-primary">
                  @{status.externalUsername}
                </dd>
              </div>
            )}
            {status.linkedAtUtc && (
              <div className="flex flex-col gap-1 py-2 sm:flex-row sm:items-center sm:justify-between">
                <dt className="text-text-muted">Vinculado el</dt>
                <dd className="text-xs text-text-secondary tabular-nums">
                  {formatDateInTimeZone(status.linkedAtUtc, timeZoneId, true)}
                </dd>
              </div>
            )}
            {status.lastTestSentAtUtc && (
              <div className="flex flex-col gap-1 py-2 sm:flex-row sm:items-center sm:justify-between">
                <dt className="text-text-muted">Última prueba</dt>
                <dd className="text-xs text-text-secondary tabular-nums">
                  {formatDateInTimeZone(status.lastTestSentAtUtc, timeZoneId, true)}
                </dd>
              </div>
            )}
          </dl>

          {!status.isEnabled && (
            <p className="rounded-md border border-border-subtle bg-canvas px-3 py-2 text-xs text-text-secondary">
              No se pudieron entregar mensajes a tu chat. Desbloqueá el bot en Telegram y enviá una prueba o volvé a vincularlo.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              loading={testMutation.isPending}
              disabled={unlinkMutation.isPending}
              onClick={() => testMutation.mutate()}
            >
              {!testMutation.isPending && (
                <Send className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>{testMutation.isPending ? 'Enviando...' : 'Enviar prueba'}</span>
            </Button>

            <Button
              variant="ghost"
              size="sm"
              disabled={testMutation.isPending || unlinkMutation.isPending}
              onClick={() => setUnlinkOpen(true)}
              className="text-text-muted hover:text-danger-text"
            >
              <Unlink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Desvincular</span>
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {pendingLink && hasActivePendingLink ? (
            <div className="space-y-3 rounded-md border border-border-subtle bg-canvas p-3.5">
              <p className="text-sm text-text-primary">
                Abrí el enlace en Telegram y tocá <strong>Iniciar</strong>. Esta vista se actualiza sola.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={pendingLink.deepLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-subtle bg-elevated px-3 text-xs font-medium text-text-primary transition-colors hover:bg-hover"
                >
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Abrir @{status.botUsername}</span>
                </a>

                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => handleCopyLink(pendingLink.deepLink)}
                >
                  <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Copiar enlace</span>
                </Button>

                <Button
                  variant="ghost"
                  size="sm"
                  loading={statusQuery.isFetching}
                  onClick={() => statusQuery.refetch()}
                >
                  {!statusQuery.isFetching && (
                    <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>Verificar</span>
                </Button>
              </div>
              <p className="text-xs text-text-muted tabular-nums">
                Expira: {formatDateInTimeZone(pendingLink.expiresAtUtc, timeZoneId, true)}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {pendingLink && !hasActivePendingLink && (
                <p className="text-xs text-text-muted">
                  El enlace anterior expiró. Generá uno nuevo para vincular tu cuenta.
                </p>
              )}
              <Button
                variant="primary"
                size="sm"
                loading={linkMutation.isPending}
                onClick={() => linkMutation.mutate()}
              >
                {linkMutation.isPending ? 'Generando enlace...' : 'Vincular Telegram'}
              </Button>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={unlinkOpen}
        title="Desvincular Telegram"
        description="Vas a dejar de recibir recordatorios diarios en este chat hasta que vuelvas a vincularlo."
        confirmLabel="Desvincular"
        destructive
        loading={unlinkMutation.isPending}
        onConfirm={() => unlinkMutation.mutate()}
        onClose={() => {
          if (!unlinkMutation.isPending) setUnlinkOpen(false);
        }}
      />
    </section>
  );
}