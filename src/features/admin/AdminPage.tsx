import {
  Suspense,
  lazy,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { Link } from 'react-router';
import {
  ArrowLeft,
  ArrowSquareOut,
  Check,
  Image as ImageIcon,
  MapPin,
  MapTrifold,
  SignOut,
  X,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import {
  BrandMascot,
  Button,
  CategoryChip,
  EventPoster,
  Input,
  StickerBadge,
  TactileCard,
} from '@/components/ui';
import {
  fetchAdminEvents,
  rejectAdminEvent,
  replaceAdminPoster,
  updateAdminEvent,
} from '@/lib/events-api';
import { compressPosterToWebP } from '@/lib/poster-compress';
import {
  DAVAO_VENUES,
  EVENT_AREA_LABELS,
  parseDavaoGoogleMapsCoords,
  type EventRecord,
  type EventStatus,
} from '@/lib/events-schema';
import { formatEventSchedule } from '@/lib/manila-time';
import { usePageMeta } from '@/lib/seo';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

const AdminPinPickerModal = lazy(() => import('./AdminPinPickerModal'));

function isSocialLink(url: string): boolean {
  return /(facebook\.com|fb\.com|instagram\.com)/i.test(url);
}

export function AdminPage() {
  usePageMeta({
    title: 'Admin Queue | LaagDVO',
    description: 'Review pending event submissions for LaagDVO.',
    robots: 'noindex, nofollow',
  });
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [statusTab, setStatusTab] = useState<EventStatus>('pending');
  const [loading, setLoading] = useState(true);
  const [authedEmail, setAuthedEmail] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [pinningEvent, setPinningEvent] = useState<EventRecord | null>(null);

  const loadQueue = async () => {
    setLoading(true);
    try {
      const rows = await fetchAdminEvents();
      setEvents(rows);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to load curation queue.',
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!supabase) {
      void loadQueue();
      return;
    }
    supabase.auth.getUser().then(({ data }) => {
      if (data.user?.email) {
        setAuthedEmail(data.user.email);
        void loadQueue();
      } else {
        setLoading(false);
      }
    });
  }, []);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setAuthLoading(true);
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    setAuthLoading(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setAuthedEmail(data.user.email ?? email);
    void loadQueue();
  };

  const handleSignOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setAuthedEmail(null);
    setEvents([]);
  };

  const handleModerate = async (event: EventRecord, nextStatus: EventStatus) => {
    try {
      const updated =
        nextStatus === 'rejected'
          ? await rejectAdminEvent(event)
          : await updateAdminEvent(event.id, { status: nextStatus });
      setEvents((prev) =>
        prev.map((row) => (row.id === updated.id ? updated : row)),
      );
      toast.success(
        nextStatus === 'published'
          ? `Published "${event.title}"`
          : `Rejected "${event.title}" & cleaned up poster`,
      );
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleSaveMapPin = async (event: EventRecord, lat: number, lng: number) => {
    try {
      const updated = await updateAdminEvent(event.id, { lat, lng });
      setEvents((prev) =>
        prev.map((row) => (row.id === updated.id ? updated : row)),
      );
      toast.success(`Pinned "${event.title}" (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Pin update failed.');
    }
  };

  const handleChangePoster = async (event: EventRecord, file: File) => {
    if (!file.type.startsWith('image/')) {
      toast.error('Please pick a JPG, PNG, or WebP poster image.');
      return;
    }
    try {
      const { blob, dataUrl, kb } = await compressPosterToWebP(file);
      const updated = await replaceAdminPoster(event, blob, dataUrl);
      setEvents((prev) =>
        prev.map((row) => (row.id === updated.id ? updated : row)),
      );
      toast.success(`Updated poster for "${event.title}" (${kb} KB WebP)`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Poster update failed.');
    }
  };

  const handleAssignVenue = async (event: EventRecord, venueId: string) => {
    const venue = DAVAO_VENUES.find((v) => v.id === venueId);
    if (!venue) return;
    try {
      const updated = await updateAdminEvent(event.id, {
        lat: venue.lat,
        lng: venue.lng,
        area: venue.area,
      });
      setEvents((prev) =>
        prev.map((row) => (row.id === updated.id ? updated : row)),
      );
      toast.success(`Pinned to ${venue.name}`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Pin update failed.');
    }
  };

  const handlePasteCoords = async (event: EventRecord, raw: string) => {
    const parsed = parseDavaoGoogleMapsCoords(raw);
    const pairMatch = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(
      raw,
    );
    const lat = parsed ? parsed.lat : pairMatch ? Number(pairMatch[1]) : null;
    const lng = parsed ? parsed.lng : pairMatch ? Number(pairMatch[2]) : null;

    if (lat === null || lng === null) {
      toast.error('Paste a Google Maps URL with @lat,lng or "lat, lng".');
      return;
    }
    if (lat < 6.95 || lat > 7.4 || lng < 125.25 || lng > 125.85) {
      toast.error('Coordinates are outside Davao bounds.');
      return;
    }

    try {
      const updated = await updateAdminEvent(event.id, { lat, lng });
      setEvents((prev) =>
        prev.map((row) => (row.id === updated.id ? updated : row)),
      );
      toast.success(`Pinned (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Pin update failed.');
    }
  };

  const filtered = events.filter((e) => e.status === statusTab);
  const counts: Record<EventStatus, number> = {
    pending: events.filter((e) => e.status === 'pending').length,
    published: events.filter((e) => e.status === 'published').length,
    rejected: events.filter((e) => e.status === 'rejected').length,
  };

  return (
    <div className="flex min-h-dvh flex-col bg-subtle">
      <header className="sticky top-0 z-20 border-b-2 border-border-chunky bg-canvas px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top,0px))]">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Link
              to="/"
              aria-label="Back to events"
              className="inline-flex size-10 items-center justify-center rounded-xl border-2 border-border-chunky border-b-4 bg-canvas text-ink"
            >
              <ArrowLeft size={18} weight="bold" aria-hidden="true" />
            </Link>
            <BrandMascot size="sm" />
            <h1 className="font-allo-round text-lg font-black text-ink">
              Admin Queue
            </h1>
          </div>

          {authedEmail ? (
            <Button variant="header" size="sm" onClick={handleSignOut}>
              <SignOut size={16} weight="bold" aria-hidden="true" />
              <span>Sign out</span>
            </Button>
          ) : (
            <StickerBadge variant="gold">Demo Mode</StickerBadge>
          )}
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4 px-4 py-5 pb-12">
        {isSupabaseConfigured && !authedEmail ? (
          <TactileCard padding="lg" className="mx-auto mt-8 w-full max-w-sm">
            <form onSubmit={handleLogin} className="flex flex-col gap-3.5">
              <h2 className="font-allo-round text-xl font-black text-ink">
                Admin Sign In
              </h2>
              <p className="text-xs text-ink-secondary">
                Requires an account with{' '}
                <code className="font-allo-crisp">app_metadata.role = admin</code>.
              </p>
              <Input
                type="email"
                required
                placeholder="admin@laagdvo.ph"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <Input
                type="password"
                required
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <Button type="submit" variant="primary" fullWidth disabled={authLoading}>
                {authLoading ? 'Signing in…' : 'Sign In'}
              </Button>
            </form>
          </TactileCard>
        ) : (
          <>
            {!isSupabaseConfigured ? (
              <div className="rounded-2xl border-2 border-gold-deep bg-gold-pale px-4 py-2.5 text-xs font-bold text-ink-deep">
                Sample mode is active because Supabase env vars are not set yet.
                Changes stay in this browser tab, and approving an event moves
                it onto the home list and map.
              </div>
            ) : null}

            {/* Status Tabs */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              {(['pending', 'published', 'rejected'] as const).map((tab) => {
                const active = statusTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setStatusTab(tab)}
                    className={
                      active
                        ? 'min-h-10 cursor-pointer rounded-full border-2 border-brand-deep border-b-4 bg-brand px-4 font-allo-round text-sm font-extrabold capitalize text-ink-deep tabular-nums'
                        : 'min-h-10 cursor-pointer rounded-full border-2 border-border-chunky border-b-4 bg-canvas px-4 font-allo-round text-sm font-extrabold capitalize text-ink tabular-nums'
                    }
                  >
                    {tab} ({counts[tab]})
                  </button>
                );
              })}
            </div>

            {loading ? (
              <TactileCard padding="lg">Loading queue…</TactileCard>
            ) : filtered.length === 0 ? (
              <TactileCard padding="lg" className="text-center text-sm text-ink-secondary">
                No {statusTab} events right now.
              </TactileCard>
            ) : (
              <div className="flex flex-col gap-4">
                {filtered.map((event) => (
                  <AdminEventRow
                    key={event.id}
                    event={event}
                    onApprove={() => handleModerate(event, 'published')}
                    onReject={() => handleModerate(event, 'rejected')}
                    onAssignVenue={(venueId) =>
                      handleAssignVenue(event, venueId)
                    }
                    onPasteCoords={(raw) => handlePasteCoords(event, raw)}
                    onOpenMapPicker={() => setPinningEvent(event)}
                    onChangePoster={(file) => void handleChangePoster(event, file)}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </main>

      {pinningEvent ? (
        <Suspense fallback={null}>
          <AdminPinPickerModal
            event={pinningEvent}
            onSave={(lat, lng) => void handleSaveMapPin(pinningEvent, lat, lng)}
            onClose={() => setPinningEvent(null)}
          />
        </Suspense>
      ) : null}
    </div>
  );
}

function AdminEventRow({
  event,
  onApprove,
  onReject,
  onAssignVenue,
  onPasteCoords,
  onOpenMapPicker,
  onChangePoster,
}: {
  event: EventRecord;
  onApprove: () => void;
  onReject: () => void;
  onAssignVenue: (venueId: string) => void;
  onPasteCoords: (raw: string) => void;
  onOpenMapPicker: () => void;
  onChangePoster: (file: File) => void;
}) {
  const [coordInput, setCoordInput] = useState('');
  const posterInputRef = useRef<HTMLInputElement | null>(null);
  const missingPin = event.lat === null || event.lng === null;

  const handlePosterPicked = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onChangePoster(file);
    e.target.value = '';
  };

  return (
    <TactileCard padding="md" className="flex flex-col gap-4">
      <div className="flex flex-col gap-3.5 sm:flex-row">
        <div className="size-28 shrink-0 overflow-hidden rounded-2xl border-2 border-border-chunky bg-subtle">
          <EventPoster
            posterUrl={event.poster_url}
            title={event.title}
            category={event.category}
            iconSize={38}
          />
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <CategoryChip category={event.category} />
            {!event.is_davao ? (
              <StickerBadge variant="danger">Outside Davao</StickerBadge>
            ) : null}
            {missingPin ? (
              <StickerBadge variant="danger">Missing Pin</StickerBadge>
            ) : (
              <StickerBadge variant="brand">
                Pinned {event.lat?.toFixed(4)}, {event.lng?.toFixed(4)}
              </StickerBadge>
            )}
            {!isSocialLink(event.source_url) ? (
              <StickerBadge variant="neutral">Non-FB/IG Link</StickerBadge>
            ) : null}
          </div>

          <h2 className="font-allo-round text-lg font-extrabold text-ink">
            {event.title}
          </h2>
          <p className="font-allo-friendly text-xs font-semibold text-ink-secondary tabular-nums">
            {formatEventSchedule(event)} · {event.entry_fee}
          </p>
          <p className="font-allo-friendly text-xs text-ink-muted">
            {event.venue_name} · {EVENT_AREA_LABELS[event.area]}
          </p>
          <a
            href={event.source_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex w-fit items-center gap-1 font-allo-crisp text-xs font-bold text-gulf-deep underline"
          >
            <span>Open Source Link</span>
            <ArrowSquareOut size={14} weight="bold" aria-hidden="true" />
          </a>
        </div>
      </div>

      {/* Quick Pin Helper */}
      <div className="grid grid-cols-1 gap-2 rounded-2xl border-2 border-border-chunky bg-subtle p-3 sm:grid-cols-2">
        <select
          aria-label={`Assign known Davao venue for ${event.title}`}
          defaultValue=""
          onChange={(e) => {
            if (e.target.value) onAssignVenue(e.target.value);
          }}
          className="min-h-10 rounded-xl border-2 border-border-chunky bg-canvas px-3 text-xs font-bold text-ink"
        >
          <option value="">Quick-pin known Davao venue…</option>
          {DAVAO_VENUES.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>

        <div className="flex gap-1.5">
          <Input
            value={coordInput}
            onChange={(e) => setCoordInput(e.target.value)}
            placeholder="Paste Maps URL or lat, lng"
            className="min-h-10 py-1.5 text-xs"
          />
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              onPasteCoords(coordInput);
              setCoordInput('');
            }}
          >
            <MapPin size={15} weight="duotone" aria-hidden="true" />
            Pin
          </Button>
        </div>
      </div>

      {/* Moderation Actions */}
      <div className="flex flex-wrap items-center gap-2">
        {event.status !== 'published' ? (
          <Button variant="primary" size="sm" onClick={onApprove}>
            <Check size={16} weight="bold" aria-hidden="true" />
            Approve &amp; Publish
          </Button>
        ) : null}

        <Button variant="secondary" size="sm" onClick={onOpenMapPicker}>
          <MapTrifold size={16} weight="bold" aria-hidden="true" />
          Pick on Map
        </Button>

        <input
          ref={posterInputRef}
          type="file"
          accept="image/webp,image/jpeg,image/png"
          onChange={handlePosterPicked}
          className="sr-only"
          aria-label={`Change poster for ${event.title}`}
        />
        <Button
          variant="secondary"
          size="sm"
          onClick={() => posterInputRef.current?.click()}
        >
          <ImageIcon size={16} weight="duotone" aria-hidden="true" />
          Change Poster
        </Button>

        {event.status !== 'rejected' ? (
          <Button variant="danger" size="sm" onClick={onReject}>
            <X size={16} weight="bold" aria-hidden="true" />
            Reject
          </Button>
        ) : null}

        <a
          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
            `${event.venue_name} Davao City`,
          )}`}
          target="_blank"
          rel="noopener noreferrer"
          className="ml-auto font-allo-round text-xs font-extrabold text-ink-secondary underline"
        >
          Search in Google Maps
        </a>
      </div>
    </TactileCard>
  );
}
