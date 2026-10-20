import React from 'react';
import { cn } from '../../lib/utils';
import { Container, type ContainerProps } from './Container';

export interface SectionProps extends React.HTMLAttributes<HTMLElement> {
  spacing?: 'sm' | 'md' | 'lg' | 'none';
  background?: 'transparent' | 'surface' | 'elevated' | 'gradient';
  containerSize?: ContainerProps['size'];
  withContainer?: boolean;
}

export const Section = React.forwardRef<HTMLElement, SectionProps>(
  (
    {
      className,
      spacing = 'md',
      background = 'transparent',
      containerSize = 'lg',
      withContainer = true,
      children,
      ...props
    },
    ref
  ) => {
    const spacingStyles = {
      none: '',
      sm: 'py-10 sm:py-14',
      md: 'py-16 sm:py-20 lg:py-24',
      lg: 'py-20 sm:py-28 lg:py-32'
    };

    const backgroundStyles = {
      transparent: '',
      surface: 'bg-surface/50 border-y border-border/40',
      elevated: 'bg-surface-elevated/40 border-y border-border/60',
      gradient: 'bg-gradient-to-b from-background via-surface-elevated/20 to-background border-y border-border/30'
    };

    return (
      <section
        ref={ref}
        className={cn('relative w-full overflow-hidden', spacingStyles[spacing], backgroundStyles[background], className)}
        {...props}
      >
        {withContainer ? <Container size={containerSize}>{children}</Container> : children}
      </section>
    );
  }
);

Section.displayName = 'Section';
