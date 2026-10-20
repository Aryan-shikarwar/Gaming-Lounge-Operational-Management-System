import React from 'react';
import { cn } from '../../lib/utils';

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  'aria-label': string; // Strictly required for accessibility
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
}

export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
  (
    {
      className,
      variant = 'secondary',
      size = 'md',
      children,
      disabled,
      ...props
    },
    ref
  ) => {
    const baseStyles =
      'inline-flex items-center justify-center rounded-lg transition-all duration-200 select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-50 disabled:pointer-events-none active:scale-[0.96] cursor-pointer shrink-0';

    const sizeStyles = {
      sm: 'w-8 h-8 text-sm p-1.5 min-w-[32px] min-h-[32px]',
      md: 'w-10 h-10 text-base p-2 min-w-[44px] min-h-[44px]',
      lg: 'w-12 h-12 text-lg p-2.5 min-w-[48px] min-h-[48px]'
    };

    const variantStyles = {
      primary:
        'bg-brand-blue hover:bg-blue-600 text-white shadow-md shadow-blue-500/20 border border-blue-400/30',
      secondary:
        'bg-surface-elevated hover:bg-surface-hover text-foreground border border-border hover:border-brand-purple/40',
      outline:
        'bg-transparent hover:bg-white/5 text-foreground border border-border hover:border-brand-cyan/50',
      ghost:
        'bg-transparent hover:bg-white/10 text-foreground-muted hover:text-foreground'
    };

    return (
      <button
        ref={ref}
        disabled={disabled}
        className={cn(baseStyles, sizeStyles[size], variantStyles[variant], className)}
        {...props}
      >
        {children}
      </button>
    );
  }
);

IconButton.displayName = 'IconButton';
