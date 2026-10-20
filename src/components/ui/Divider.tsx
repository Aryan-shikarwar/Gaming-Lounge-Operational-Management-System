import React from 'react';
import { cn } from '../../lib/utils';

export interface DividerProps extends React.HTMLAttributes<HTMLHRElement> {
  glow?: boolean;
}

export const Divider: React.FC<DividerProps> = ({ className, glow = false, ...props }) => {
  return (
    <hr
      className={cn(
        'w-full border-t border-border/60 my-6 sm:my-8',
        glow && 'border-brand-blue/30 shadow-[0_0_15px_rgba(59,130,246,0.2)]',
        className
      )}
      {...props}
    />
  );
};
