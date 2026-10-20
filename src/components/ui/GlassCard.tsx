import React from 'react';
import { cn } from '../../lib/utils';

export interface GlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  accent?: 'blue' | 'cyan' | 'purple' | 'magenta' | 'none';
}

export const GlassCard = React.forwardRef<HTMLDivElement, GlassCardProps>(
  ({ className, accent = 'none', children, ...props }, ref) => {
    const accentBorder = {
      none: 'border-white/10 hover:border-white/20',
      blue: 'border-blue-500/25 hover:border-blue-500/40 shadow-[0_0_25px_-5px_rgba(59,130,246,0.15)]',
      cyan: 'border-cyan-500/25 hover:border-cyan-500/40 shadow-[0_0_25px_-5px_rgba(6,182,212,0.15)]',
      purple: 'border-purple-500/25 hover:border-purple-500/40 shadow-[0_0_25px_-5px_rgba(139,92,246,0.15)]',
      magenta: 'border-pink-500/25 hover:border-pink-500/40 shadow-[0_0_25px_-5px_rgba(236,72,153,0.15)]'
    };

    return (
      <div
        ref={ref}
        className={cn(
          'relative rounded-2xl bg-surface/70 backdrop-blur-md border transition-all duration-200 overflow-hidden',
          accentBorder[accent],
          className
        )}
        {...props}
      >
        {children}
      </div>
    );
  }
);

GlassCard.displayName = 'GlassCard';
