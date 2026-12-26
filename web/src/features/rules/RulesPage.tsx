import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Folder, Pencil, Plus, Tag, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { isApiError } from '@/common/api/errors';
import type { RuleItem } from '@/common/api/types';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Modal,
  Skeleton,
  useToast,
} from '@/common/components';
import { cn } from '@/common/lib/cn';
import { itemTypeLabels } from '@/features/inbox/labels';
import { getTags, tagsQueryKeys } from '@/features/tags/api';
import { deleteRule, listRules, patchRuleEnabled, rulesQueryKeys } from './api';
import { RuleFormModal } from './components/RuleFormModal';
import { RuleTesterPanel } from './components/RuleTesterPanel';
import { matchFieldLabels, sortRulesByEvaluationOrder } from './engine';

function RulesSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Cargando reglas"
      className="divide-y divide-border-subtle rounded-lg border border-border-subtle bg-surface"
    >
      {[0, 1, 2].map((index) => (
        <div
          key={index}
          className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex-1 space-y-2">
            <div className="flex items-center gap-2">
              <Skeleton className="h-4 w-44" />
              <Skeleton className="h-5 w-16" />
            </div>
            <Skeleton className="h-3.5 w-64" />
            <div className="flex gap-2">
              <Skeleton className="h-5 w-20" />
              <Skeleton className="h-5 w-24" />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-6 w-10 rounded-full" />
            <Skeleton className="h-8 w-8" />
            <Skeleton className="h-8 w-8" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function RulesPage() {
  const queryClient = useQueryClient();
  const { notify } = useToast();

  const [formOpen, setFormOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<RuleItem | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RuleItem | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const rulesQuery = useQuery({
    queryKey: rulesQueryKeys.list,
    queryFn: ({ signal }) => listRules(signal),
  });

  const tagsQuery = useQuery({
    queryKey: tagsQueryKeys.list,
    queryFn: ({ signal }) => getTags(signal),
    staleTime: 60_000,
  });

  const orderedRules = useMemo(
    () => (rulesQuery.data ? sortRulesByEvaluationOrder(rulesQuery.data) : []),
    [rulesQuery.data],
  );

  const toggleMutation = useMutation({
    mutationFn: ({ id, isEnabled }: { id: string; isEnabled: boolean }) =>
      patchRuleEnabled(id, { isEnabled }),
    onMutate: ({ id }) => {
      setTogglingId(id);
    },
    onSuccess: (updated) => {
      queryClient.setQueryData<RuleItem[]>(rulesQueryKeys.list, (current) =>
        current
          ? current.map((item) => (item.id === updated.id ? updated : item))
          : [updated],
      );
      notify(updated.isEnabled ? 'Regla activada.' : 'Regla pausada.', 'ok');
    },
    onError: (error) => {
      notify(
        isApiError(error)
          ? error.detail ?? error.title
          : 'No se pudo cambiar el estado de la regla.',
        'danger',
      );
    },
    onSettled: () => {
      setTogglingId(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteRule(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: rulesQueryKeys.all });
      setDeleteTarget(null);
      setDeleteError(null);
      notify('Regla eliminada.', 'ok');
    },
    onError: async (error) => {
      if (isApiError(error) && error.status === 404) {
        await queryClient.invalidateQueries({ queryKey: rulesQueryKeys.all });
        setDeleteTarget(null);
        setDeleteError(null);
        notify('La regla ya no existe en el servidor.', 'info');
        return;
      }

      setDeleteError(
        isApiError(error)
          ? error.detail ?? error.title
          : 'No se pudo eliminar la regla. Reintentá.',
      );
    },
  });

  function openCreateModal() {
    setEditingRule(null);
    setFormOpen(true);
  }

  function openEditModal(rule: RuleItem) {
    setEditingRule(rule);
    setFormOpen(true);
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold tracking-tight text-text-primary">
            Reglas automáticas
          </h1>
          <p className="text-sm text-text-secondary">
            Se evalúan de mayor a menor prioridad. Para tipo y lista gana la primera coincidencia; las etiquetas se acumulan.
          </p>
        </div>

        <Button variant="primary" onClick={openCreateModal}>
          <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Nueva regla</span>
        </Button>
      </header>

      {rulesQuery.isPending ? (
        <RulesSkeleton />
      ) : rulesQuery.isError ? (
        <ErrorState
          title="No se pudieron cargar las reglas."
          description={
            isApiError(rulesQuery.error)
              ? rulesQuery.error.detail ?? rulesQuery.error.title
              : 'Verificá que la API esté disponible.'
          }
          onRetry={() => rulesQuery.refetch()}
        />
      ) : orderedRules.length === 0 ? (
        <EmptyState
          title="Todavía no tenés reglas configuradas"
          description="Creá una regla para asignar tipo, lista o etiqueta según palabras clave o dominios de URL."
          action={
            <Button variant="primary" onClick={openCreateModal}>
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Nueva regla</span>
            </Button>
          }
        />
      ) : (
        <div className="space-y-5">
          <div className="divide-y divide-border-subtle rounded-lg border border-border-subtle bg-surface">
            {orderedRules.map((rule) => {
              const isToggling = togglingId === rule.id;
              return (
                <article
                  key={rule.id}
                  className={cn(
                    'flex flex-col gap-3 px-4 py-4 transition-colors hover:bg-hover/30 sm:flex-row sm:items-center sm:justify-between sm:gap-4',
                    !rule.isEnabled && 'opacity-70',
                  )}
                >
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-semibold text-text-primary">
                        {rule.name}
                      </h2>
                      <Badge tone="neutral" className="tabular-nums">
                        Prioridad {rule.priority}
                      </Badge>
                      {!rule.isEnabled && <Badge tone="neutral">Pausada</Badge>}
                    </div>

                    <p className="text-xs text-text-secondary">
                      <span className="text-text-muted">
                        {matchFieldLabels[rule.matchField]}:{' '}
                      </span>
                      <span
                        className={
                          rule.matchField === 'UrlDomain'
                            ? 'font-mono text-text-primary'
                            : 'text-text-primary'
                        }
                      >
                        {rule.matchPattern}
                      </span>
                    </p>

                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      {rule.overrideType && (
                        <Badge tone="neutral">
                          Tipo: {itemTypeLabels[rule.overrideType]}
                        </Badge>
                      )}
                      {rule.assignListName && (
                        <span className="inline-flex items-center gap-1 rounded border border-border-subtle bg-canvas px-1.5 py-0.5 text-text-secondary">
                          <Folder className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>{rule.assignListName}</span>
                        </span>
                      )}
                      {rule.assignTagName && (
                        <span className="inline-flex items-center gap-1 rounded border border-border-subtle bg-hover px-1.5 py-0.5 text-text-secondary">
                          <Tag className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>{rule.assignTagName}</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={rule.isEnabled}
                      aria-label={
                        rule.isEnabled
                          ? `Pausar regla ${rule.name}`
                          : `Activar regla ${rule.name}`
                      }
                      disabled={isToggling}
                      onClick={() =>
                        toggleMutation.mutate({
                          id: rule.id,
                          isEnabled: !rule.isEnabled,
                        })
                      }
                      className={cn(
                        'relative inline-flex h-6 w-10 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-50',
                        rule.isEnabled
                          ? 'border-accent-text bg-accent-text'
                          : 'border-border-strong bg-hover',
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          'inline-block h-4 w-4 rounded-full transition-transform',
                          rule.isEnabled
                            ? 'translate-x-5 bg-canvas'
                            : 'translate-x-0.5 bg-text-muted',
                        )}
                      />
                    </button>

                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => openEditModal(rule)}
                      aria-label={`Editar regla ${rule.name}`}
                      title="Editar"
                      className="h-8 w-8"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>

                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => {
                        setDeleteError(null);
                        setDeleteTarget(rule);
                      }}
                      aria-label={`Eliminar regla ${rule.name}`}
                      title="Eliminar"
                      className="h-8 w-8 text-text-muted hover:text-danger-text"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>

          <RuleTesterPanel rules={orderedRules} />
        </div>
      )}

      <RuleFormModal
        open={formOpen}
        rule={editingRule}
        tags={tagsQuery.data ?? []}
        onClose={() => setFormOpen(false)}
      />

      <Modal
        open={deleteTarget !== null}
        onClose={() => {
          if (deleteMutation.isPending) return;
          setDeleteTarget(null);
          setDeleteError(null);
        }}
        title="Eliminar regla"
        description={
          deleteTarget
            ? `¿Querés eliminar la regla "${deleteTarget.name}"? Los ítems ya procesados conservan sus datos actuales.`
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