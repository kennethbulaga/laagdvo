import type { ComponentType } from 'react';
import {
  Confetti,
  ForkKnife,
  MusicNotes,
  PersonSimpleRun,
  Storefront,
  UsersThree,
  type IconProps,
} from '@phosphor-icons/react';
import { cva, type VariantProps } from 'class-variance-authority';
import {
  EVENT_CATEGORY_LABELS,
  type EventCategory,
} from '@/lib/events-schema';
import { cn } from '@/lib/utils';

export const CATEGORY_ICONS: Record<EventCategory, ComponentType<IconProps>> = {
  market: Storefront,
  food: ForkKnife,
  music: MusicNotes,
  sports: PersonSimpleRun,
  festival: Confetti,
  community: UsersThree,
};

const medallionVariants = cva(
  'inline-flex shrink-0 items-center justify-center border-2 border-b-4 select-none',
  {
    variants: {
      category: {
        market: 'bg-cat-market border-cat-market-deep text-white',
        food: 'bg-cat-food border-cat-food-deep text-white',
        music: 'bg-cat-music border-cat-music-deep text-white',
        sports: 'bg-cat-sports border-cat-sports-deep text-white',
        // Kadayawan Gold needs dark ink for WCAG AA icon legibility
        festival: 'bg-cat-festival border-cat-festival-deep text-ink-deep',
        community: 'bg-cat-community border-cat-community-deep text-ink-deep',
      },
      size: {
        sm: 'size-9 rounded-xl',
        md: 'size-11 rounded-2xl',
        lg: 'size-12 rounded-2xl',
      },
      shape: {
        squircle: '',
        circle: 'rounded-full',
      },
    },
    defaultVariants: {
      size: 'md',
      shape: 'squircle',
    },
  },
);

const ICON_SIZES = {
  sm: 18,
  md: 22,
  lg: 24,
} as const;

export interface CategoryMedallionProps
  extends VariantProps<typeof medallionVariants> {
  category: EventCategory;
  className?: string;
  decorative?: boolean;
}

export function CategoryMedallion({
  category,
  size = 'md',
  shape = 'squircle',
  className,
  decorative = true,
}: CategoryMedallionProps) {
  const Icon = CATEGORY_ICONS[category];
  const resolvedSize = size ?? 'md';

  return (
    <span
      className={cn(medallionVariants({ category, size: resolvedSize, shape }), className)}
      aria-hidden={decorative || undefined}
      aria-label={decorative ? undefined : EVENT_CATEGORY_LABELS[category]}
    >
      <Icon size={ICON_SIZES[resolvedSize]} weight="duotone" aria-hidden="true" />
    </span>
  );
}

const categoryChipVariants = cva(
  [
    'inline-flex items-center gap-1.5 rounded-full border-2 px-2.5 py-1',
    'font-allo-round text-xs font-extrabold whitespace-nowrap select-none',
  ].join(' '),
  {
    variants: {
      category: {
        market: 'bg-[#fff3e0] border-cat-market text-ink-deep',
        food: 'bg-[#ffeaea] border-cat-food text-ink-deep',
        music: 'bg-[#fae8ff] border-cat-music text-ink-deep',
        sports: 'bg-gulf-pale border-cat-sports text-ink-deep',
        festival: 'bg-gold-pale border-cat-festival-deep text-ink-deep',
        community: 'bg-brand-pale border-cat-community-deep text-ink-deep',
      },
    },
  },
);

export interface CategoryChipProps {
  category: EventCategory;
  className?: string;
}

export function CategoryChip({ category, className }: CategoryChipProps) {
  const Icon = CATEGORY_ICONS[category];
  return (
    <span className={cn(categoryChipVariants({ category }), className)}>
      <Icon size={14} weight="duotone" aria-hidden="true" />
      <span>{EVENT_CATEGORY_LABELS[category]}</span>
    </span>
  );
}
