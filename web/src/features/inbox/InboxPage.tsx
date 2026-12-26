import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useAuth } from '@/app/AuthProvider';
import { isApiError } from '@/common/api/errors';
import type {
  ClassificationStatus,
  InboxItem,
  ItemStatus,
  ItemType,
} from '@/common/api/types';
import { Button, EmptyState, ErrorState, useToast } from '@/common/components';
import { cn } from '@/common/lib/cn';
import { detectBrowserTimeZone, normalizeTagInput } from '@/common/lib/format';
import { getTags, tagsQueryKeys } from '@/features/tags/api';
import {
  deleteInboxItem,
  inboxQueryKeys,
  listInboxItems,
  patchInboxItemStatus,
} from './api';
import type { InboxListFilters } from './api';
import { useCaptureModal } from './CaptureContext';
import { InboxConfirmDialog } from './components/InboxConfirmDialog';
import { InboxFiltersBar } from './components/InboxFiltersBar';
import type { InboxViewMode } from './components/InboxFiltersBar';
import {
  InboxItemList,
  InboxListSkeleton,
} from './components/InboxItemViews';
import type { PendingStatusAction } from './components/InboxItemViews';
import { InboxPagination } from './components/InboxPagination';
import {
  classificationStatusOptions,
  itemStatusOptions,
  itemTypeOptions,
} from './labels';

const VIEW_MODE_STORAGE_KEY = 'cheanota.inbox.viewMode';
const DEFAULT_PAGE_SIZE = 24;

function readInitialViewMode(): InboxViewMode {
  try {
    const stored = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
    return stored === 'list' ? 'list' : 'grid';
  } catch {
    return 'grid';
  }
}

function parseFiltersFromSearchParams(params: URLSearchParams): InboxListFilters {
  const rawType = params.get('type');
  const type =
    rawType && itemTypeOptions.includes(rawType as ItemType)
      ? (rawType as ItemType)
      : undefined;

  const rawStatus = params.get('status');
  const status =
    rawStatus && itemStatusOptions.includes(rawStatus as ItemStatus)
      ? (rawStatus as ItemStatus)
      : undefined;

  const rawClassification = params.get('classificationStatus');
  const classificationStatus =
    rawClassification &&
    classificationStatusOptions.includes(rawClassification as ClassificationStatus)
      ? (rawClassification as ClassificationStatus)
      : undefined;

  const rawTag = params.get('tag');
  const tagNormalized = rawTag ? normalizeTagInput(rawTag).slice(0, 64) : '';
  const tag = tagNormalized.length > 0 ? tagNormalized : undefined;

  const rawList = params.get('list')?.trim().slice(0, 100) ?? '';
  const list = rawList.length > 0 ? rawList : undefined;

  const rawQ = params.get('q')?.trim().slice(0, 200) ?? '';
  const q = rawQ.length > 0 ? rawQ : undefined;

  const parsedPage = Number.parseInt(params.get('page') ?? '', 10);
  const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

  const parsedPageSize = Number.parseInt(params.get('pageSize') ?? '', 10);
  const pageSize =
    Number.isFinite(parsedPageSize) && parsedPageSize >= 1 && parsedPageSize <= 100
      ? parsedPageSize
      : DEFAULT_PAGE_SIZE;

  return { type, status, classificationStatus, tag, list, q, page, pageSize };
}

function buildSearchParamsFromFilters(filters: InboxListFilters): URLSearchParams {
  const next = new URLSearchParams();
  if (filters.type) next.set('type', filters.type);
  if (filters.status) next.set('status', filters.status);
  if (filters.classificationStatus) {
    next.set('classificationStatus', filters.classificationStatus);
  }
  if (filters.tag) next.set('tag', filters.tag);
  if (filters.list) next.set('list', filters.list);
  if (filters.q) next.set('q', filters.q);
  if (filters.page > 1) next.set('page', String(filters.page));
  if (filters.pageSize !== DEFAULT_PAGE_SIZE) {
    next.set('pageSize', String(filters.pageSize));
  }
  return next;
}

export function InboxPage() {
  const { user } = useAuth();
  const { openCapture } = useCaptureModal();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [viewMode, setViewMode] = useState<InboxViewMode>(() => readInitialViewMode());
  const [pendingStatus, setPendingStatus] = useState<PendingStatusAction | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<InboxItem | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const timeZoneId = user?.timeZoneId ?? detectBrowserTimeZone();

  const filters = useMemo(
    () => parseFiltersFromSearchParams(searchParams),
    [searchParams],
  );

  const hasActiveFilters = Boolean(
    filters.type ||
      filters.status ||
      filters.classificationStatus ||
      filters.tag ||
      filters.list ||
      filters.q,
  );

  const updateFilters = useCallback(
    (patch: Partial<InboxListFilters>, replace = false) => {
      const merged: InboxListFilters = { ...filters, ...patch };
      setSearchParams(buildSearchParamsFromFilters(merged), { replace });
    },
    [filters, setSearchParams],
  );

  const clearAllFilters = useCallback(() => {
    const cleared: InboxListFilters = {
      page: 1,
      pageSize: filters.pageSize,
    };
    setSearchParams(buildSearchParamsFromFilters(cleared));
  }, [filters.pageSize, setSearchParams]);

  const handleViewModeChange = useCallback((mode: InboxViewMode) => {
    setViewMode(mode);
    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode);
    } catch {
      // Sin persistencia disponible
    }
  }, []);

  const tagsQuery = useQuery({
    queryKey: tagsQueryKeys.list,
    queryFn: ({ signal }) => getTags(signal),
    staleTime: 60_000,
  });

  const inboxQuery = useQuery({
    queryKey: inboxQueryKeys.list(filters),
    queryFn: ({ signal }) => listInboxItems(filters, signal),
    placeholderData: keepPreviousData,
  });

  useEffect(() => {
    if (!inboxQuery.data) return;
    const { totalCount, totalPages, page } = inboxQuery.data;
    if (totalCount > 0 && page > totalPages) {
      updateFilters({ page: Math.max(1, totalPages) }, true);
    }
  }, [inboxQuery.data, updateFilters]);

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: ItemStatus }) =>
      patchInboxItemStatus(id, { status }),
    onMutate: (variables) => {
      setPendingStatus(variables);
    },
    onSuccess: async (_updated, variables) => {
      await queryClient.invalidateQueries({ queryKey: inboxQueryKeys.all });
      const message =
        variables.status === 'Completed'
          ? 'Ítem marcado como completado.'
          : variables.status === 'Archived'
            ? 'Ítem archivado.'
            : 'Ítem vuelto a pendiente.';
      notify(message, 'ok');
    },
    onError: (error) => {
      notify(
        isApiError(error) ? error.detail ?? error.title : 'No se pudo actualizar el estado.',
        'danger',
      );
    },
    onSettled: () => {
      setPendingStatus(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteInboxItem(id),
    onSuccess: async (_data, deletedId) => {
      queryClient.removeQueries({ queryKey: inboxQueryKeys.detail(deletedId) });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: inboxQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: tagsQueryKeys.all }),
      ]);
      setDeleteTarget(null);
      setDeleteError(null);
      notify('Ítem eliminado.', 'ok');
    },
    onError: async (error, deletedId) => {
      if (isApiError(error) && error.status === 404) {
        queryClient.removeQueries({ queryKey: inboxQueryKeys.detail(deletedId) });
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: inboxQueryKeys.all }),
          queryClient.invalidateQueries({ queryKey: tagsQueryKeys.all }),
        ]);
        setDeleteTarget(null);
        setDeleteError(null);
        notify('El ítem ya no existe en el servidor.', 'info');
        return;
      }

      setDeleteError(
        isApiError(error)
          ? error.detail ?? error.title
          : 'No se pudo eliminar el ítem. Reintentá.',
      );
    },
  });

  function handleRequestDelete(item: InboxItem) {
    setDeleteError(null);
    setDeleteTarget(item);
  }

  function handleCloseDeleteDialog() {
    if (deleteMutation.isPending) return;
    setDeleteTarget(null);
    setDeleteError(null);
  }

  const totalCount = inboxQuery.data?.totalCount;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-baseline gap-3">
          <h1 className="text-xl font-semibold tracking-tight text-text-primary">
            Inbox
          </h1>
          {typeof totalCount === 'number' && (
            <span className="text-sm text-text-muted tabular-nums">
              {totalCount} {totalCount === 1 ? 'ítem' : 'ítems'}
            </span>
          )}
        </div>
        {inboxQuery.isFetching && !inboxQuery.isPending && (
          <span role="status" className="text-xs text-text-muted">
            Actualizando...
          </span>
        )}
      </header>

      <InboxFiltersBar
        filters={filters}
        tags={tagsQuery.data ?? []}
        viewMode={viewMode}
        onViewModeChange={handleViewModeChange}
        onUpdateFilters={(patch) => updateFilters(patch)}
        onClearAll={clearAllFilters}
      />

      {inboxQuery.isPending ? (
        <InboxListSkeleton viewMode={viewMode} />
      ) : inboxQuery.isError ? (
        <ErrorState
          title="No se pudo cargar tu inbox."
          description={
            isApiError(inboxQuery.error)
              ? inboxQuery.error.detail ?? inboxQuery.error.title
              : 'Verificá que la API esté disponible.'
          }
          onRetry={() => inboxQuery.refetch()}
        />
      ) : inboxQuery.data.items.length === 0 ? (
        hasActiveFilters ? (
          <EmptyState
            title="Sin resultados para estos filtros"
            description="Probá quitar algún filtro o cambiar el texto de búsqueda."
            action={
              <Button variant="secondary" onClick={clearAllFilters}>
                Limpiar filtros
              </Button>
            }
          />
        ) : (
          <EmptyState
            title="Tu inbox está vacío"
            description="Capturá una nota, una tarea con vencimiento o un link para empezar a organizarlo."
            action={
              <Button variant="primary" onClick={openCapture}>
                Capturar
              </Button>
            }
          />
        )
      ) : (
        <div
          className={cn(
            'space-y-5 transition-opacity',
            inboxQuery.isPlaceholderData && 'opacity-70',
          )}
        >
          <InboxItemList
            items={inboxQuery.data.items}
            viewMode={viewMode}
            timeZoneId={timeZoneId}
            pendingStatus={pendingStatus}
            deletingId={deleteMutation.isPending ? deleteTarget?.id ?? null : null}
            onChangeStatus={(id, status) => statusMutation.mutate({ id, status })}
            onRequestDelete={handleRequestDelete}
            onFilterByTag={(tag) => updateFilters({ tag, page: 1 })}
            onFilterByList={(listName) => updateFilters({ list: listName, page: 1 })}
          />

          <InboxPagination
            page={inboxQuery.data.page}
            pageSize={inboxQuery.data.pageSize}
            totalCount={inboxQuery.data.totalCount}
            totalPages={inboxQuery.data.totalPages}
            hasNextPage={inboxQuery.data.hasNextPage}
            isFetching={inboxQuery.isFetching}
            onPageChange={(nextPage) => updateFilters({ page: nextPage })}
            onPageSizeChange={(nextPageSize) =>
              updateFilters({ pageSize: nextPageSize, page: 1 })
            }
          />
        </div>
      )}

      <InboxConfirmDialog
        open={deleteTarget !== null}
        onClose={handleCloseDeleteDialog}
        title="Eliminar ítem"
        description={
          deleteTarget
            ? `¿Querés eliminar "${deleteTarget.title}" de forma permanente? Esta acción no se puede deshacer.`
            : ''
        }
        confirmLabel="Eliminar"
        pendingLabel="Eliminando..."
        tone="danger"
        loading={deleteMutation.isPending}
        error={deleteError}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
        }}
      />
    </div>
  );
}