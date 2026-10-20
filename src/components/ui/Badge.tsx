import React from 'react';
import { cn } from '../../lib/utils';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'blue' | 'purple' | 'cyan' | 'magenta' | 'gold' | 'success' | 'warning' | 'error' | 'muted';
  size?: 'sm' | 'md';
}

export const Badge: React.FC<BadgeProps> = ({
  className,
  variant = 'blue',
  size = 'md',
  children,
  ...props
}) => {
  const baseStyles =
    'inline-flex items-center font-semibold uppercase tracking-wider rounded-full border select-none shrink-0';

  const sizeStyles = {
    sm: 'text-[10px] px-2.5 py-0.5 leading-tight',
    md: 'text-xs px-3 py-1 leading-tight'
  };

  const variantStyles = {
    blue: 'bg-blue-500/10 text-blue-300 border-blue-500/25',
    purple: 'bg-indigo-500/10 text-indigo-300 border-indigo-500/25',
    cyan: 'bg-sky-500/10 text-sky-300 border-sky-500/25',
    magenta: 'bg-rose-500/10 text-rose-300 border-rose-500/25',
    gold: 'bg-amber-500/10 text-amber-300 border-amber-500/25',
    success: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25',
    warning: 'bg-amber-500/10 text-amber-300 border-amber-500/25',
    error: 'bg-rose-500/10 text-rose-300 border-rose-500/25',
    muted: 'bg-white/[0.04] text-slate-300 border-white/[0.08]'
  };

  return (
    <span className={cn(baseStyles, sizeStyles[size], variantStyles[variant], className)} {...props}>
      {children}
    </span>
  );
};
