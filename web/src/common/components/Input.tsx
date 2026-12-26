import type { ComponentPropsWithRef } from 'react';
import { cn } from '../lib/cn';

export interface InputProps extends ComponentPropsWithRef<'input'> {
  hasError?: boolean;
}

export function Input({ hasError = false, className, ...props }: InputProps) {
  return (
    <input
      aria-invalid={hasError || undefined}
      className={cn(
        'h-9 w-full rounded-md bg-surface px-3 text-sm text-text-primary placeholder:text-text-muted',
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