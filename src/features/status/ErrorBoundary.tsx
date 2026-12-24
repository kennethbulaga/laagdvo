import { Component, type ErrorInfo, type ReactNode } from 'react';
import { ArrowClockwise, House, WarningOctagon } from '@phosphor-icons/react';
import { Button, StickerBadge } from '@/components/ui';
import { usePageMeta } from '@/lib/seo';
import { StatusShell } from './StatusShell';

function ErrorScreen({ error }: { error: Error }) {
  usePageMeta({
    title: 'Something broke | LaagDVO',
    description: 'Something went wrong on LaagDVO. Reload to try again.',
    robots: 'noindex, nofollow',
  });

  return (
    <StatusShell>
      <div className="flex flex-col items-center gap-4">
        <span
          className="medallion-pop flex size-24 items-center justify-center rounded-[28px] border-2 border-danger-deep bg-danger text-white shadow-[0_5px_0_var(--color-danger-deep)] motion-reduce:animate-none"
          aria-hidden="true"
        >
          <WarningOctagon size={52} weight="duotone" />
        </span>
        <StickerBadge variant="danger" tilt="right">Round failed</StickerBadge>
        <h1 className="font-allo-round text-3xl font-black text-ink">Oops, that one crashed</h1>
        <p className="font-allo-friendly text-sm text-ink-secondary">
          Something broke on our side. Reload to try again, or head back to the map.
        </p>
        {import.meta.env.DEV ? (
          <code className="w-full break-words rounded-xl bg-subtle p-3 text-left font-allo-crisp text-xs text-danger-deep">
            {error.message}
          </code>
        ) : null}
      </div>

      <div className="flex w-full max-w-xs flex-col gap-3">
        <Button variant="primary" size="lg" fullWidth onClick={() => window.location.reload()}>
          <ArrowClockwise size={20} weight="bold" aria-hidden="true" />
          Try again
        </Button>
        {/* Plain anchor: a hard navigation clears whatever broke the app state */}
        <a href="/" className="contents">
          <Button variant="secondary" size="lg" fullWidth>
            <House size={20} weight="bold" aria-hidden="true" />
            Back to Davao events
          </Button>
        </a>
      </div>
    </StatusShell>
  );
}

interface State {
  error: Error | null;
}

/** Catches render and lazy-chunk errors. App keys it by pathname so navigating away resets it. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Unhandled UI error', error, info.componentStack);
  }

  render() {
    return this.state.error ? <ErrorScreen error={this.state.error} /> : this.props.children;
  }
}
