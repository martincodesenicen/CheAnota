import { AlertCircle } from 'lucide-react';
import { Button, Modal } from '@/common/components';

export interface InboxConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  confirmLabel: string;
  pendingLabel: string;
  tone?: 'danger' | 'neutral';
  loading?: boolean;
  error?: string | null;
  onConfirm: () => void;
}

export function InboxConfirmDialog({
  open,
  onClose,
  title,
  description,
  confirmLabel,
  pendingLabel,
  tone = 'neutral',
  loading = false,
  error = null,
  onConfirm,
}: InboxConfirmDialogProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      dismissible={!loading}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            Cancelar
          </Button>
          <Button
            variant={tone === 'danger' ? 'danger' : 'primary'}
            loading={loading}
            onClick={onConfirm}
          >
            {loading ? pendingLabel : confirmLabel}
          </Button>
        </>
      }
    >
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-danger-border bg-danger-bg px-3 py-2.5 text-sm text-danger-text"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>{error}</p>
        </div>
      )}
    </Modal>
  );
}