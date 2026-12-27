import {
  Suspense,
  lazy,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import { Link } from 'react-router';
import {
  ArrowLeft,
  ArrowSquareOut,
  Check,
  Clock,
  CloudArrowUp,
  GoogleLogo,
  Image as ImageIcon,
  MagnifyingGlass,
  MapPin,
  MapTrifold,
  PencilSimple,
  Plus,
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
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
  StickerBadge,
  TactileCard,
  Textarea,
  buttonVariants,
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
  EVENT_CATEGORY_LABELS,
  EventAreaSchema,
  EventCategorySchema,
  HttpsUrlSchema,
  parseDavaoGoogleMapsCoords,
  type EventArea,
  type EventCategory,
  type EventRecord,
  type EventStatus,
} from '@/lib/events-schema';
import {
  comparePublishedByProximity,
  formatEventSchedule,
} from '@/lib/manila-time';
import { usePageMeta } from '@/lib/seo';
import { playError, playSuccess, playTap } from '@/lib/sounds';
import { supabase } from '@/lib/supabase';

const AdminPinPickerModal = lazy(() => import('./AdminPinPickerModal'));
const ALL_AREAS = EventAreaSchema.options;
const ALL_CATEGORIES = EventCategorySchema.options;

type AdminQueueView = EventStatus | 'missing-poster' | 'missing-pin';

function isSocialLink(url: string): boolean {
  return /(facebook\.com|fb\.com|instagram\.com)/i.test(url);
}

/** Reads the JWT app_metadata.role claim injected by the Custom Access Token Hook (RLS enforces server-side). */
function hasAdminClaim(accessToken: string | undefined): boolean {
  if (!accessToken) return false;
  try {
    const payload = accessToken.split('.')[1];
    if (!payload) return false;
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
    const decoded = JSON.parse(atob(padded)) as {
      app_metadata?: { role?: unknown };
    };
    return decoded.app_metadata?.role === 'admin';
  } catch {
    return false;
  }
}

function readOAuthErrorFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const searchParams = new URLSearchParams(window.location.search);
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  return (
    searchParams.get('error_description') ??
    hashParams.get('error_description') ??
    null
  );
}

export function AdminPage() {
  usePageMeta({
    title: 'Admin Queue | LaagDVO',
    description: 'Review pending event submissions for LaagDVO.',
    robots: 'noindex, nofollow',
  });
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [queueView, setQueueView] = useState<AdminQueueView>('pending');
  const [categoryFilter, setCategoryFilter] = useState<EventCategory | 'all'>(
    'all',
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(() => Boolean(supabase));
  const [nowMs] = useState(() => Date.now());
  const [authedEmail, setAuthedEmail] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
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
    const oauthError = readOAuthErrorFromUrl();
    if (oauthError) {
      toast.error(oauthError);
      window.history.replaceState({}, '', window.location.pathname);
    }

    if (!supabase) {
      return;
    }

    const syncSession = (
      email: string | null,
      accessToken: string | undefined,
    ) => {
      setAuthedEmail(email);
      const adminOk = Boolean(email) && hasAdminClaim(accessToken);
      setIsAdmin(adminOk);
      if (adminOk) {
        void loadQueue();
      } else {
        setEvents([]);
        setLoading(false);
      }
    };

    supabase.auth.getSession().then(({ data }) => {
      syncSession(
        data.session?.user.email ?? null,
        data.session?.access_token,
      );
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      syncSession(session?.user.email ?? null, session?.access_token);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const handleGoogleLogin = async () => {
    if (!supabase) return;
    setAuthLoading(true);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/admin`,
      },
    });
    if (error) {
      setAuthLoading(false);
      toast.error(error.message);
    }
  };

  const handleSignOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setAuthedEmail(null);
    setIsAdmin(false);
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
      if (nextStatus === 'published') {
        playSuccess();
      } else {
        playError();
      }
      toast.success(
        nextStatus === 'published'
          ? `Published "${event.title}"`
          : `Rejected "${event.title}" & cleaned up poster`,
      );
    } catch (err: unknown) {
      playError();
      toast.error(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleSaveMapPin = async (event: EventRecord, lat: number, lng: number) => {
    try {
      const updated = await updateAdminEvent(event.id, { lat, lng });
      setEvents((prev) =>
        prev.map((row) => (row.id === updated.id ? updated : row)),
      );
      playSuccess();
      toast.success(`Pinned "${event.title}" (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
    } catch (err: unknown) {
      playError();
      toast.error(err instanceof Error ? err.message : 'Pin update failed.');
    }
  };

  const handleSaveDetails = async (
    event: EventRecord,
    patch: {
      title: string;
      entry_fee: string;
      venue_name: string;
      area: EventArea;
      source_url: string;
      description: string | null;
    },
  ): Promise<boolean> => {
    try {
      const updated = await updateAdminEvent(event.id, patch);
      setEvents((prev) =>
        prev.map((row) => (row.id === updated.id ? updated : row)),
      );
      playSuccess();
      toast.success(`Saved details for "${updated.title}"`);
      return true;
    } catch (err: unknown) {
      playError();
      toast.error(err instanceof Error ? err.message : 'Update failed.');
      return false;
    }
  };

  const handleUploadPoster = async (
    event: EventRecord,
    blob: Blob,
    kb: number,
  ): Promise<boolean> => {
    try {
      const updated = await replaceAdminPoster(event, blob);
      setEvents((prev) =>
        prev.map((row) => (row.id === updated.id ? updated : row)),
      );
      playSuccess();
      toast.success(`Uploaded poster for "${event.title}" (${kb} KB WebP)`);
      return true;
    } catch (err: unknown) {
      playError();
      toast.error(err instanceof Error ? err.message : 'Poster upload failed.');
      return false;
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
      playSuccess();
      toast.success(`Pinned to ${venue.name}`);
    } catch (err: unknown) {
      playError();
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
      playError();
      toast.error('Paste a Google Maps URL with @lat,lng or "lat, lng".');
      return;
    }
    if (lat < 6.95 || lat > 7.4 || lng < 125.25 || lng > 125.85) {
      playError();
      toast.error('Coordinates are outside Davao bounds.');
      return;
    }

    try {
      const updated = await updateAdminEvent(event.id, { lat, lng });
      setEvents((prev) =>
        prev.map((row) => (row.id === updated.id ? updated : row)),
      );
      playSuccess();
      toast.success(`Pinned (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
    } catch (err: unknown) {
      playError();
      toast.error(err instanceof Error ? err.message : 'Pin update failed.');
    }
  };

  const q = searchQuery.trim().toLowerCase();
  const activeEvents = events.filter((e) => e.status !== 'rejected');
  const livePublishedCount = events.filter(
    (e) =>
      e.status === 'published' &&
      (e.is_recurring || Date.parse(e.end_at) >= nowMs),
  ).length;
  const missingPosterCount = activeEvents.filter((e) => !e.poster_url).length;
  const missingPinCount = activeEvents.filter(
    (e) => e.lat === null || e.lng === null,
  ).length;

  const counts: Record<EventStatus, number> = {
    pending: events.filter((e) => e.status === 'pending').length,
    published: events.filter((e) => e.status === 'published').length,
    rejected: events.filter((e) => e.status === 'rejected').length,
  };

  const filtered = events
    .filter((e) => {
      if (queueView === 'missing-poster') {
        if (e.status === 'rejected' || Boolean(e.poster_url)) return false;
      } else if (queueView === 'missing-pin') {
        if (e.status === 'rejected' || (e.lat !== null && e.lng !== null)) {
          return false;
        }
      } else if (e.status !== queueView) {
        return false;
      }

      if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
      if (!q) return true;
      return `${e.title} ${e.venue_name} ${EVENT_AREA_LABELS[e.area]}`
        .toLowerCase()
        .includes(q);
    })
    .sort((a, b) =>
      queueView === 'published'
        ? comparePublishedByProximity(a, b, nowMs)
        : 0,
    );

  return (
    <div className="flex min-h-dvh flex-col bg-subtle">
      <header className="sticky top-0 z-20 border-b-2 border-border-chunky bg-canvas px-4 pb-3 pt-[max(0.75rem,var(--safe-top))] lg:px-6">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Link
              to="/"
              aria-label="Back to events"
              className="inline-flex size-10 items-center justify-center rounded-xl border-2 border-border-chunky bg-canvas text-ink shadow-[0_3px_0_var(--color-border-chunky)] transition-[transform,box-shadow] duration-120 ease-[var(--ease-tactile)] active:translate-y-[2px] active:shadow-[0_1px_0_var(--color-border-chunky)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gulf"
            >
              <ArrowLeft size={18} weight="bold" aria-hidden="true" />
            </Link>
            <BrandMascot size="sm" />
            <div className="flex flex-col">
              <h1 className="font-allo-round text-lg font-black leading-tight text-ink">
                Admin Queue
              </h1>
              <span className="hidden text-[11px] font-semibold text-ink-secondary sm:inline">
                Davao event curation &amp; poster manager
              </span>
            </div>
          </div>

          {authedEmail ? (
            <div className="flex items-center gap-2">
              <span className="hidden rounded-full border-2 border-border-chunky bg-subtle px-3 py-1 font-allo-crisp text-xs font-bold text-ink-secondary lg:inline-block">
                {authedEmail}
              </span>
              <Link
                to="/submit"
                className={buttonVariants({ variant: 'primary', size: 'sm' })}
              >
                <Plus size={16} weight="bold" aria-hidden="true" />
                <span className="hidden sm:inline">Add Event</span>
              </Link>
              <Button variant="header" size="sm" onClick={handleSignOut}>
                <SignOut size={16} weight="bold" aria-hidden="true" />
                <span className="hidden sm:inline">Sign out</span>
              </Button>
            </div>
          ) : null}
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-4 py-5 pb-12 lg:px-6 lg:py-6">
        {!supabase ? (
          <TactileCard padding="lg" className="mx-auto mt-8 w-full max-w-sm">
            <p className="text-xs font-bold text-danger-deep">
              Supabase env vars are missing. Set{' '}
              <code className="font-allo-crisp">VITE_SUPABASE_URL</code> and{' '}
              <code className="font-allo-crisp">
                VITE_SUPABASE_PUBLISHABLE_KEY
              </code>
              .
            </p>
          </TactileCard>
        ) : !authedEmail ? (
          <TactileCard padding="lg" className="mx-auto mt-8 w-full max-w-sm">
            <div className="flex flex-col gap-3.5">
              <h2 className="font-allo-round text-xl font-black text-ink">
                Admin Sign In
              </h2>
              <p className="text-xs text-ink-secondary">
                Sign in with an allowlisted Google account to manage LaagDVO
                events and posters.
              </p>
              <Button
                type="button"
                variant="primary"
                fullWidth
                disabled={authLoading}
                onClick={handleGoogleLogin}
              >
                <GoogleLogo size={18} weight="bold" aria-hidden="true" />
                <span>
                  {authLoading ? 'Redirecting to Google…' : 'Sign in with Google'}
                </span>
              </Button>
            </div>
          </TactileCard>
        ) : !isAdmin ? (
          <TactileCard padding="lg" className="mx-auto mt-8 w-full max-w-sm">
            <div className="flex flex-col gap-3">
              <h2 className="font-allo-round text-xl font-black text-ink">
                Access Denied
              </h2>
              <p className="text-xs text-ink-secondary">
                <span className="font-bold text-ink">{authedEmail}</span> is
                not on the LaagDVO moderator allowlist.
              </p>
              <Button variant="secondary" fullWidth onClick={handleSignOut}>
                <SignOut size={16} weight="bold" aria-hidden="true" />
                <span>Sign out</span>
              </Button>
            </div>
          </TactileCard>
        ) : (
          <>
            {/* Ops Health Strip (clickable quick-filter KPI cards) */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <OpsMetricCard
                label="Pending Review"
                value={counts.pending}
                icon={<Clock size={18} weight="duotone" aria-hidden="true" />}
                active={queueView === 'pending'}
                tone={counts.pending > 0 ? 'gold' : 'neutral'}
                onClick={() => {
                  playTap();
                  setQueueView('pending');
                }}
              />
              <OpsMetricCard
                label="Live on Map"
                value={livePublishedCount}
                icon={<Check size={18} weight="bold" aria-hidden="true" />}
                active={queueView === 'published'}
                tone="brand"
                onClick={() => {
                  playTap();
                  setQueueView('published');
                }}
              />
              <OpsMetricCard
                label="Needs Poster"
                value={missingPosterCount}
                icon={<ImageIcon size={18} weight="duotone" aria-hidden="true" />}
                active={queueView === 'missing-poster'}
                tone={missingPosterCount > 0 ? 'gold' : 'neutral'}
                onClick={() => {
                  playTap();
                  setQueueView('missing-poster');
                }}
              />
              <OpsMetricCard
                label="Needs Map Pin"
                value={missingPinCount}
                icon={<MapPin size={18} weight="duotone" aria-hidden="true" />}
                active={queueView === 'missing-pin'}
                tone={missingPinCount > 0 ? 'danger' : 'neutral'}
                onClick={() => {
                  playTap();
                  setQueueView('missing-pin');
                }}
              />
            </div>

            {/* Status Tabs + Category Select + Search Bar */}
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                {(['pending', 'published', 'rejected'] as const).map((tab) => {
                  const active = queueView === tab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        playTap();
                        setQueueView(tab);
                      }}
                      className={
                        active
                          ? 'min-h-10 shrink-0 cursor-pointer rounded-full border-2 border-brand-deep bg-brand px-4 font-allo-round text-sm font-extrabold capitalize text-ink-deep tabular-nums shadow-[0_3px_0_var(--color-brand-deep)] transition-[transform,box-shadow] duration-120 ease-[var(--ease-tactile)] active:translate-y-[2px] active:shadow-[0_1px_0_var(--color-brand-deep)]'
                          : 'min-h-10 shrink-0 cursor-pointer rounded-full border-2 border-border-chunky bg-canvas px-4 font-allo-round text-sm font-extrabold capitalize text-ink tabular-nums shadow-[0_3px_0_var(--color-border-chunky)] transition-[transform,box-shadow] duration-120 ease-[var(--ease-tactile)] active:translate-y-[2px] active:shadow-[0_1px_0_var(--color-border-chunky)]'
                      }
                    >
                      {tab} ({counts[tab]})
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="w-full sm:w-44">
                  <Select
                    value={categoryFilter}
                    onValueChange={(value) => {
                      playTap();
                      setCategoryFilter(value as EventCategory | 'all');
                    }}
                  >
                    <SelectTrigger
                      aria-label="Filter queue by category"
                      className="min-h-10 rounded-full text-xs"
                    >
                      <SelectValue placeholder="All Categories" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectItem value="all">All Categories</SelectItem>
                        {ALL_CATEGORIES.map((cat) => (
                          <SelectItem key={cat} value={cat}>
                            {EVENT_CATEGORY_LABELS[cat]}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>

                <div className="relative flex w-full items-center sm:w-64">
                  <MagnifyingGlass
                    size={16}
                    weight="bold"
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3.5 text-ink-muted"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter by title or venue…"
                    aria-label="Filter admin queue"
                    className="w-full min-h-10 rounded-full border-2 border-border-chunky bg-canvas pl-9 pr-4 text-xs font-semibold text-ink shadow-[0_3px_0_var(--color-border-chunky)] placeholder:text-ink-muted focus:border-gulf focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {loading ? (
              <TactileCard padding="lg">Loading queue…</TactileCard>
            ) : filtered.length === 0 ? (
              <TactileCard padding="lg" className="text-center text-sm text-ink-secondary">
                {q || categoryFilter !== 'all'
                  ? 'No events match your current filters.'
                  : queueView === 'missing-poster'
                    ? 'Every active event already has a poster.'
                    : queueView === 'missing-pin'
                      ? 'Every active event already has a map pin.'
                      : `No ${queueView} events right now.`}
              </TactileCard>
            ) : (
              <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
                {filtered.map((event) => (
                  <AdminEventRow
                    key={event.id}
                    event={event}
                    nowMs={nowMs}
                    onApprove={() => handleModerate(event, 'published')}
                    onReject={() => handleModerate(event, 'rejected')}
                    onAssignVenue={(venueId) =>
                      handleAssignVenue(event, venueId)
                    }
                    onPasteCoords={(raw) => handlePasteCoords(event, raw)}
                    onOpenMapPicker={() => setPinningEvent(event)}
                    onUploadPoster={(blob, kb) =>
                      handleUploadPoster(event, blob, kb)
                    }
                    onSaveDetails={(patch) => handleSaveDetails(event, patch)}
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

interface DraftPoster {
  blob: Blob;
  dataUrl: string;
  kb: number;
}

function OpsMetricCard({
  label,
  value,
  icon,
  active,
  tone,
  onClick,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
  active: boolean;
  tone: 'brand' | 'gold' | 'danger' | 'neutral';
  onClick: () => void;
}) {
  const iconTone =
    tone === 'brand'
      ? 'bg-brand-pale text-brand-deep border-brand-deep'
      : tone === 'gold'
        ? 'bg-gold-pale text-ink-deep border-gold-deep'
        : tone === 'danger'
          ? 'bg-danger-pale text-danger-deep border-danger'
          : 'bg-subtle text-ink-secondary border-border-chunky';

  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={
        active
          ? 'flex cursor-pointer items-center justify-between gap-3 rounded-2xl border-2 border-brand-deep bg-canvas p-3.5 text-left shadow-[0_4px_0_var(--color-brand-deep)] transition-[transform,box-shadow] duration-120 ease-[var(--ease-tactile)] active:translate-y-[2px] active:shadow-[0_2px_0_var(--color-brand-deep)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gulf'
          : 'flex cursor-pointer items-center justify-between gap-3 rounded-2xl border-2 border-border-chunky bg-canvas p-3.5 text-left shadow-[0_4px_0_var(--color-border-chunky)] transition-[transform,box-shadow,border-color] duration-120 ease-[var(--ease-tactile)] [@media(hover:hover)_and_(pointer:fine)]:hover:border-border-hover active:translate-y-[2px] active:shadow-[0_2px_0_var(--color-border-chunky)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gulf'
      }
    >
      <div className="flex min-w-0 flex-col">
        <span className="font-allo-round text-xs font-extrabold text-ink-secondary truncate">
          {label}
        </span>
        <span className="font-allo-round text-2xl font-black leading-tight text-ink tabular-nums">
          {value}
        </span>
      </div>
      <span
        className={`inline-flex size-10 shrink-0 items-center justify-center rounded-xl border-2 ${iconTone}`}
      >
        {icon}
      </span>
    </button>
  );
}

function AdminEventRow({
  event,
  nowMs,
  onApprove,
  onReject,
  onAssignVenue,
  onPasteCoords,
  onOpenMapPicker,
  onUploadPoster,
  onSaveDetails,
}: {
  event: EventRecord;
  nowMs: number;
  onApprove: () => void;
  onReject: () => void;
  onAssignVenue: (venueId: string) => void;
  onPasteCoords: (raw: string) => void;
  onOpenMapPicker: () => void;
  onUploadPoster: (blob: Blob, kb: number) => Promise<boolean>;
  onSaveDetails: (patch: {
    title: string;
    entry_fee: string;
    venue_name: string;
    area: EventArea;
    source_url: string;
    description: string | null;
  }) => Promise<boolean>;
}) {
  const [coordInput, setCoordInput] = useState('');
  const [venueSelectKey, setVenueSelectKey] = useState(0);
  const [editingDetails, setEditingDetails] = useState(false);
  const [draftTitle, setDraftTitle] = useState(event.title);
  const [draftFee, setDraftFee] = useState(event.entry_fee);
  const [draftVenue, setDraftVenue] = useState(event.venue_name);
  const [draftArea, setDraftArea] = useState<EventArea>(event.area);
  const [draftSourceUrl, setDraftSourceUrl] = useState(event.source_url);
  const [draftDesc, setDraftDesc] = useState(event.description ?? '');
  const [savingDetails, setSavingDetails] = useState(false);

  const [draftPoster, setDraftPoster] = useState<DraftPoster | null>(null);
  const [uploadingPoster, setUploadingPoster] = useState(false);
  const posterInputRef = useRef<HTMLInputElement | null>(null);
  const missingPin = event.lat === null || event.lng === null;
  const isExpired =
    !event.is_recurring && Date.parse(event.end_at) < nowMs;

  const openDetailsEditor = () => {
    setDraftTitle(event.title);
    setDraftFee(event.entry_fee);
    setDraftVenue(event.venue_name);
    setDraftArea(event.area);
    setDraftSourceUrl(event.source_url);
    setDraftDesc(event.description ?? '');
    setEditingDetails(true);
  };

  const handleSaveDraft = async () => {
    const cleanTitle = draftTitle.trim();
    const cleanVenue = draftVenue.trim();
    const urlCheck = HttpsUrlSchema.safeParse(draftSourceUrl);

    if (cleanTitle.length < 3) {
      playError();
      toast.error('Title must be at least 3 characters.');
      return;
    }
    if (cleanVenue.length < 2) {
      playError();
      toast.error('Venue must be at least 2 characters.');
      return;
    }
    if (!urlCheck.success) {
      playError();
      toast.error('Source link must be a valid https:// URL.');
      return;
    }

    setSavingDetails(true);
    const ok = await onSaveDetails({
      title: cleanTitle,
      entry_fee: draftFee.trim() || 'Free',
      venue_name: cleanVenue,
      area: draftArea,
      source_url: urlCheck.data,
      description: draftDesc.trim() || null,
    });
    setSavingDetails(false);
    if (ok) setEditingDetails(false);
  };

  const handlePosterPicked = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      playError();
      toast.error('Please pick a JPG, PNG, or WebP poster image.');
      return;
    }
    try {
      const compressed = await compressPosterToWebP(file);
      playTap();
      setDraftPoster(compressed);
    } catch (err: unknown) {
      playError();
      toast.error(
        err instanceof Error ? err.message : 'Could not read poster image.',
      );
    }
  };

  const handleConfirmPoster = async () => {
    if (!draftPoster) return;
    setUploadingPoster(true);
    const ok = await onUploadPoster(draftPoster.blob, draftPoster.kb);
    setUploadingPoster(false);
    if (ok) setDraftPoster(null);
  };

  return (
    <TactileCard padding="md" className="flex flex-col gap-3.5">
      <div className="flex gap-3.5">
        <div className="size-24 shrink-0 overflow-hidden rounded-2xl border-2 border-border-chunky bg-subtle sm:size-28">
          <EventPoster
            posterUrl={draftPoster ? draftPoster.dataUrl : event.poster_url}
            title={event.title}
            category={event.category}
            iconSize={34}
          />
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <CategoryChip category={event.category} />
            {event.is_recurring ? (
              <StickerBadge variant="gold">Recurring</StickerBadge>
            ) : null}
            {isExpired ? (
              <StickerBadge variant="danger">Expired</StickerBadge>
            ) : null}
            {!event.poster_url ? (
              <StickerBadge variant="gold">No Poster</StickerBadge>
            ) : null}
            {!event.is_davao ? (
              <StickerBadge variant="danger">Outside Davao</StickerBadge>
            ) : null}
            {missingPin ? (
              <StickerBadge variant="danger">Missing Pin</StickerBadge>
            ) : (
              <StickerBadge variant="brand">
                {event.lat?.toFixed(4)}, {event.lng?.toFixed(4)}
              </StickerBadge>
            )}
            {!isSocialLink(event.source_url) ? (
              <StickerBadge variant="neutral">External Link</StickerBadge>
            ) : null}
          </div>

          <h2 className="font-allo-round text-base font-extrabold leading-snug text-ink sm:text-lg">
            {event.title}
          </h2>
          <p className="font-allo-friendly text-xs font-semibold text-ink-secondary tabular-nums">
            {formatEventSchedule(event)} · {event.entry_fee}
          </p>
          <p className="font-allo-friendly text-xs text-ink-muted truncate">
            {event.venue_name} · {EVENT_AREA_LABELS[event.area]}
          </p>
          {event.description ? (
            <p className="font-allo-friendly text-xs leading-relaxed text-ink-secondary line-clamp-2">
              {event.description}
            </p>
          ) : null}
          <div className="mt-0.5 flex flex-wrap items-center gap-3">
            <a
              href={event.source_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-allo-crisp text-xs font-bold text-gulf-deep underline"
            >
              <span>Source Link</span>
              <ArrowSquareOut size={13} weight="bold" aria-hidden="true" />
            </a>
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                `${event.venue_name} Davao City`,
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-allo-crisp text-xs font-bold text-ink-secondary underline"
            >
              <span>Google Maps</span>
              <ArrowSquareOut size={13} weight="bold" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>

      {/* Staged Poster Preview (confirm before uploading to Storage) */}
      {draftPoster ? (
        <div className="flex flex-col gap-3 rounded-2xl border-2 border-brand-deep bg-brand-pale/60 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-allo-round text-xs font-extrabold text-ink-deep">
              New Poster Preview ({draftPoster.kb} KB WebP — not uploaded yet)
            </span>
          </div>
          <div className="flex max-h-64 items-center justify-center overflow-hidden rounded-xl border-2 border-border-chunky bg-canvas p-2">
            <img
              src={draftPoster.dataUrl}
              alt={`Preview poster for ${event.title}`}
              className="max-h-56 w-auto object-contain"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              disabled={uploadingPoster}
              onClick={() => void handleConfirmPoster()}
            >
              <CloudArrowUp size={16} weight="bold" aria-hidden="true" />
              {uploadingPoster ? 'Uploading…' : 'Upload Poster'}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={uploadingPoster}
              onClick={() => posterInputRef.current?.click()}
            >
              Choose Different
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={uploadingPoster}
              onClick={() => setDraftPoster(null)}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : null}

      {/* Inline Details Editor (title, entrance fee, venue, area, source link, description) */}
      {editingDetails ? (
        <div className="flex flex-col gap-2.5 rounded-2xl border-2 border-border-chunky bg-subtle p-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_140px]">
            <label className="flex flex-col gap-1">
              <span className="font-allo-round text-[11px] font-extrabold text-ink-secondary">
                Title
              </span>
              <Input
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                placeholder="Event title"
                className="min-h-10 py-1.5 text-xs"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-allo-round text-[11px] font-extrabold text-ink-secondary">
                Entrance Fee
              </span>
              <Input
                value={draftFee}
                onChange={(e) => setDraftFee(e.target.value)}
                placeholder="Free or ₱150"
                className="min-h-10 py-1.5 text-xs"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="font-allo-round text-[11px] font-extrabold text-ink-secondary">
                Venue
              </span>
              <Input
                value={draftVenue}
                onChange={(e) => setDraftVenue(e.target.value)}
                placeholder="Venue name"
                className="min-h-10 py-1.5 text-xs"
              />
            </label>
            <div className="flex flex-col gap-1">
              <span className="font-allo-round text-[11px] font-extrabold text-ink-secondary">
                Davao Area
              </span>
              <Select
                value={draftArea}
                onValueChange={(v) => setDraftArea(v as EventArea)}
              >
                <SelectTrigger aria-label="Edit Davao area" className="min-h-10 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {ALL_AREAS.map((slug) => (
                      <SelectItem key={slug} value={slug}>
                        {EVENT_AREA_LABELS[slug]}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
          </div>

          <label className="flex flex-col gap-1">
            <span className="font-allo-round text-[11px] font-extrabold text-ink-secondary">
              Source Link (FB / IG / Website)
            </span>
            <Input
              type="url"
              value={draftSourceUrl}
              onChange={(e) => setDraftSourceUrl(e.target.value)}
              placeholder="https://www.facebook.com/..."
              className="min-h-10 py-1.5 text-xs"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-allo-round text-[11px] font-extrabold text-ink-secondary">
              Description &amp; Showtimes
            </span>
            <Textarea
              value={draftDesc}
              onChange={(e) => setDraftDesc(e.target.value)}
              maxLength={400}
              rows={3}
              placeholder="Short, plain Davao-friendly description & showtimes"
              className="text-xs"
            />
          </label>

          <div className="flex items-center gap-2 pt-0.5">
            <Button
              variant="primary"
              size="sm"
              disabled={savingDetails}
              onClick={() => void handleSaveDraft()}
            >
              {savingDetails ? 'Saving…' : 'Save Details'}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={savingDetails}
              onClick={() => setEditingDetails(false)}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : null}

      {/* Quick Pin Helper (shadcn Select + Maps URL / coords paste) */}
      <div className="grid grid-cols-1 gap-2 rounded-2xl border-2 border-border-chunky bg-subtle p-2.5 sm:grid-cols-2">
        <Select
          key={venueSelectKey}
          onValueChange={(value) => {
            onAssignVenue(value);
            setVenueSelectKey((k) => k + 1);
          }}
        >
          <SelectTrigger
            aria-label={`Assign known Davao venue for ${event.title}`}
            className="min-h-10 text-xs"
          >
            <SelectValue placeholder="Quick-pin Davao venue…" />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {DAVAO_VENUES.map((v) => (
                <SelectItem key={v.id} value={v.id}>
                  {v.name}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>

        <div className="flex gap-1.5">
          <Input
            value={coordInput}
            onChange={(e) => setCoordInput(e.target.value)}
            placeholder="Maps URL or lat, lng"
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
            Approve
          </Button>
        ) : null}

        <Button
          variant="secondary"
          size="sm"
          onClick={() =>
            editingDetails ? setEditingDetails(false) : openDetailsEditor()
          }
        >
          <PencilSimple size={16} weight="bold" aria-hidden="true" />
          {editingDetails ? 'Close Edit' : 'Edit Details'}
        </Button>

        <Button variant="secondary" size="sm" onClick={onOpenMapPicker}>
          <MapTrifold size={16} weight="bold" aria-hidden="true" />
          Pick Pin
        </Button>

        <input
          ref={posterInputRef}
          type="file"
          accept="image/webp,image/jpeg,image/png"
          onChange={(e) => void handlePosterPicked(e)}
          className="sr-only"
          aria-label={`Change poster for ${event.title}`}
        />
        <Button
          variant="secondary"
          size="sm"
          onClick={() => posterInputRef.current?.click()}
        >
          <ImageIcon size={16} weight="duotone" aria-hidden="true" />
          Poster
        </Button>

        {event.status !== 'rejected' ? (
          <Button
            variant="danger"
            size="sm"
            onClick={onReject}
            className="ml-auto"
          >
            <X size={16} weight="bold" aria-hidden="true" />
            Reject
          </Button>
        ) : null}
      </div>
    </TactileCard>
  );
}
