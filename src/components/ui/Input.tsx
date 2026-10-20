import React from 'react';
import { cn } from '../../lib/utils';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  error?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, error, leftIcon, rightIcon, disabled, ...props }, ref) => {
    return (
      <div className="relative flex items-center w-full">
        {leftIcon && (
          <div className="absolute left-3.5 text-foreground-subtle pointer-events-none flex items-center">
            {leftIcon}
          </div>
        )}
        <input
          ref={ref}
          disabled={disabled}
          className={cn(
            'w-full bg-surface-elevated text-foreground text-sm rounded-lg px-4 py-2.5 min-h-[44px] border transition-all duration-150',
            'border-border placeholder:text-foreground-subtle',
            'focus:outline-none focus:border-brand-blue focus:ring-1 focus:ring-brand-blue',
            'disabled:opacity-50 disabled:cursor-not-allowed',
            leftIcon ? 'pl-10' : 'pl-4',
            rightIcon ? 'pr-10' : 'pr-4',
            error && 'border-error focus:border-error focus:ring-error',
            className
          )}
          {...props}
        />
        {rightIcon && (
          <div className="absolute right-3.5 text-foreground-subtle pointer-events-none flex items-center">
            {rightIcon}
          </div>
        )}
      </div>
    );
  }
);

Input.displayName = 'Input';
