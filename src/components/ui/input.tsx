import type { InputHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

const FIELD_BASE = [
  'w-full bg-canvas text-ink font-allo-crisp text-[16px] leading-snug',
  'border-2 border-border-chunky border-b-4 rounded-2xl px-4 py-3',
  'placeholder:text-ink-muted',
  'transition-colors duration-120 ease-[var(--ease-tactile)]',
  'focus-visible:outline-none focus-visible:border-gulf focus-visible:ring-2 focus-visible:ring-gulf/25',
  'aria-[invalid=true]:border-danger aria-[invalid=true]:focus-visible:ring-danger/25',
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
