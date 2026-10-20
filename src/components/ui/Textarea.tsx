import React from 'react';
import { cn } from '../../lib/utils';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  error?: boolean;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, error, disabled, rows = 3, ...props }, ref) => {
    return (
      <textarea
        ref={ref}
        disabled={disabled}
        rows={rows}
        className={cn(
          'w-full bg-surface-elevated text-foreground text-sm rounded-lg px-4 py-2.5 border transition-all duration-150',
          'border-border placeholder:text-foreground-subtle resize-y min-h-[80px]',
          'focus:outline-none focus:border-brand-blue focus:ring-1 focus:ring-brand-blue',
          'disabled:opacity-50 disabled:cursor-not-allowed',
          error && 'border-error focus:border-error focus:ring-error',
          className
        )}
        {...props}
      />
    );
  }
);

Textarea.displayName = 'Textarea';
