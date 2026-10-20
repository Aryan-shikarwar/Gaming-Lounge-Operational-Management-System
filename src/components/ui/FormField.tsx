import React from 'react';
import { cn } from '../../lib/utils';

export interface FormFieldProps extends React.HTMLAttributes<HTMLDivElement> {
  label?: string;
  error?: string;
  hint?: string;
  required?: boolean;
  htmlFor?: string;
}

export const FormField: React.FC<FormFieldProps> = ({
  className,
  label,
  error,
  hint,
  required,
  htmlFor,
  children,
  ...props
}) => {
  return (
    <div className={cn('flex flex-col gap-1.5 w-full', className)} {...props}>
      {label && (
        <label
          htmlFor={htmlFor}
          className="text-xs sm:text-sm font-medium text-foreground-muted flex items-center justify-between"
        >
          <span>
            {label} {required && <span className="text-brand-magenta font-bold">*</span>}
          </span>
        </label>
      )}
      {children}
      {hint && !error && <p className="text-xs text-foreground-subtle">{hint}</p>}
      {error && <p className="text-xs text-error font-medium">{error}</p>}
    </div>
  );
};
