import React from 'react';
import { cn } from '../../lib/utils';

export interface LoadingStateProps {
  message?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const LoadingState: React.FC<LoadingStateProps> = ({
  message = 'Loading lounge data...',
  size = 'md',
  className
}) => {
  const spinnerSizes = {
    sm: 'w-5 h-5 border-2',
    md: 'w-8 h-8 border-3',
    lg: 'w-12 h-12 border-4'
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn('flex flex-col items-center justify-center p-8 sm:p-12 text-center', className)}
    >
      <div
        className={cn(
          'rounded-full border-brand-blue/30 border-t-brand-cyan animate-spin',
          spinnerSizes[size]
        )}
      />
      {message && (
        <p className="mt-4 text-xs sm:text-sm font-medium text-foreground-muted tracking-wide animate-pulse">
          {message}
        </p>
      )}
      <span className="sr-only">{message}</span>
    </div>
  );
};
