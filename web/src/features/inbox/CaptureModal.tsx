import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { getFieldError, getRootError, isApiError } from '@/common/api/errors';
import { Button, Input, Label, Modal, Textarea, useToast } from '@/common/components';
import { captureInboxItem, inboxQueryKeys } from './api';
import { itemTypeLabels } from './labels';
import { captureItemSchema } from './schemas';
import type { CaptureItemFormValues } from './schemas';

export interface CaptureModalProps {
  open: boolean;
  onClose: () => void;
}

export function CaptureModal({ open, onClose }: CaptureModalProps) {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    reset,
    clearErrors,
    watch,
    formState: { errors },
  } = useForm<CaptureItemFormValues>({
    resolver: zodResolver(captureItemSchema),
    defaultValues: {
      rawContent: '',
      url: '',
    },
  });

  const rawContentLength = watch('rawContent')?.length ?? 0;

  useEffect(() => {
    if (open) {
      setFormError(null);
      clearErrors();
    }
  }, [open, clearErrors]);

  const mutation = useMutation({
    mutationFn: captureInboxItem,
    onSuccess: async (createdItem) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: inboxQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['tags'] }),
      ]);

      const typeLabel = itemTypeLabels[createdItem.type];
      if (createdItem.classificationStatus === 'Fallback') {
        notify(
          `Guardado como ${typeLabel} sin clasificación automática.`,
          'info',
        );
      } else {
        notify(`Guardado en inbox como ${typeLabel}.`, 'ok');
      }

      reset({ rawContent: '', url: '' });
      setFormError(null);
      onClose();
    },
    onError: (error) => {
      if (!isApiError(error)) {
        setFormError('No se pudo guardar el elemento. Reintentá.');
        return;
      }

      if (error.status === 400) {
        const rawError = getFieldError(error.errors, 'rawContent');
        const urlError = getFieldError(error.errors, 'url');
        if (rawError) setError('rawContent', { message: rawError });
        if (urlError) setError('url', { message: urlError });
        const rootError = getRootError(error.errors);
        if (rootError || (!rawError && !urlError)) {
          setFormError(rootError ?? error.title);
        }
        return;
      }

      setFormError(error.detail ?? error.title);
    },
  });

  function onSubmit(values: CaptureItemFormValues) {
    setFormError(null);
    const rawTrimmed = values.rawContent.trim();
    const urlTrimmed = values.url.trim();

    mutation.mutate({
      rawContent: rawTrimmed.length > 0 ? rawTrimmed : null,
      url: urlTrimmed.length > 0 ? urlTrimmed : null,
    });
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Capturar"
      description="Pegá una nota, una tarea con fecha o un enlace. El servidor aplica tus reglas, lee metadatos si hay URL y clasifica antes de responder."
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
            form="capture-item-form"
            variant="primary"
            loading={mutation.isPending}
          >
            {mutation.isPending ? 'Guardando y clasificando...' : 'Guardar en inbox'}
          </Button>
        </>
      }
    >
      <form
        id="capture-item-form"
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

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="capture-raw-content">Texto</Label>
            <span className="text-xs text-text-muted tabular-nums">
              {rawContentLength}/4000
            </span>
          </div>
          <Textarea
            id="capture-raw-content"
            rows={4}
            maxLength={4000}
            autoFocus
            placeholder="Ejemplo: El viernes pagar el gimnasio"
            hasError={Boolean(errors.rawContent)}
            aria-describedby={
              errors.rawContent ? 'capture-raw-content-error' : 'capture-raw-content-hint'
            }
            disabled={mutation.isPending}
            {...register('rawContent')}
          />
          {errors.rawContent ? (
            <p id="capture-raw-content-error" className="text-xs text-danger-text">
              {errors.rawContent.message}
            </p>
          ) : (
            <p id="capture-raw-content-hint" className="text-xs text-text-muted">
              Si pegás un link dentro del texto, se extrae automáticamente.
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="capture-url">URL (opcional)</Label>
          <Input
            id="capture-url"
            type="url"
            maxLength={2048}
            placeholder="https://ejemplo.com/articulo"
            hasError={Boolean(errors.url)}
            aria-describedby={errors.url ? 'capture-url-error' : undefined}
            disabled={mutation.isPending}
            className="font-mono text-xs"
            {...register('url')}
          />
          {errors.url && (
            <p id="capture-url-error" className="text-xs text-danger-text">
              {errors.url.message}
            </p>
          )}
        </div>

        {mutation.isPending && (
          <p role="status" className="text-xs text-text-secondary">
            Procesando reglas, metadatos de enlace y clasificación en el servidor. Puede tardar unos segundos.
          </p>
        )}
      </form>
    </Modal>
  );
}