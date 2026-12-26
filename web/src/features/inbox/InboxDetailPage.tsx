import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Archive,
  Check,
  ChevronLeft,
  Copy,
  ExternalLink,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router';
import { useAuth } from '@/app/AuthProvider';
import { getFieldError, getRootError, isApiError } from '@/common/api/errors';
import type { InboxItem, ItemStatus } from '@/common/api/types';
import {
  Badge,
  Button,
  ErrorState,
  Input,
  Label,
  Select,
  Skeleton,
  Textarea,
  useToast,
} from '@/common/components';
import {
  convertDateTimeLocalToIsoUtc,
  detectBrowserTimeZone,
  formatDateInTimeZone,
  formatDateTimeLocalValue,
  isSafeHttpUrl,
  normalizeTagInput,
} from '@/common/lib/format';
import { getTags, tagsQueryKeys } from '@/features/tags/api';
import {
  deleteInboxItem,
  getInboxItem,
  inboxQueryKeys,
  patchInboxItemStatus,
  reclassifyInboxItem,
  updateInboxItem,
} from './api';
import { InboxConfirmDialog } from './components/InboxConfirmDialog';
import {
  classificationStatusLabels,
  classificationStatusTones,
  itemStatusLabels,
  itemStatusOptions,
  itemStatusTones,
  itemTypeLabels,
  itemTypeOptions,
} from './labels';
import { updateItemSchema } from './schemas';
import type { UpdateItemFormValues } from './schemas';

function itemToFormValues(item: InboxItem, timeZoneId: string): UpdateItemFormValues {
  return {
    title: item.title,
    summary: item.summary ?? '',
    type: item.type,
    status: item.status,
    listName: item.listName ?? '',
    dueDateLocal: formatDateTimeLocalValue(item.dueDateUtc, timeZoneId),
    tags: item.tags,
  };
}

function getTagsFieldError(errors: Record<string, string[]> | undefined): string | undefined {
  if (!errors) return undefined;
  for (const [key, messages] of Object.entries(errors)) {
    if (/^tags(\[\d+\])?$/i.test(key) && messages.length > 0) {
      return messages[0];
    }
  }
  return undefined;
}

function DetailSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Cargando detalle del ítem">
      <div className="space-y-3">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-7 w-2/3" />
        <div className="flex gap-2">
          <Skeleton className="h-5 w-16" />
          <Skeleton className="h-5 w-20" />
          <Skeleton className="h-5 w-24" />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-4 rounded-lg border border-border-subtle bg-surface p-5">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-24 w-full" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
          </div>
          <Skeleton className="h-9 w-40" />
        </div>

        <div className="space-y-4 rounded-lg border border-border-subtle bg-surface p-5">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
      </div>
    </div>
  );
}

export function InboxDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { notify } = useToast();

  const timeZoneId = user?.timeZoneId ?? detectBrowserTimeZone();
  const loadedItemIdRef = useRef<string | null>(null);

  const [formError, setFormError] = useState<string | null>(null);
  const [tagInput, setTagInput] = useState('');
  const [tagInputError, setTagInputError] = useState<string | null>(null);
  const [reclassifyOpen, setReclassifyOpen] = useState(false);
  const [reclassifyError, setReclassifyError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const itemQuery = useQuery({
    queryKey: inboxQueryKeys.detail(id ?? ''),
    queryFn: ({ signal }) => getInboxItem(id!, signal),
    enabled: Boolean(id),
  });

  const tagsQuery = useQuery({
    queryKey: tagsQueryKeys.list,
    queryFn: ({ signal }) => getTags(signal),
    staleTime: 60_000,
  });

  const {
    register,
    handleSubmit,
    reset,
    resetField,
    setValue,
    setError,
    watch,
    formState: { errors, isDirty },
  } = useForm<UpdateItemFormValues>({
    resolver: zodResolver(updateItemSchema),
    defaultValues: {
      title: '',
      summary: '',
      type: 'Note',
      status: 'Pending',
      listName: '',
      dueDateLocal: '',
      tags: [],
    },
  });

  const watchedSummary = watch('summary') ?? '';
  const watchedTags = watch('tags') ?? [];
  const watchedDueDate = watch('dueDateLocal') ?? '';

  useEffect(() => {
    const item = itemQuery.data;
    if (!item) return;
    if (loadedItemIdRef.current !== item.id) {
      loadedItemIdRef.current = item.id;
      reset(itemToFormValues(item, timeZoneId));
      setFormError(null);
      setTagInput('');
      setTagInputError(null);
    }
  }, [itemQuery.data, reset, timeZoneId]);

  const updateMutation = useMutation({
    mutationFn: (payload: Parameters<typeof updateInboxItem>[1]) =>
      updateInboxItem(id!, payload),
    onSuccess: async (updated) => {
      queryClient.setQueryData(inboxQueryKeys.detail(updated.id), updated);
      reset(itemToFormValues(updated, timeZoneId));
      setFormError(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: inboxQueryKeys.lists }),
        queryClient.invalidateQueries({ queryKey: inboxQueryKeys.today }),
        queryClient.invalidateQueries({ queryKey: tagsQueryKeys.all }),
      ]);
      notify('Cambios guardados.', 'ok');
    },
    onError: (error) => {
      if (!isApiError(error)) {
        setFormError('No se pudieron guardar los cambios. Reintentá.');
        return;
      }

      if (error.status === 400) {
        const fieldMap: Array<[string, keyof UpdateItemFormValues]> = [
          ['title', 'title'],
          ['summary', 'summary'],
          ['type', 'type'],
          ['status', 'status'],
          ['listName', 'listName'],
          ['dueDate', 'dueDateLocal'],
        ];
        let mappedAny = false;
        for (const [serverKey, formKey] of fieldMap) {
          const message = getFieldError(error.errors, serverKey);
          if (message) {
            setError(formKey, { message });
            mappedAny = true;
          }
        }
        const tagError = getTagsFieldError(error.errors);
        if (tagError) {
          setError('tags', { message: tagError });
          mappedAny = true;
        }
        const rootError = getRootError(error.errors);
        if (rootError || !mappedAny) {
          setFormError(rootError ?? error.title);
        }
        return;
      }

      setFormError(error.detail ?? error.title);
    },
  });

  const statusMutation = useMutation({
    mutationFn: (status: ItemStatus) => patchInboxItemStatus(id!, { status }),
    onSuccess: async (updated, status) => {
      queryClient.setQueryData(inboxQueryKeys.detail(updated.id), updated);
      resetField('status', { defaultValue: updated.status });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: inboxQueryKeys.lists }),
        queryClient.invalidateQueries({ queryKey: inboxQueryKeys.today }),
      ]);
      const message =
        status === 'Completed'
          ? 'Ítem marcado como completado.'
          : status === 'Archived'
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
  });

  const reclassifyMutation = useMutation({
    mutationFn: () => reclassifyInboxItem(id!),
    onSuccess: async (updated) => {
      queryClient.setQueryData(inboxQueryKeys.detail(updated.id), updated);
      reset(itemToFormValues(updated, timeZoneId));
      setReclassifyOpen(false);
      setReclassifyError(null);
      setFormError(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: inboxQueryKeys.lists }),
        queryClient.invalidateQueries({ queryKey: inboxQueryKeys.today }),
        queryClient.invalidateQueries({ queryKey: tagsQueryKeys.all }),
      ]);
      notify(
        updated.classificationStatus === 'Fallback'
          ? 'Reclasificado sin respuesta automática.'
          : 'Ítem reclasificado.',
        updated.classificationStatus === 'Fallback' ? 'info' : 'ok',
      );
    },
    onError: (error) => {
      setReclassifyError(
        isApiError(error)
          ? error.detail ?? error.title
          : 'No se pudo reclasificar el ítem. Reintentá.',
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteInboxItem(id!),
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: inboxQueryKeys.detail(id!) });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: inboxQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: tagsQueryKeys.all }),
      ]);
      setDeleteOpen(false);
      notify('Ítem eliminado.', 'ok');
      navigate('/inbox', { replace: true });
    },
    onError: async (error) => {
      if (isApiError(error) && error.status === 404) {
        queryClient.removeQueries({ queryKey: inboxQueryKeys.detail(id!) });
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: inboxQueryKeys.all }),
          queryClient.invalidateQueries({ queryKey: tagsQueryKeys.all }),
        ]);
        setDeleteOpen(false);
        notify('El ítem ya no existe en el servidor.', 'info');
        navigate('/inbox', { replace: true });
        return;
      }

      setDeleteError(
        isApiError(error)
          ? error.detail ?? error.title
          : 'No se pudo eliminar el ítem. Reintentá.',
      );
    },
  });

  function addTagsFromInput(rawInput: string) {
    setTagInputError(null);
    const segments = rawInput
      .split(',')
      .map((segment) => normalizeTagInput(segment))
      .filter((segment) => segment.length > 0);

    if (segments.length === 0) return;

    const next = [...watchedTags];
    for (const candidate of segments) {
      if (candidate.length > 64) {
        setTagInputError('Cada etiqueta no puede superar los 64 caracteres.');
        return;
      }
      if (next.includes(candidate)) continue;
      if (next.length >= 20) {
        setTagInputError('Podés asignar hasta 20 etiquetas por ítem.');
        return;
      }
      next.push(candidate);
    }

    if (next.length !== watchedTags.length) {
      setValue('tags', next, { shouldDirty: true, shouldValidate: true });
    }
    setTagInput('');
  }

  function removeTag(tagToRemove: string) {
    setTagInputError(null);
    setValue(
      'tags',
      watchedTags.filter((tag) => tag !== tagToRemove),
      { shouldDirty: true, shouldValidate: true },
    );
  }

  function handleTagKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      addTagsFromInput(tagInput);
    }
  }

  async function handleCopyRawContent(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      notify('Texto original copiado.', 'ok');
    } catch {
      notify('No se pudo copiar al portapapeles.', 'danger');
    }
  }

  function onSubmit(values: UpdateItemFormValues) {
    setFormError(null);
    let dueDateIso: string | null = null;
    if (values.dueDateLocal.trim().length > 0) {
      dueDateIso = convertDateTimeLocalToIsoUtc(values.dueDateLocal, timeZoneId);
      if (!dueDateIso) {
        setError('dueDateLocal', { message: 'Ingresá una fecha y hora válidas.' });
        return;
      }
    }

    const summaryTrimmed = values.summary.trim();
    const listTrimmed = values.listName.trim();

    updateMutation.mutate({
      title: values.title.trim(),
      summary: summaryTrimmed.length > 0 ? summaryTrimmed : null,
      type: values.type,
      status: values.status,
      listName: listTrimmed.length > 0 ? listTrimmed : null,
      dueDate: dueDateIso,
      tags: values.tags,
    });
  }

  if (!id) {
    return (
      <ErrorState
        title="Identificador inválido."
        description="No se encontró el ítem solicitado."
        onRetry={() => navigate('/inbox')}
      />
    );
  }

  if (itemQuery.isPending) {
    return <DetailSkeleton />;
  }

  if (itemQuery.isError) {
    const isNotFound = isApiError(itemQuery.error) && itemQuery.error.status === 404;
    return (
      <div className="space-y-4">
        <Link
          to="/inbox"
          className="inline-flex items-center gap-1 text-sm text-text-secondary hover:text-text-primary"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          <span>Volver al inbox</span>
        </Link>

        {isNotFound ? (
          <ErrorState
            title="Ítem no encontrado"
            description="El ítem fue eliminado o no pertenece a tu cuenta."
          />
        ) : (
          <ErrorState
            title="No se pudo cargar el detalle del ítem."
            description={
              isApiError(itemQuery.error)
                ? itemQuery.error.detail ?? itemQuery.error.title
                : 'Verificá que la API esté disponible.'
            }
            onRetry={() => itemQuery.refetch()}
          />
        )}
      </div>
    );
  }

  const item = itemQuery.data;
  const safeUrl = isSafeHttpUrl(item.url) ? item.url : null;
  const isBusyAny =
    updateMutation.isPending ||
    statusMutation.isPending ||
    reclassifyMutation.isPending ||
    deleteMutation.isPending;

  return (
    <div className="space-y-6">
      <header className="space-y-3">
        <Link
          to="/inbox"
          className="inline-flex w-fit items-center gap-1 text-sm text-text-secondary transition-colors hover:text-text-primary"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          <span>Volver al inbox</span>
        </Link>

        <div className="space-y-2">
          <h1 className="break-words text-xl font-semibold tracking-tight text-text-primary">
            {item.title}
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="neutral">{itemTypeLabels[item.type]}</Badge>
            <Badge tone={itemStatusTones[item.status]}>
              {itemStatusLabels[item.status]}
            </Badge>
            <Badge tone={classificationStatusTones[item.classificationStatus]}>
              {classificationStatusLabels[item.classificationStatus]}
            </Badge>
          </div>
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start">
        <div className="space-y-6">
          <section
            aria-labelledby="edit-item-heading"
            className="rounded-lg border border-border-subtle bg-surface p-5"
          >
            <h2
              id="edit-item-heading"
              className="mb-4 text-sm font-semibold text-text-primary"
            >
              Editar contenido
            </h2>

            {formError && (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2 rounded-md border border-danger-border bg-danger-bg px-3 py-2.5 text-sm text-danger-text"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <p>{formError}</p>
              </div>
            )}

            <form noValidate onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="detail-title">Título</Label>
                <Input
                  id="detail-title"
                  type="text"
                  maxLength={200}
                  hasError={Boolean(errors.title)}
                  aria-describedby={errors.title ? 'detail-title-error' : undefined}
                  disabled={isBusyAny}
                  {...register('title')}
                />
                {errors.title && (
                  <p id="detail-title-error" className="text-xs text-danger-text">
                    {errors.title.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="detail-summary">Resumen</Label>
                  <span className="text-xs text-text-muted tabular-nums">
                    {watchedSummary.length}/1000
                  </span>
                </div>
                <Textarea
                  id="detail-summary"
                  rows={3}
                  maxLength={1000}
                  hasError={Boolean(errors.summary)}
                  aria-describedby={errors.summary ? 'detail-summary-error' : undefined}
                  disabled={isBusyAny}
                  {...register('summary')}
                />
                {errors.summary && (
                  <p id="detail-summary-error" className="text-xs text-danger-text">
                    {errors.summary.message}
                  </p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="detail-type">Tipo</Label>
                  <Select
                    id="detail-type"
                    hasError={Boolean(errors.type)}
                    disabled={isBusyAny}
                    {...register('type')}
                  >
                    {itemTypeOptions.map((option) => (
                      <option key={option} value={option}>
                        {itemTypeLabels[option]}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="detail-status">Estado</Label>
                  <Select
                    id="detail-status"
                    hasError={Boolean(errors.status)}
                    disabled={isBusyAny}
                    {...register('status')}
                  >
                    {itemStatusOptions.map((option) => (
                      <option key={option} value={option}>
                        {itemStatusLabels[option]}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="detail-list">Lista</Label>
                  <Input
                    id="detail-list"
                    type="text"
                    maxLength={100}
                    placeholder="Sin lista"
                    hasError={Boolean(errors.listName)}
                    aria-describedby={errors.listName ? 'detail-list-error' : undefined}
                    disabled={isBusyAny}
                    {...register('listName')}
                  />
                  {errors.listName && (
                    <p id="detail-list-error" className="text-xs text-danger-text">
                      {errors.listName.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="detail-due-date">Vencimiento</Label>
                    {watchedDueDate && (
                      <button
                        type="button"
                        disabled={isBusyAny}
                        onClick={() =>
                          setValue('dueDateLocal', '', {
                            shouldDirty: true,
                            shouldValidate: true,
                          })
                        }
                        className="text-xs text-text-muted hover:text-text-primary cursor-pointer disabled:opacity-50"
                      >
                        Quitar fecha
                      </button>
                    )}
                  </div>
                  <Input
                    id="detail-due-date"
                    type="datetime-local"
                    hasError={Boolean(errors.dueDateLocal)}
                    aria-describedby={
                      errors.dueDateLocal ? 'detail-due-error' : 'detail-due-hint'
                    }
                    disabled={isBusyAny}
                    {...register('dueDateLocal')}
                  />
                  {errors.dueDateLocal ? (
                    <p id="detail-due-error" className="text-xs text-danger-text">
                      {errors.dueDateLocal.message}
                    </p>
                  ) : (
                    <p id="detail-due-hint" className="font-mono text-[11px] text-text-muted">
                      Zona horaria: {timeZoneId}
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="detail-tag-input">Etiquetas</Label>
                  <span className="text-xs text-text-muted tabular-nums">
                    {watchedTags.length}/20
                  </span>
                </div>

                {watchedTags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {watchedTags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 rounded-md border border-border-subtle bg-hover px-2 py-1 text-xs text-text-primary"
                      >
                        <span>{tag}</span>
                        <button
                          type="button"
                          disabled={isBusyAny}
                          onClick={() => removeTag(tag)}
                          aria-label={`Quitar etiqueta ${tag}`}
                          className="rounded text-text-muted hover:text-text-primary cursor-pointer disabled:opacity-50"
                        >
                          <X className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex gap-2">
                  <Input
                    id="detail-tag-input"
                    type="text"
                    maxLength={64}
                    list="detail-tag-options"
                    placeholder="Agregar etiqueta (Enter o coma)"
                    value={tagInput}
                    hasError={Boolean(tagInputError || errors.tags)}
                    disabled={isBusyAny || watchedTags.length >= 20}
                    onChange={(event) => {
                      setTagInput(event.target.value);
                      if (tagInputError) setTagInputError(null);
                    }}
                    onKeyDown={handleTagKeyDown}
                  />
                  <datalist id="detail-tag-options">
                    {(tagsQuery.data ?? []).map((tag) => (
                      <option key={tag.id} value={tag.name} />
                    ))}
                  </datalist>
                  <Button
                    variant="secondary"
                    disabled={isBusyAny || tagInput.trim().length === 0 || watchedTags.length >= 20}
                    onClick={() => addTagsFromInput(tagInput)}
                  >
                    <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Agregar</span>
                  </Button>
                </div>

                {tagInputError ? (
                  <p className="text-xs text-danger-text">{tagInputError}</p>
                ) : errors.tags?.message ? (
                  <p className="text-xs text-danger-text">{errors.tags.message}</p>
                ) : tagInput.trim().length > 0 ? (
                  <p className="text-xs text-text-muted">
                    Presioná Enter o Agregar para añadir la etiqueta antes de guardar.
                  </p>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-4">
                <span className="text-xs text-text-muted">
                  {isDirty ? 'Tenés cambios sin guardar.' : 'Sin cambios pendientes.'}
                </span>

                <div className="flex flex-wrap items-center gap-2">
                  {isDirty && (
                    <Button
                      variant="secondary"
                      disabled={isBusyAny}
                      onClick={() => {
                        reset(itemToFormValues(item, timeZoneId));
                        setFormError(null);
                        setTagInput('');
                        setTagInputError(null);
                      }}
                    >
                      Descartar
                    </Button>
                  )}
                  <Button
                    type="submit"
                    variant="primary"
                    loading={updateMutation.isPending}
                    disabled={!isDirty || isBusyAny}
                  >
                    {updateMutation.isPending ? 'Guardando...' : 'Guardar cambios'}
                  </Button>
                </div>
              </div>
            </form>
          </section>

          <section
            aria-labelledby="raw-content-heading"
            className="space-y-3 border-t border-border-subtle pt-5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2
                id="raw-content-heading"
                className="text-sm font-semibold text-text-primary"
              >
                Texto original capturado
              </h2>
              {item.rawContent && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleCopyRawContent(item.rawContent)}
                >
                  <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Copiar</span>
                </Button>
              )}
            </div>
            <p className="whitespace-pre-wrap break-words rounded-md border border-border-subtle bg-surface px-4 py-3 text-sm text-text-secondary">
              {item.rawContent || 'Sin texto adicional.'}
            </p>
          </section>

          {item.url && (
            <section
              aria-labelledby="item-url-heading"
              className="space-y-2 border-t border-border-subtle pt-5"
            >
              <h2
                id="item-url-heading"
                className="text-sm font-semibold text-text-primary"
              >
                Enlace asociado
              </h2>
              {safeUrl ? (
                <a
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex max-w-full items-start gap-2 font-mono text-xs break-all text-accent-text hover:underline"
                >
                  <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{safeUrl}</span>
                </a>
              ) : (
                <p className="font-mono text-xs break-all text-text-secondary">
                  {item.url}
                </p>
              )}
            </section>
          )}
        </div>

        <aside
          aria-label="Metadatos y acciones del ítem"
          className="space-y-5 rounded-lg border border-border-subtle bg-surface p-5 lg:sticky lg:top-20"
        >
          <dl className="space-y-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-text-muted">Tipo</dt>
              <dd className="font-medium text-text-primary">
                {itemTypeLabels[item.type]}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-text-muted">Estado</dt>
              <dd className="font-medium text-text-primary">
                {itemStatusLabels[item.status]}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-text-muted">Clasificación</dt>
              <dd>
                <Badge tone={classificationStatusTones[item.classificationStatus]}>
                  {classificationStatusLabels[item.classificationStatus]}
                </Badge>
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-text-muted">Vencimiento</dt>
              <dd className="text-right text-xs text-text-primary tabular-nums">
                {item.dueDateUtc
                  ? formatDateInTimeZone(item.dueDateUtc, timeZoneId, true)
                  : 'Sin fecha'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-border-subtle pt-3">
              <dt className="text-text-muted">Creado</dt>
              <dd className="text-right text-xs text-text-secondary tabular-nums">
                {formatDateInTimeZone(item.createdAtUtc, timeZoneId, true)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-text-muted">Actualizado</dt>
              <dd className="text-right text-xs text-text-secondary tabular-nums">
                {formatDateInTimeZone(item.updatedAtUtc, timeZoneId, true)}
              </dd>
            </div>
          </dl>

          <div className="space-y-2 border-t border-border-subtle pt-4">
            {item.status === 'Pending' ? (
              <Button
                variant="secondary"
                className="w-full"
                loading={statusMutation.isPending && statusMutation.variables === 'Completed'}
                disabled={isBusyAny}
                onClick={() => statusMutation.mutate('Completed')}
              >
                {!(statusMutation.isPending && statusMutation.variables === 'Completed') && (
                  <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span>Marcar completado</span>
              </Button>
            ) : (
              <Button
                variant="secondary"
                className="w-full"
                loading={statusMutation.isPending && statusMutation.variables === 'Pending'}
                disabled={isBusyAny}
                onClick={() => statusMutation.mutate('Pending')}
              >
                {!(statusMutation.isPending && statusMutation.variables === 'Pending') && (
                  <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span>{item.status === 'Archived' ? 'Restaurar' : 'Reabrir'}</span>
              </Button>
            )}

            {item.status !== 'Archived' && (
              <Button
                variant="ghost"
                className="w-full"
                loading={statusMutation.isPending && statusMutation.variables === 'Archived'}
                disabled={isBusyAny}
                onClick={() => statusMutation.mutate('Archived')}
              >
                {!(statusMutation.isPending && statusMutation.variables === 'Archived') && (
                  <Archive className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span>Archivar</span>
              </Button>
            )}

            <Button
              variant="secondary"
              className="w-full"
              disabled={isBusyAny}
              onClick={() => {
                setReclassifyError(null);
                setReclassifyOpen(true);
              }}
            >
              <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Reclasificar</span>
            </Button>

            <Button
              variant="ghost"
              className="w-full text-danger-text hover:bg-danger-bg hover:text-danger-text"
              disabled={isBusyAny}
              onClick={() => {
                setDeleteError(null);
                setDeleteOpen(true);
              }}
            >
              <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Eliminar ítem</span>
            </Button>
          </div>
        </aside>
      </div>

      <InboxConfirmDialog
        open={reclassifyOpen}
        onClose={() => {
          if (reclassifyMutation.isPending) return;
          setReclassifyOpen(false);
          setReclassifyError(null);
        }}
        title="Reclasificar ítem"
        description="Se volverán a aplicar tus reglas automáticas y la clasificación del servidor sobre el texto original y la URL. Esto puede reemplazar el título, resumen, tipo, lista y etiquetas actuales."
        confirmLabel="Reclasificar"
        pendingLabel="Reclasificando..."
        loading={reclassifyMutation.isPending}
        error={reclassifyError}
        onConfirm={() => reclassifyMutation.mutate()}
      />

      <InboxConfirmDialog
        open={deleteOpen}
        onClose={() => {
          if (deleteMutation.isPending) return;
          setDeleteOpen(false);
          setDeleteError(null);
        }}
        title="Eliminar ítem"
        description={`¿Querés eliminar "${item.title}" de forma permanente? Esta acción no se puede deshacer.`}
        confirmLabel="Eliminar"
        pendingLabel="Eliminando..."
        tone="danger"
        loading={deleteMutation.isPending}
        error={deleteError}
        onConfirm={() => deleteMutation.mutate()}
      />
    </div>
  );
}