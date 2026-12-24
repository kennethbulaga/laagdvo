import { ArrowUpRight, FacebookLogo } from '@phosphor-icons/react';
import { cn } from '@/lib/utils';

const FACEBOOK_PAGE_URL =
  'https://www.facebook.com/profile.php?id=61598158372821';
const DEVELOPER_URL = 'https://kennethbulaga.co/';

export function SiteFooter({ className }: { className?: string }) {
  return (
    <footer
      className={cn(
        'mt-auto flex flex-col items-center gap-2.5 text-center font-allo-friendly text-xs text-ink-muted',
        className,
      )}
    >
      <a
        href={FACEBOOK_PAGE_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-9 items-center gap-1.5 rounded-full border-2 border-border-chunky bg-canvas px-3.5 py-1.5 font-allo-round text-xs font-extrabold text-ink shadow-[0_3px_0_var(--color-border-chunky)] transition-[transform,box-shadow,border-color,background-color] duration-120 ease-[var(--ease-tactile)] [@media(hover:hover)_and_(pointer:fine)]:hover:border-border-hover active:translate-y-[2px] active:shadow-[0_1px_0_var(--color-border-chunky)] motion-reduce:transition-none motion-reduce:active:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gulf focus-visible:ring-offset-1"
      >
        <FacebookLogo
          size={16}
          weight="fill"
          className="shrink-0 text-[#1877f2]"
          aria-hidden="true"
        />
        <span>Follow or message us on Facebook</span>
        <ArrowUpRight size={13} weight="bold" className="shrink-0 text-ink-secondary" aria-hidden="true" />
      </a>

      <p>
        Developed by{' '}
        <a
          href={DEVELOPER_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-0.5 rounded-sm font-semibold text-ink-secondary underline decoration-border-hover underline-offset-2 transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gulf"
        >
          <span>Kenneth Bulaga</span>
          <ArrowUpRight size={12} weight="bold" aria-hidden="true" />
        </a>
      </p>
    </footer>
  );
}
