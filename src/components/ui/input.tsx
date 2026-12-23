import type { InputHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

const FIELD_BASE = [
  'w-full bg-canvas text-ink font-allo-crisp text-[16px] leading-snug',
  'border-2 border-border-chunky shadow-[0_3px_0_var(--color-border-chunky)] rounded-2xl px-4 py-3',
  'placeholder:text-ink-muted',
  'transition-[border-color,box-shadow] duration-120 ease-[var(--ease-tactile)]',
  'focus-visible:outline-none focus-visible:border-gulf focus-visible:shadow-[0_3px_0_var(--color-gulf)] focus-visible:ring-2 focus-visible:ring-gulf/20',
  'aria-[invalid=true]:border-danger aria-[invalid=true]:shadow-[0_3px_0_var(--color-danger)] aria-[invalid=true]:focus-visible:ring-danger/25',
  'disabled:cursor-not-allowed disabled:bg-subtle disabled:opacity-60',
].join(' ');

export type InputProps = InputHTMLAttributes<HTMLInputElement>;

export function Input({ className, ...props }: InputProps) {
  return <input className={cn(FIELD_BASE, 'min-h-12', className)} {...props} />;
}

export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement>;

export function Textarea({ className, ...props }: TextareaProps) {
  return (
    <textarea
      className={cn(FIELD_BASE, 'min-h-24 resize-y', className)}
      {...props}
    />
  );
}
