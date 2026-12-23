import type { ButtonHTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

export const buttonVariants = cva(
  [
    'inline-flex items-center justify-center gap-2 font-allo-round font-extrabold',
    'select-none cursor-pointer transition-[transform,box-shadow,background-color] duration-120 ease-[var(--ease-tactile)]',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gulf focus-visible:ring-offset-2',
    'disabled:pointer-events-none disabled:opacity-50',
    'motion-reduce:transition-none motion-reduce:active:translate-y-0',
  ].join(' '),
  {
    variants: {
      variant: {
        // Deep ink on Mt. Apo Green (WCAG AAA); solid bottom shadow avoids layout-reflowing border-width
        primary: [
          'bg-brand text-ink-deep border-2 border-brand-deep shadow-[0_4px_0_var(--color-brand-deep)] rounded-2xl',
          '[@media(hover:hover)_and_(pointer:fine)]:hover:bg-brand-light',
          'active:translate-y-[3px] active:shadow-[0_1px_0_var(--color-brand-deep)]',
        ].join(' '),
        header: [
          'bg-canvas text-ink border-2 border-brand-deep shadow-[0_3px_0_var(--color-brand-deep)] rounded-xl',
          '[@media(hover:hover)_and_(pointer:fine)]:hover:bg-subtle',
          'active:translate-y-[2px] active:shadow-[0_1px_0_var(--color-brand-deep)]',
        ].join(' '),
        secondary: [
          'bg-canvas text-ink border-2 border-border-chunky shadow-[0_3px_0_var(--color-border-chunky)] rounded-2xl',
          '[@media(hover:hover)_and_(pointer:fine)]:hover:border-border-hover [@media(hover:hover)_and_(pointer:fine)]:hover:bg-subtle',
          'active:translate-y-[2px] active:shadow-[0_1px_0_var(--color-border-chunky)]',
        ].join(' '),
        ink: [
          'bg-ink text-white border-2 border-ink-deep shadow-[0_4px_0_var(--color-ink-deep)] rounded-full',
          '[@media(hover:hover)_and_(pointer:fine)]:hover:bg-ink-deep',
          'active:translate-y-[3px] active:shadow-[0_1px_0_var(--color-ink-deep)]',
        ].join(' '),
        danger: [
          'bg-danger text-white border-2 border-danger-deep shadow-[0_4px_0_var(--color-danger-deep)] rounded-2xl',
          '[@media(hover:hover)_and_(pointer:fine)]:hover:brightness-105',
          'active:translate-y-[3px] active:shadow-[0_1px_0_var(--color-danger-deep)]',
        ].join(' '),
        ghost: [
          'bg-transparent text-ink border-2 border-transparent rounded-2xl',
          '[@media(hover:hover)_and_(pointer:fine)]:hover:bg-subtle',
          'active:scale-[0.97]',
        ].join(' '),
      },
      size: {
        sm: 'min-h-10 px-3.5 text-sm',
        md: 'min-h-11 px-5 text-base',
        lg: 'min-h-13 px-6 text-base',
        icon: 'size-11 p-0',
      },
      fullWidth: {
        true: 'w-full',
        false: '',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
      fullWidth: false,
    },
  },
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export function Button({
  className,
  variant,
  size,
  fullWidth,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(buttonVariants({ variant, size, fullWidth }), className)}
      {...props}
    />
  );
}
