import { useState } from 'react';
import { CATEGORY_ICONS } from '@/components/ui/category-medallion';
import type { EventCategory } from '@/lib/events-schema';
import { cn } from '@/lib/utils';

const CATEGORY_ART_BG: Record<EventCategory, string> = {
  market: 'bg-[#fff3e0] text-cat-market-deep',
  food: 'bg-[#ffeaea] text-cat-food-deep',
  music: 'bg-[#fae8ff] text-cat-music-deep',
  sports: 'bg-gulf-pale text-cat-sports-deep',
  festival: 'bg-gold-pale text-ink-deep',
  community: 'bg-brand-pale text-brand-deep',
};

export interface EventPosterProps {
  posterUrl: string | null;
  title: string;
  category: EventCategory;
  className?: string;
  iconSize?: number;
}

/** Renders the real event poster or falls back cleanly to a category-themed tile if missing/404. */
export function EventPoster({
  posterUrl,
  title,
  category,
  className,
  iconSize = 36,
}: EventPosterProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const failed = Boolean(posterUrl && failedUrl === posterUrl);

  if (posterUrl && !failed) {
    return (
      <img
        src={posterUrl}
        alt={`${title} poster`}
        loading="lazy"
        decoding="async"
        onError={() => setFailedUrl(posterUrl)}
        className={cn('h-full w-full object-cover', className)}
      />
    );
  }

  const Icon = CATEGORY_ICONS[category];
  return (
    <div
      className={cn(
        'relative flex h-full w-full items-center justify-center overflow-hidden p-2 text-center select-none',
        CATEGORY_ART_BG[category],
        className,
      )}
      aria-label={`${title} placeholder poster`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.14] [background-image:radial-gradient(currentColor_1.5px,transparent_1.5px)] [background-size:12px_12px]"
      />
      <span className="relative inline-flex items-center justify-center rounded-2xl border-2 border-current/15 bg-canvas/85 p-2.5 shadow-[0_2px_0_rgb(0_0_0/0.06)]">
        <Icon size={iconSize} weight="duotone" aria-hidden="true" />
      </span>
    </div>
  );
}
