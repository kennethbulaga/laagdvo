import { useLayoutEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { Toaster } from 'sonner';
import { AdminPage } from '@/features/admin/AdminPage';
import { EventDetailPage } from '@/features/event-detail/EventDetailPage';
import { HomePage } from '@/features/home/HomePage';
import { SubmitPage } from '@/features/submit/SubmitPage';

function ScrollToTop() {
  const { pathname } = useLocation();

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [pathname]);

  return null;
}

export function App() {
  return (
    <>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/events/:slug" element={<EventDetailPage />} />
        <Route path="/submit" element={<SubmitPage />} />
        <Route path="/admin" element={<AdminPage />} />
      </Routes>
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
