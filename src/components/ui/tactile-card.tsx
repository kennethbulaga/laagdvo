import type { HTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

export const tactileCardVariants = cva(
  'bg-canvas border-2 border-border-chunky shadow-[0_4px_0_var(--color-border-chunky)] rounded-[20px] overflow-hidden',
  {
    variants: {
      interactive: {
        true: [
          'transition-[transform,box-shadow,border-color] duration-120 ease-[var(--ease-tactile)]',
          '[@media(hover:hover)_and_(pointer:fine)]:hover:border-border-hover [@media(hover:hover)_and_(pointer:fine)]:hover:-translate-y-0.5',
          'active:translate-y-[2px] active:shadow-[0_1px_0_var(--color-border-chunky)]',
          'motion-reduce:transition-none motion-reduce:hover:translate-y-0 motion-reduce:active:translate-y-0',
        ].join(' '),
        false: '',
      },
      padding: {
        none: '',
        sm: 'p-3.5',
        md: 'p-4',
        lg: 'p-5',
      },
    },
    defaultVariants: {
      interactive: false,
      padding: 'none',
    },
  },
);

export interface TactileCardProps
  extends HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof tactileCardVariants> {}

export function TactileCard({
  className,
  interactive,
  padding,
  ...props
}: TactileCardProps) {
  return (
    <div
      className={cn(tactileCardVariants({ interactive, padding }), className)}
      {...props}
    />
  );
}
