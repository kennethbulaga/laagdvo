import { cn } from '@/lib/utils';

export interface BrandMascotProps {
  size?: 'sm' | 'md';
  className?: string;
}

/** Minimal smiling Davao durian/map-pin emblem from the approved Stitch header. */
export function BrandMascot({ size = 'md', className }: BrandMascotProps) {
  const box = size === 'sm' ? 'size-9 rounded-xl' : 'size-11 rounded-xl';
  const svgSize = size === 'sm' ? 'size-6' : 'size-7';

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center bg-gold border-2 border-gold-deep border-b-4 select-none',
        box,
        className,
      )}
      aria-hidden="true"
    >
      <svg viewBox="0 0 36 36" className={svgSize}>
        <path
          d="M18 3 L21 7 L26 6 L26 11 L30 14 L27 19 L29 24 L24 27 L18 33 L12 27 L7 24 L9 19 L6 14 L10 11 L10 6 L15 7 Z"
          fill="#22c55e"
          stroke="#2b2b2b"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <circle cx="14" cy="17" r="2" fill="#2b2b2b" />
        <circle cx="22" cy="17" r="2" fill="#2b2b2b" />
        <path
          d="M15 21 Q18 24 21 21"
          fill="none"
          stroke="#2b2b2b"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}
