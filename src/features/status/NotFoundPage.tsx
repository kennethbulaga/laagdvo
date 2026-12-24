import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { House, MapPin, ArrowCounterClockwise, Question, Wind } from '@phosphor-icons/react';
import { Button, StickerBadge } from '@/components/ui';
import { usePageMeta } from '@/lib/seo';
import { playSuccess, playTap } from '@/lib/sounds';
import { cn } from '@/lib/utils';
import { StatusShell } from './StatusShell';

const TILE_COUNT = 9;
const randomTile = () => Math.floor(Math.random() * TILE_COUNT);

/** 404: a tiny find-the-pin game. No scores or streaks, just a fun way back to the map. */
export function NotFoundPage() {
  const { pathname } = useLocation();
  usePageMeta({
    title: 'Pin not found | LaagDVO',
    description: 'This page is lost. Find the pin to get back to Davao events.',
    robots: 'noindex, nofollow',
  });

  const [pin, setPin] = useState(randomTile);
  const [picked, setPicked] = useState<readonly number[]>([]);
  const found = picked.includes(pin);

  function pick(i: number) {
    if (found || picked.includes(i)) return;
    setPicked([...picked, i]);
    if (i === pin) playSuccess();
    else playTap();
  }

  function playAgain() {
    setPin(randomTile());
    setPicked([]);
    playTap();
  }

  const message = found
    ? `Found it in ${picked.length} ${picked.length === 1 ? 'tap' : 'taps'}!`
    : picked.length
      ? 'Not here. Keep digging.'
      : 'Tap a tile to find the pin.';

  return (
    <StatusShell>
      <div className="flex flex-col items-center gap-2">
        <StickerBadge variant="gold" tilt="left">404</StickerBadge>
        <h1 className="font-allo-round text-3xl font-black text-ink">This pin got lost</h1>
        <p className="font-allo-friendly text-sm text-ink-secondary">
          We couldn&apos;t find{' '}
          <code className="break-all rounded-md bg-subtle px-1.5 py-0.5 font-allo-crisp text-xs text-ink">
            {pathname}
          </code>
          . Find the pin below to head back.
        </p>
      </div>

      <div className="grid w-full max-w-xs grid-cols-3 gap-3" role="group" aria-label="Find the hidden pin">
        {Array.from({ length: TILE_COUNT }, (_, i) => {
          const isPicked = picked.includes(i);
          const isPin = isPicked && i === pin;
          return (
            <button
              key={i}
              type="button"
              disabled={found && !isPin}
              onClick={() => pick(i)}
              aria-label={isPin ? `Tile ${i + 1}: the pin` : isPicked ? `Tile ${i + 1}: empty` : `Tile ${i + 1}`}
              className={cn(
                'flex aspect-square cursor-pointer items-center justify-center rounded-2xl border-2 select-none',
                'transition-[transform,box-shadow] duration-120 ease-[var(--ease-tactile)] motion-reduce:transition-none',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gulf focus-visible:ring-offset-2',
                isPin
                  ? 'medallion-pop translate-y-[3px] border-brand-deep bg-brand text-ink-deep shadow-[0_1px_0_var(--color-brand-deep)] motion-reduce:animate-none'
                  : isPicked
                    ? 'medallion-pop translate-y-[3px] border-border-chunky bg-muted-surface text-ink-muted shadow-[0_1px_0_var(--color-border-chunky)] motion-reduce:animate-none'
                    : 'border-border-chunky bg-canvas text-ink-muted shadow-[0_4px_0_var(--color-border-chunky)] active:translate-y-[3px] active:shadow-[0_1px_0_var(--color-border-chunky)] motion-reduce:active:translate-y-0',
              )}
            >
              {isPin ? (
                <MapPin size={36} weight="fill" aria-hidden="true" />
              ) : isPicked ? (
                <Wind size={28} weight="bold" aria-hidden="true" />
              ) : (
                <Question size={28} weight="bold" aria-hidden="true" />
              )}
            </button>
          );
        })}
      </div>

      <p aria-live="polite" className="font-allo-round text-base font-extrabold text-ink">
        {message}
      </p>

      <div className="flex w-full max-w-xs flex-col gap-3">
        <Link to="/" className="contents">
          <Button variant={found ? 'primary' : 'secondary'} size="lg" fullWidth>
            <House size={20} weight="bold" aria-hidden="true" />
            Back to Davao events
          </Button>
        </Link>
        {found ? (
          <Button variant="ghost" onClick={playAgain}>
            <ArrowCounterClockwise size={18} weight="bold" aria-hidden="true" />
            Play again
          </Button>
        ) : null}
      </div>
    </StatusShell>
  );
}
