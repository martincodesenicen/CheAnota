import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { getFieldError, getRootError, isApiError } from '@/common/api/errors';
import type { ItemType, RuleItem, RuleRequest, TagItem } from '@/common/api/types';
import { Button, Input, Label, Modal, Select, useToast } from '@/common/components';
import { normalizeTagInput } from '@/common/lib/format';
import { itemTypeLabels, itemTypeOptions } from '@/features/inbox/labels';
import { createRule, rulesQueryKeys, updateRule } from '../api';
import { matchFieldLabels, matchFieldOptions, normalizeRulePattern } from '../engine';
import { ruleFormSchema } from '../schemas';
import type { RuleFormValues } from '../schemas';

export interface RuleFormModalProps {
  open: boolean;
  rule: RuleItem | null;
  tags: TagItem[];
  onClose: () => void;
}

function getDefaultValues(rule: RuleItem | null): RuleFormValues {
  if (!rule) {
    return {
      name: '',
      priority: '100',
      isEnabled: true,
      matchField: 'Content',
      matchPattern: '',
      overrideType: '',
      assignTagName: '',
      assignListName: '',
    };
  }

  return {
    name: rule.name,
    priority: String(rule.priority),
    isEnabled: rule.isEnabled,
    matchField: rule.matchField,
    matchPattern: rule.matchPattern,
    overrideType: rule.overrideType ?? '',
    assignTagName: rule.assignTagName ?? '',
    assignListName: rule.assignListName ?? '',
  };
}

export function RuleFormModal({ open, rule, tags, onClose }: RuleFormModalProps) {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [formError, setFormError] = useState<string | null>(null);
  const isEditing = rule !== null;

  const {
    register,
    handleSubmit,
    reset,
    setError,
    watch,
    formState: { errors },
  } = useForm<RuleFormValues>({
    resolver: zodResolver(ruleFormSchema),
    defaultValues: getDefaultValues(rule),
  });

  const watchedMatchField = watch('matchField');
  const watchedPattern = watch('matchPattern') ?? '';
  const watchedTag = watch('assignTagName') ?? '';

  const normalizedPatternPreview =
    watchedPattern.trim().length > 0
      ? normalizeRulePattern(watchedMatchField, watchedPattern)
      : '';
  const normalizedTagPreview =
    watchedTag.trim().length > 0 ? normalizeTagInput(watchedTag) : '';

  useEffect(() => {
    if (open) {
      reset(getDefaultValues(rule));
      setFormError(null);
    }
  }, [open, rule, reset]);

  const mutation = useMutation({
    mutationFn: (payload: RuleRequest) =>
      isEditing ? updateRule(rule.id, payload) : createRule(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: rulesQueryKeys.all });
      notify(isEditing ? 'Regla actualizada.' : 'Regla creada.', 'ok');
      onClose();
    },
    onError: (error) => {
      if (!isApiError(error)) {
        setFormError('No se pudo guardar la regla. Reintentá.');
        return;
      }

      if (error.status === 400) {
        const fieldMap: Array<[string, keyof RuleFormValues]> = [
          ['name', 'name'],
          ['priority', 'priority'],
          ['isEnabled', 'isEnabled'],
          ['matchField', 'matchField'],
          ['matchPattern', 'matchPattern'],
          ['overrideType', 'overrideType'],
          ['assignTagName', 'assignTagName'],
          ['assignListName', 'assignListName'],
        ];
        let mappedAny = false;
        for (const [serverKey, formKey] of fieldMap) {
          const message = getFieldError(error.errors, serverKey);
          if (message) {
            setError(formKey, { message });
            mappedAny = true;
          }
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

  function onSubmit(values: RuleFormValues) {
    setFormError(null);
    const normalizedPattern = normalizeRulePattern(values.matchField, values.matchPattern);
    const normalizedTag = normalizeTagInput(values.assignTagName);
    const listTrimmed = values.assignListName.trim();

    mutation.mutate({
      name: values.name.trim(),
      priority: Number.parseInt(values.priority.trim(), 10),
      isEnabled: values.isEnabled,
      matchField: values.matchField,
      matchPattern: normalizedPattern,
      overrideType: values.overrideType === '' ? null : (values.overrideType as ItemType),
      assignTagName: normalizedTag.length > 0 ? normalizedTag : null,
      assignListName: listTrimmed.length > 0 ? listTrimmed : null,
    });
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEditing ? 'Editar regla' : 'Nueva regla'}
      description="Las reglas activas se aplican antes que la clasificación automática y pueden acumular etiquetas."
      dismissible={!mutation.isPending}
      footer={
        <>
          <Button
            variant="secondary"
            onClick={onClose}
            disabled={mutation.isPending}
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            form="rule-form"
            variant="primary"
            loading={mutation.isPending}
          >
            {mutation.isPending
              ? 'Guardando...'
              : isEditing
                ? 'Guardar cambios'
                : 'Crear regla'}
          </Button>
        </>
      }
    >
      <form
        id="rule-form"
        noValidate
        onSubmit={handleSubmit(onSubmit)}
        className="space-y-4"
      >
        {formError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-danger-border bg-danger-bg px-3 py-2.5 text-sm text-danger-text"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>{formError}</p>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_120px]">
          <div className="space-y-1.5">
            <Label htmlFor="rule-name">Nombre</Label>
            <Input
              id="rule-name"
              type="text"
              maxLength={120}
              placeholder="Ejemplo: Enlaces de GitHub"
              hasError={Boolean(errors.name)}
              aria-describedby={errors.name ? 'rule-name-error' : undefined}
              disabled={mutation.isPending}
              {...register('name')}
            />
            {errors.name && (
              <p id="rule-name-error" className="text-xs text-danger-text">
                {errors.name.message}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="rule-priority">Prioridad</Label>
            <Input
              id="rule-priority"
              type="number"
              min={0}
              max={1000}
              step={1}
              hasError={Boolean(errors.priority)}
              aria-describedby={
                errors.priority ? 'rule-priority-error' : 'rule-priority-hint'
              }
              disabled={mutation.isPending}
              className="tabular-nums"
              {...register('priority')}
            />
            {errors.priority ? (
              <p id="rule-priority-error" className="text-xs text-danger-text">
                {errors.priority.message}
              </p>
            ) : (
              <p id="rule-priority-hint" className="text-xs text-text-muted">
                0 a 1000
              </p>
            )}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-[180px_minmax(0,1fr)]">
          <div className="space-y-1.5">
            <Label htmlFor="rule-match-field">Evaluar en</Label>
            <Select
              id="rule-match-field"
              hasError={Boolean(errors.matchField)}
              disabled={mutation.isPending}
              {...register('matchField')}
            >
              {matchFieldOptions.map((field) => (
                <option key={field} value={field}>
                  {matchFieldLabels[field]}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="rule-match-pattern">Patrón (separado por comas)</Label>
            <Input
              id="rule-match-pattern"
              type="text"
              maxLength={200}
              placeholder={
                watchedMatchField === 'UrlDomain'
                  ? 'github.com, docs.microsoft.com'
                  : 'pagar, factura, vencimiento'
              }
              hasError={Boolean(errors.matchPattern)}
              aria-describedby={
                errors.matchPattern ? 'rule-pattern-error' : 'rule-pattern-hint'
              }
              disabled={mutation.isPending}
              className={watchedMatchField === 'UrlDomain' ? 'font-mono text-xs' : undefined}
              {...register('matchPattern')}
            />
            {errors.matchPattern ? (
              <p id="rule-pattern-error" className="text-xs text-danger-text">
                {errors.matchPattern.message}
              </p>
            ) : (
              <p id="rule-pattern-hint" className="text-xs text-text-muted">
                {watchedMatchField === 'UrlDomain'
                  ? 'Acepta URLs completas o dominios; incluye subdominios.'
                  : 'Coincide si el texto contiene cualquiera de los términos.'}
              </p>
            )}
          </div>
        </div>

        {watchedMatchField === 'UrlDomain' &&
          normalizedPatternPreview.length > 0 &&
          normalizedPatternPreview !== watchedPattern.trim() && (
            <p className="rounded-md border border-border-subtle bg-canvas px-3 py-2 text-xs text-text-secondary">
              Se guardará como:{' '}
              <span className="font-mono text-text-primary">{normalizedPatternPreview}</span>
            </p>
          )}

        <div className="space-y-3 border-t border-border-subtle pt-4">
          <p className="text-xs font-medium text-text-secondary">
            Acciones al coincidir (definí al menos una)
          </p>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="rule-override-type">Tipo</Label>
              <Select
                id="rule-override-type"
                hasError={Boolean(errors.overrideType)}
                disabled={mutation.isPending}
                {...register('overrideType')}
              >
                <option value="">Sin cambio</option>
                {itemTypeOptions.map((option) => (
                  <option key={option} value={option}>
                    {itemTypeLabels[option]}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="rule-assign-list">Lista</Label>
              <Input
                id="rule-assign-list"
                type="text"
                maxLength={100}
                placeholder="Ejemplo: lectura"
                hasError={Boolean(errors.assignListName)}
                disabled={mutation.isPending}
                {...register('assignListName')}
              />
              {errors.assignListName && (
                <p className="text-xs text-danger-text">{errors.assignListName.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="rule-assign-tag">Etiqueta</Label>
              <Input
                id="rule-assign-tag"
                type="text"
                maxLength={64}
                list="rule-tag-options"
                placeholder="Ejemplo: dev"
                hasError={Boolean(errors.assignTagName)}
                disabled={mutation.isPending}
                {...register('assignTagName')}
              />
              <datalist id="rule-tag-options">
                {tags.map((tag) => (
                  <option key={tag.id} value={tag.name} />
                ))}
              </datalist>
              {errors.assignTagName ? (
                <p className="text-xs text-danger-text">{errors.assignTagName.message}</p>
              ) : (
                normalizedTagPreview.length > 0 &&
                normalizedTagPreview !== watchedTag.trim() && (
                  <p className="text-xs text-text-muted">
                    Se guarda como{' '}
                    <span className="font-mono text-text-primary">{normalizedTagPreview}</span>
                  </p>
                )
              )}
            </div>
          </div>

          {errors.overrideType && (
            <p className="text-xs text-danger-text">{errors.overrideType.message}</p>
          )}
        </div>

        <label className="flex w-fit items-center gap-2.5 pt-1 text-sm text-text-primary cursor-pointer">
          <input
            type="checkbox"
            disabled={mutation.isPending}
            className="h-4 w-4 rounded border-border-subtle accent-accent-text"
            {...register('isEnabled')}
          />
          <span>Regla activa</span>
        </label>
      </form>
    </Modal>
  );
}