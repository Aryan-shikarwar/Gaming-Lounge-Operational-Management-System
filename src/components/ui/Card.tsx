import React from 'react';
import { cn } from '../../lib/utils';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'elevated' | 'glass' | 'interactive';
  glow?: 'none' | 'blue' | 'purple' | 'cyan' | 'magenta';
}

export const Card = React.forwardRef<HTMLDivElement, CardProps>(
  ({ className, variant = 'default', glow = 'none', children, ...props }, ref) => {
    const baseStyles = 'rounded-2xl transition-all duration-200 border relative overflow-hidden';

    const variantStyles = {
      default: 'bg-surface text-foreground border-white/[0.08]',
      elevated: 'bg-surface-elevated text-foreground border-white/[0.08] shadow-md shadow-black/50',
      glass: 'bg-surface/80 backdrop-blur-md text-foreground border-white/[0.08]',
      interactive:
        'bg-surface hover:bg-surface-elevated text-foreground border-white/[0.08] hover:border-white/[0.18] hover:shadow-xl hover:shadow-black/70 cursor-pointer'
    };

    const glowStyles = {
      none: '',
      blue: 'border-blue-500/30',
      purple: 'border-indigo-500/30',
      cyan: 'border-sky-500/30',
      magenta: 'border-rose-500/30'
    };

    return (
      <div
        ref={ref}
        className={cn(baseStyles, variantStyles[variant], glowStyles[glow], className)}
        {...props}
      >
        {children}
      </div>
    );
  }
);

Card.displayName = 'Card';

export const CardHeader: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  className,
  children,
  ...props
}) => (
  <div className={cn('p-5 sm:p-6 pb-2 sm:pb-3', className)} {...props}>
    {children}
  </div>
);

export const CardTitle: React.FC<React.HTMLAttributes<HTMLHeadingElement>> = ({
  className,
  children,
  ...props
}) => (
  <h3 className={cn('text-lg sm:text-xl font-bold text-foreground tracking-tight', className)} {...props}>
    {children}
  </h3>
);

export const CardDescription: React.FC<React.HTMLAttributes<HTMLParagraphElement>> = ({
  className,
  children,
  ...props
}) => (
  <p className={cn('text-xs sm:text-sm text-foreground-muted mt-1 leading-relaxed', className)} {...props}>
    {children}
  </p>
);

export const CardContent: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  className,
  children,
  ...props
}) => (
  <div className={cn('p-5 sm:p-6 pt-2 sm:pt-3', className)} {...props}>
    {children}
  </div>
);

export const CardFooter: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  className,
  children,
  ...props
}) => (
  <div
    className={cn('p-5 sm:p-6 pt-0 border-t border-border/40 mt-auto flex items-center justify-between', className)}
    {...props}
  >
    {children}
  </div>
);
