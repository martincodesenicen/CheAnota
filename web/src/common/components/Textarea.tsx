import type { ComponentPropsWithRef } from 'react';
import { cn } from '../lib/cn';

export interface TextareaProps extends ComponentPropsWithRef<'textarea'> {
  hasError?: boolean;
}

export function Textarea({ hasError = false, className, ...props }: TextareaProps) {
  return (
    <textarea
      aria-invalid={hasError || undefined}
      className={cn(
        'min-h-24 w-full resize-y rounded-md bg-surface px-3 py-2 text-sm text-text-primary placeholder:text-text-muted',
        'border transition-colors',
        hasError
          ? 'border-danger-text'
          : 'border-border-subtle hover:border-border-strong focus:border-accent',
        'disabled:cursor-not-allowed disabled:opacity-60',
        className,
      )}
      {...props}
    />
  );
}