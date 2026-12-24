import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { BrandMascot, SiteFooter } from '@/components/ui';

/** Shared chrome for the 404 and crash screens (plain anchor in header so it works outside the router tree state). */
export function StatusShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="border-b-2 border-border-chunky bg-canvas">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center px-4">
          <Link to="/" className="inline-flex items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gulf">
            <BrandMascot size="sm" />
            <span className="font-allo-round text-lg font-black text-ink">LaagDVO</span>
          </Link>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-6 px-4 py-8 text-center">
        {children}
      </main>
      <SiteFooter className="px-4 pb-8" />
    </div>
  );
}
