import { Suspense, lazy, useLayoutEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { Toaster } from 'sonner';
import { HomePage } from '@/features/home/HomePage';
import { ErrorBoundary } from '@/features/status/ErrorBoundary';

const NotFoundPage = lazy(() =>
  import('@/features/status/NotFoundPage').then((m) => ({
    default: m.NotFoundPage,
  })),
);

const EventDetailPage = lazy(() =>
  import('@/features/event-detail/EventDetailPage').then((m) => ({
    default: m.EventDetailPage,
  })),
);
const SubmitPage = lazy(() =>
  import('@/features/submit/SubmitPage').then((m) => ({
    default: m.SubmitPage,
  })),
);
const AdminPage = lazy(() =>
  import('@/features/admin/AdminPage').then((m) => ({
    default: m.AdminPage,
  })),
);

function RouteFallback() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas font-allo-round text-sm font-extrabold text-ink-secondary">
      Loading…
    </div>
  );
}

function ScrollToTop() {
  const { pathname } = useLocation();

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [pathname]);

  return null;
}

export function App() {
  const { pathname } = useLocation();

  return (
    <>
      <ScrollToTop />
      <ErrorBoundary key={pathname}>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/events/:slug" element={<EventDetailPage />} />
            <Route path="/submit" element={<SubmitPage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
      <Toaster
        position="bottom-center"
        toastOptions={{
          className:
            'font-allo-round font-extrabold border-2 border-ink-deep rounded-2xl',
        }}
      />
    </>
  );
}
