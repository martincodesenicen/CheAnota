import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  Check,
  CheckSquare,
  Clock,
  Folder,
  Link2,
  StickyNote,
  Tag,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { isApiError } from '@/common/api/errors';
import type { InboxItem, ItemStatus, ItemType } from '@/common/api/types';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Skeleton,
  useToast,
} from '@/common/components';
import {
  extractHostname,
  formatDateInTimeZone,
  formatLocalDate,
  isSafeHttpUrl,
} from '@/common/lib/format';
import {
  getTodayItems,
  inboxQueryKeys,
  patchInboxItemStatus,
} from '@/features/inbox/api';
import { useCaptureModal } from '@/features/inbox/CaptureContext';
import {
  classificationStatusLabels,
  classificationStatusTones,
  itemTypeLabels,
} from '@/features/inbox/labels';

function TypeIcon({ type }: { type: ItemType }) {
  if (type === 'Task') {
    return <CheckSquare className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
  if (type === 'Link') {
    return <Link2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
  return <StickyNote className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
}

interface PendingAction {
  id: string;
  status: ItemStatus;
}

interface TodayItemCardProps {
  item: InboxItem;
  timeZoneId: string;
  isOverdue: boolean;
  pendingAction: PendingAction | null;
  onChangeStatus: (id: string, status: ItemStatus) => void;
}

function TodayItemCard({
  item,
  timeZoneId,
  isOverdue,
  pendingAction,
  onChangeStatus,
}: TodayItemCardProps) {
  const hostname = extractHostname(item.url);
  const hasSafeUrl = isSafeHttpUrl(item.url);
  const isBusy = pendingAction?.id === item.id;
  const isCompleting = isBusy && pendingAction?.status === 'Completed';
  const isArchiving = isBusy && pendingAction?.status === 'Archived';

  return (
    <article className="flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4 transition-colors hover:border-border-strong">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="neutral" className="gap-1">
          <TypeIcon type={item.type} />
          <span>{itemTypeLabels[item.type]}</span>
        </Badge>

        {item.classificationStatus !== 'Classified' && (
          <Badge tone={classificationStatusTones[item.classificationStatus]}>
            {classificationStatusLabels[item.classificationStatus]}
          </Badge>
        )}

        {item.dueDateUtc && (
          <span
            className={
              isOverdue
                ? 'ml-auto inline-flex items-center gap-1 text-xs font-medium text-danger-text tabular-nums'
                : 'ml-auto inline-flex items-center gap-1 text-xs text-text-secondary tabular-nums'
            }
          >
            <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{formatDateInTimeZone(item.dueDateUtc, timeZoneId, true)}</span>
          </span>
        )}
      </div>

      <div className="space-y-1">
        <h3 className="text-sm font-semibold text-text-primary leading-snug">
          <Link
            to={`/inbox/${item.id}`}
            className="hover:text-accent-text hover:underline"
          >
            {item.title}
          </Link>
        </h3>
        {item.summary && (
          <p className="line-clamp-2 text-sm text-text-secondary">{item.summary}</p>
        )}
      </div>

      {hasSafeUrl && hostname && (
        <a
          href={item.url!}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex w-fit items-center gap-1.5 font-mono text-xs text-accent-text hover:underline"
        >
          <Link2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate max-w-full">{hostname}</span>
        </a>
      )}

      {(item.listName || item.tags.length > 0) && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-text-secondary">
          {item.listName && (
            <Link
              to={`/inbox?list=${encodeURIComponent(item.listName)}`}
              className="inline-flex items-center gap-1 rounded border border-border-subtle bg-canvas px-1.5 py-0.5 hover:border-border-strong hover:text-text-primary"
            >
              <Folder className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{item.listName}</span>
            </Link>
          )}
          {item.tags.map((tag) => (
            <Link
              key={tag}
              to={`/inbox?tag=${encodeURIComponent(tag)}`}
              className="inline-flex items-center gap-1 rounded border border-border-subtle bg-hover px-1.5 py-0.5 hover:border-border-strong hover:text-text-primary"
            >
              <Tag className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{tag}</span>
            </Link>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border-subtle pt-3">
        <Button
          variant="ghost"
          size="sm"
          loading={isArchiving}
          disabled={isBusy}
          onClick={() => onChangeStatus(item.id, 'Archived')}
        >
          {!isArchiving && <Archive className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
          <span>Archivar</span>
        </Button>
        <Button
          variant="secondary"
          size="sm"
          loading={isCompleting}
          disabled={isBusy}
          onClick={() => onChangeStatus(item.id, 'Completed')}
        >
          {!isCompleting && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
          <span>Completar</span>
        </Button>
      </div>
    </article>
  );
}

function TodaySkeleton() {
  return (
    <div className="space-y-8" aria-busy="true" aria-label="Cargando vencimientos de hoy">
      <div className="space-y-2">
        <Skeleton className="h-7 w-28" />
        <Skeleton className="h-4 w-64" />
      </div>

      {[0, 1].map((group) => (
        <div key={group} className="space-y-3">
          <Skeleton className="h-5 w-32" />
          <div className="grid gap-3 md:grid-cols-2">
            {[0, 1].map((card) => (
              <div
                key={card}
                className="space-y-3 rounded-lg border border-border-subtle bg-surface p-4"
              >
                <div className="flex items-center justify-between">
                  <Skeleton className="h-5 w-16" />
                  <Skeleton className="h-4 w-28" />
                </div>
                <div className="space-y-2">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3.5 w-full" />
                </div>
                <div className="flex justify-end gap-2 border-t border-border-subtle pt-3">
                  <Skeleton className="h-8 w-24" />
                  <Skeleton className="h-8 w-28" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function TodayPage() {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { openCapture } = useCaptureModal();
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);

  const todayQuery = useQuery({
    queryKey: inboxQueryKeys.today,
    queryFn: ({ signal }) => getTodayItems(signal),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: ItemStatus }) =>
      patchInboxItemStatus(id, { status }),
    onMutate: (variables) => {
      setPendingAction(variables);
    },
    onSuccess: async (_updated, variables) => {
      await queryClient.invalidateQueries({ queryKey: inboxQueryKeys.all });
      notify(
        variables.status === 'Completed'
          ? 'Ítem marcado como completado.'
          : 'Ítem archivado.',
        'ok',
      );
    },
    onError: (error) => {
      notify(
        isApiError(error) ? error.title : 'No se pudo actualizar el estado.',
        'danger',
      );
    },
    onSettled: () => {
      setPendingAction(null);
    },
  });

  if (todayQuery.isPending) {
    return <TodaySkeleton />;
  }

  if (todayQuery.isError) {
    const description = isApiError(todayQuery.error)
      ? todayQuery.error.detail ?? todayQuery.error.title
      : 'Verificá que la API esté disponible.';
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-semibold tracking-tight text-text-primary">Hoy</h1>
        <ErrorState
          title="No se pudieron cargar tus vencimientos."
          description={description}
          onRetry={() => todayQuery.refetch()}
        />
      </div>
    );
  }

  const { localDate, timeZoneId, overdue, dueToday } = todayQuery.data;
  const formattedLocalDate = formatLocalDate(localDate);
  const isEmpty = overdue.length === 0 && dueToday.length === 0;

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="text-xl font-semibold tracking-tight text-text-primary">Hoy</h1>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-text-secondary">
          <span className="capitalize">{formattedLocalDate}</span>
          <span className="font-mono text-xs text-text-muted">{timeZoneId}</span>
        </p>
      </header>

      {isEmpty ? (
        <EmptyState
          title="Sin pendientes vencidos ni para hoy"
          description="Cuando captures una tarea o nota con fecha límite para hoy o días anteriores, va a aparecer acá."
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button variant="primary" onClick={openCapture}>
                Capturar
              </Button>
              <Link
                to="/inbox"
                className="inline-flex h-9 items-center justify-center rounded-md border border-border-subtle bg-elevated px-3.5 text-sm font-medium text-text-primary transition-colors hover:border-border-strong hover:bg-hover"
              >
                Ver inbox
              </Link>
            </div>
          }
        />
      ) : (
        <div className="space-y-8">
          {overdue.length > 0 && (
            <section aria-labelledby="overdue-heading" className="space-y-3">
              <div className="flex items-center gap-2 border-b border-border-subtle pb-2">
                <h2
                  id="overdue-heading"
                  className="text-sm font-semibold text-text-primary"
                >
                  Vencidos
                </h2>
                <Badge tone="danger" className="tabular-nums">
                  {overdue.length}
                </Badge>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {overdue.map((item) => (
                  <TodayItemCard
                    key={item.id}
                    item={item}
                    timeZoneId={timeZoneId}
                    isOverdue
                    pendingAction={pendingAction}
                    onChangeStatus={(id, status) => statusMutation.mutate({ id, status })}
                  />
                ))}
              </div>
            </section>
          )}

          {dueToday.length > 0 && (
            <section aria-labelledby="due-today-heading" className="space-y-3">
              <div className="flex items-center gap-2 border-b border-border-subtle pb-2">
                <h2
                  id="due-today-heading"
                  className="text-sm font-semibold text-text-primary"
                >
                  Vencen hoy
                </h2>
                <Badge tone="neutral" className="tabular-nums">
                  {dueToday.length}
                </Badge>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {dueToday.map((item) => (
                  <TodayItemCard
                    key={item.id}
                    item={item}
                    timeZoneId={timeZoneId}
                    isOverdue={false}
                    pendingAction={pendingAction}
                    onChangeStatus={(id, status) => statusMutation.mutate({ id, status })}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}