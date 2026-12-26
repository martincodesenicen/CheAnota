import type { ComponentPropsWithRef } from 'react';
import { cn } from '../lib/cn';

export interface SelectProps extends ComponentPropsWithRef<'select'> {
  hasError?: boolean;
}

export function Select({ hasError = false, className, ...props }: SelectProps) {
  return (
    <select
      aria-invalid={hasError || undefined}
      className={cn(
        'h-9 w-full rounded-md bg-surface px-2.5 text-sm text-text-primary',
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