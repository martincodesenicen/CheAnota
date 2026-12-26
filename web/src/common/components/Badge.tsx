import type { HTMLAttributes } from 'react';
import { cn } from '../lib/cn';

export type BadgeTone = 'neutral' | 'accent' | 'ok' | 'warn' | 'danger';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

const toneClasses: Record<BadgeTone, string> = {
  neutral: 'bg-hover text-text-secondary border-border-subtle',
  accent: 'bg-accent-soft text-accent-text border-transparent',
  ok: 'bg-ok-bg text-ok-text border-ok-border',
  warn: 'bg-warn-bg text-warn-text border-warn-border',
  danger: 'bg-danger-bg text-danger-text border-danger-border',
};

export function Badge({ tone = 'neutral', className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded border px-1.5 py-0.5 text-xs font-medium whitespace-nowrap',
        toneClasses[tone],
        className,
      )}
      {...props}
    />
  );
}