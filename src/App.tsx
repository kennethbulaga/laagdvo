import { Route, Routes } from 'react-router';
import { Toaster } from 'sonner';
import { AdminPage } from '@/features/admin/AdminPage';
import { EventDetailPage } from '@/features/event-detail/EventDetailPage';
import { HomePage } from '@/features/home/HomePage';
import { SubmitPage } from '@/features/submit/SubmitPage';

export function App() {
  return (
    <>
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
