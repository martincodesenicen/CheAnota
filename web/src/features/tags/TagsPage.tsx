import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Search, Tag, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { isApiError } from '@/common/api/errors';
import type { TagItem } from '@/common/api/types';
import {
  Button,
  EmptyState,
  ErrorState,
  Input,
  Label,
  Modal,
  Select,
  Skeleton,
  useToast,
} from '@/common/components';
import { inboxQueryKeys } from '@/features/inbox/api';
import { deleteTag, getTags, tagsQueryKeys } from './api';

type TagSortOption = 'count' | 'name';

function TagsSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Cargando etiquetas"
      className="divide-y divide-border-subtle rounded-lg border border-border-subtle bg-surface"
    >
      {[0, 1, 2, 3, 4].map((index) => (
        <div
          key={index}
          className="flex items-center justify-between gap-4 px-4 py-3.5"
        >
          <div className="flex items-center gap-2.5">
            <Skeleton className="h-4 w-4" />
            <Skeleton className="h-4 w-32" />
          </div>
          <div className="flex items-center gap-4">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-8 w-8" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function TagsPage() {
  const queryClient = useQueryClient();
  const { notify } = useToast();

  const [filterText, setFilterText] = useState('');
  const [sortBy, setSortBy] = useState<TagSortOption>('count');
  const [deleteTarget, setDeleteTarget] = useState<TagItem | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const tagsQuery = useQuery({
    queryKey: tagsQueryKeys.list,
    queryFn: ({ signal }) => getTags(signal),
  });

  const filteredTags = useMemo(() => {
    const items = tagsQuery.data ?? [];
    const term = filterText.trim().toLowerCase();
    const matched = term
      ? items.filter((tag) => tag.name.toLowerCase().includes(term))
      : items;

    return [...matched].sort((a, b) => {
      if (sortBy === 'count' && b.itemCount !== a.itemCount) {
        return b.itemCount - a.itemCount;
      }
      return a.name.localeCompare(b.name, 'es');
    });
  }, [tagsQuery.data, filterText, sortBy]);

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteTag(id),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: tagsQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: inboxQueryKeys.all }),
      ]);
      setDeleteTarget(null);
      setDeleteError(null);
      notify('Etiqueta eliminada.', 'ok');
    },
    onError: async (error) => {
      if (isApiError(error) && error.status === 404) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: tagsQueryKeys.all }),
          queryClient.invalidateQueries({ queryKey: inboxQueryKeys.all }),
        ]);
        setDeleteTarget(null);
        setDeleteError(null);
        notify('La etiqueta ya no existe en el servidor.', 'info');
        return;
      }

      setDeleteError(
        isApiError(error)
          ? error.detail ?? error.title
          : 'No se pudo eliminar la etiqueta. Reintentá.',
      );
    },
  });

  const totalCount = tagsQuery.data?.length ?? 0;

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <div className="flex items-baseline gap-3">
          <h1 className="text-xl font-semibold tracking-tight text-text-primary">
            Etiquetas
          </h1>
          {tagsQuery.data && (
            <span className="text-sm text-text-muted tabular-nums">
              {totalCount} {totalCount === 1 ? 'etiqueta' : 'etiquetas'}
            </span>
          )}
        </div>
        <p className="text-sm text-text-secondary">
          Se crean automáticamente al capturar, editar ítems o aplicar reglas. El renombrado masivo todavía no está disponible en la API.
        </p>
      </header>

      {tagsQuery.isPending ? (
        <TagsSkeleton />
      ) : tagsQuery.isError ? (
        <ErrorState
          title="No se pudieron cargar las etiquetas."
          description={
            isApiError(tagsQuery.error)
              ? tagsQuery.error.detail ?? tagsQuery.error.title
              : 'Verificá que la API esté disponible.'
          }
          onRetry={() => tagsQuery.refetch()}
        />
      ) : totalCount === 0 ? (
        <EmptyState
          title="Todavía no hay etiquetas"
          description="Cuando captures notas o asignes etiquetas desde el detalle de un ítem o una regla, van a aparecer acá."
          action={
            <Link
              to="/inbox"
              className="inline-flex h-9 items-center justify-center rounded-md border border-border-subtle bg-elevated px-3.5 text-sm font-medium text-text-primary transition-colors hover:border-border-strong hover:bg-hover"
            >
              Ir al inbox
            </Link>
          }
        />
      ) : (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="relative w-full max-w-sm space-y-1">
              <Label htmlFor="tags-filter-input">Filtrar</Label>
              <div className="relative flex items-center">
                <Search
                  className="pointer-events-none absolute left-2.5 h-4 w-4 text-text-muted"
                  aria-hidden="true"
                />
                <Input
                  id="tags-filter-input"
                  type="search"
                  placeholder="Buscar etiqueta"
                  value={filterText}
                  onChange={(event) => setFilterText(event.target.value)}
                  className="pl-8"
                />
              </div>
            </div>

            <div className="w-full space-y-1 sm:w-44">
              <Label htmlFor="tags-sort-select">Ordenar por</Label>
              <Select
                id="tags-sort-select"
                value={sortBy}
                onChange={(event) => setSortBy(event.target.value as TagSortOption)}
              >
                <option value="count">Más usadas</option>
                <option value="name">Alfabético (A–Z)</option>
              </Select>
            </div>
          </div>

          {filteredTags.length === 0 ? (
            <EmptyState
              title="Ninguna etiqueta coincide con la búsqueda"
              description="Probá con otro término o limpiá el filtro."
              action={
                <Button variant="secondary" onClick={() => setFilterText('')}>
                  Limpiar filtro
                </Button>
              }
            />
          ) : (
            <ul className="divide-y divide-border-subtle rounded-lg border border-border-subtle bg-surface">
              {filteredTags.map((tag) => (
                <li
                  key={tag.id}
                  className="flex items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-hover/30"
                >
                  <Link
                    to={`/inbox?tag=${encodeURIComponent(tag.name)}`}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-sm font-medium text-text-primary hover:text-accent-text hover:underline"
                  >
                    <Tag className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
                    <span className="truncate">{tag.name}</span>
                  </Link>

                  <div className="flex shrink-0 items-center gap-3">
                    <span className="text-xs text-text-secondary tabular-nums">
                      {tag.itemCount} {tag.itemCount === 1 ? 'ítem' : 'ítems'}
                    </span>

                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => {
                        setDeleteError(null);
                        setDeleteTarget(tag);
                      }}
                      aria-label={`Eliminar etiqueta ${tag.name}`}
                      title="Eliminar etiqueta"
                      className="h-8 w-8 text-text-muted hover:text-danger-text"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <Modal
        open={deleteTarget !== null}
        onClose={() => {
          if (deleteMutation.isPending) return;
          setDeleteTarget(null);
          setDeleteError(null);
        }}
        title="Eliminar etiqueta"
        description={
          deleteTarget
            ? `¿Querés eliminar la etiqueta "${deleteTarget.name}"? Se quitará de ${deleteTarget.itemCount} ${deleteTarget.itemCount === 1 ? 'ítem asociado' : 'ítems asociados'}, sin borrar esos ítems.`
            : ''
        }
        dismissible={!deleteMutation.isPending}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={deleteMutation.isPending}
              onClick={() => {
                setDeleteTarget(null);
                setDeleteError(null);
              }}
            >
              Cancelar
            </Button>
            <Button
              variant="danger"
              loading={deleteMutation.isPending}
              onClick={() => {
                if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
              }}
            >
              {deleteMutation.isPending ? 'Eliminando...' : 'Eliminar'}
            </Button>
          </>
        }
      >
        {deleteError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-danger-border bg-danger-bg px-3 py-2.5 text-sm text-danger-text"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>{deleteError}</p>
          </div>
        )}
      </Modal>
    </div>
  );
}