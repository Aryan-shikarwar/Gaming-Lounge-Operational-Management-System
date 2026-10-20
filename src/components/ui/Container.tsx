import React from 'react';
import { cn } from '../../lib/utils';

export interface ContainerProps extends React.HTMLAttributes<HTMLDivElement> {
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  cleanPadding?: boolean;
}

export const Container: React.FC<ContainerProps> = ({
  className,
  size = 'lg',
  cleanPadding = false,
  children,
  ...props
}) => {
  const sizeStyles = {
    sm: 'max-w-3xl',
    md: 'max-w-5xl',
    lg: 'max-w-7xl',
    xl: 'max-w-[1400px]',
    full: 'max-w-full'
  };

  const paddingStyle = cleanPadding ? '' : 'px-4 sm:px-6 lg:px-8';

  return (
    <div className={cn('w-full mx-auto', sizeStyles[size], paddingStyle, className)} {...props}>
      {children}
    </div>
  );
};
