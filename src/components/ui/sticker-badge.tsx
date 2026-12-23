import type { HTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

export const stickerBadgeVariants = cva(
  [
    'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5',
    'font-allo-stamp text-xs font-black uppercase tracking-wide whitespace-nowrap',
    'border-2 leading-tight select-none',
  ].join(' '),
  {
    variants: {
      variant: {
        gold: 'bg-gold text-ink-deep border-ink-deep shadow-[0_2px_0_var(--color-ink-deep)]',
        brand: 'bg-brand text-ink-deep border-ink-deep shadow-[0_2px_0_var(--color-ink-deep)]',
        neutral: 'bg-canvas text-ink border-border-chunky',
        danger: 'bg-danger-pale text-danger-deep border-danger',
      },
      tilt: {
        none: '',
        left: '-rotate-3',
        right: 'rotate-2',
      },
    },
    defaultVariants: {
      variant: 'gold',
      tilt: 'none',
    },
  },
);

export interface StickerBadgeProps
  extends HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof stickerBadgeVariants> {}

export function StickerBadge({
  className,
  variant,
  tilt,
  ...props
}: StickerBadgeProps) {
  return (
    <span
      className={cn(stickerBadgeVariants({ variant, tilt }), className)}
      {...props}
    />
  );
}
