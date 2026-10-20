import React from 'react';
import { cn } from '../../lib/utils';
import { Badge } from './Badge';

export interface SectionHeadingProps extends React.HTMLAttributes<HTMLDivElement> {
  badge?: string;
  badgeVariant?: 'blue' | 'purple' | 'cyan' | 'magenta' | 'gold';
  title: string;
  subtitle?: string;
  align?: 'left' | 'center';
  level?: 'h1' | 'h2' | 'h3';
}

export const SectionHeading: React.FC<SectionHeadingProps> = ({
  className,
  badge,
  badgeVariant = 'blue',
  title,
  subtitle,
  align = 'center',
  level = 'h2',
  children,
  ...props
}) => {
  const alignStyles = {
    left: 'text-left items-start',
    center: 'text-center items-center mx-auto'
  };

  const HeadingTag = level;

  return (
    <div
      className={cn('flex flex-col mb-10 sm:mb-14 max-w-3xl', alignStyles[align], className)}
      {...props}
    >
      {badge && (
        <div className="mb-3">
          <Badge variant={badgeVariant}>{badge}</Badge>
        </div>
      )}
      <HeadingTag className="text-2xl sm:text-3xl md:text-4xl font-extrabold tracking-tight text-foreground leading-[1.15]">
        {title}
      </HeadingTag>
      {subtitle && (
        <p className="mt-3 sm:mt-4 text-sm sm:text-base md:text-lg text-foreground-muted leading-relaxed">
          {subtitle}
        </p>
      )}
      {children}
    </div>
  );
};
