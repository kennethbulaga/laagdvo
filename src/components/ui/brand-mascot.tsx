import { cn } from '@/lib/utils';

export interface BrandMascotProps {
  size?: 'sm' | 'md';
  className?: string;
}

/** LaagDVO "Laag Pin-L" brand emblem on a tactile Mt. Apo Green tile (matches favicon). */
export function BrandMascot({ size = 'md', className }: BrandMascotProps) {
  const box = size === 'sm' ? 'size-9 rounded-xl' : 'size-11 rounded-xl';
  const svgSize = size === 'sm' ? 'size-6' : 'size-7';

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center bg-brand-deep border-2 border-[#14532d] border-b-4 select-none',
        box,
        className,
      )}
      aria-hidden="true"
    >
      <svg viewBox="0 0 256 256" className={svgSize}>
        <path
          fill="#ffffff"
          d="M 32 58 A 26 26 0 0 1 84 58 V 156 A 16 16 0 0 0 100 172 H 198 A 26 26 0 0 1 198 224 H 58 A 26 26 0 0 1 32 198 Z"
        />
        <path
          fill="#ffc800"
          fillRule="evenodd"
          d="M 131.6 112.1 A 50 50 0 1 1 204.4 112.1 L 172.8 148.6 A 6 6 0 0 1 163.2 148.6 Z M 168 58 A 20 20 0 1 0 168 98 A 20 20 0 1 0 168 58 Z"
        />
      </svg>
    </span>
  );
}
