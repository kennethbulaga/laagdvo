import {
  SEED_PENDING_EVENTS,
  SEED_PUBLISHED_EVENTS,
} from '@/data/seed-events';
import {
  EventRecordSchema,
  type EventArea,
  type EventCategory,
  type EventRecord,
  type EventStatus,
} from '@/lib/events-schema';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

const DEMO_STORAGE_KEY = 'laagdvo_demo_events_v3';

function readDemoStore(): EventRecord[] {
  if (typeof window === 'undefined') {
    return [...SEED_PUBLISHED_EVENTS, ...SEED_PENDING_EVENTS];
  }
  try {
    const raw = window.sessionStorage.getItem(DEMO_STORAGE_KEY);
    if (!raw) return [...SEED_PUBLISHED_EVENTS, ...SEED_PENDING_EVENTS];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed as EventRecord[];
  } catch {
    // Fall back to seed snapshot if sessionStorage is unavailable or corrupt
  }
  return [...SEED_PUBLISHED_EVENTS, ...SEED_PENDING_EVENTS];
}

function writeDemoStore(events: EventRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(events));
  } catch {
    // Ignore quota errors in demo mode
  }
}

export async function fetchPublishedEvents(): Promise<EventRecord[]> {
  if (supabase) {
    const { data, error } = await supabase
      .from('events')
      .select('*')
      .eq('status', 'published')
      .order('is_recurring', { ascending: true })
      .order('start_at', { ascending: true });

    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => EventRecordSchema.parse(row));
  }

  return readDemoStore().filter((event) => event.status === 'published');
}

export async function fetchEventBySlug(slug: string): Promise<EventRecord | null> {
  if (supabase) {
    const { data, error } = await supabase
      .from('events')
      .select('*')
      .eq('slug', slug)
      .maybeSingle();

    if (error) throw new Error(error.message);
    return data ? EventRecordSchema.parse(data) : null;
  }

  return readDemoStore().find((event) => event.slug === slug) ?? null;
}

export async function fetchAdminEvents(): Promise<EventRecord[]> {
  if (supabase) {
    const { data, error } = await supabase
      .from('events')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => EventRecordSchema.parse(row));
  }

  return readDemoStore();
}

export interface AdminEventPatch {
  status?: EventStatus;
  lat?: number | null;
  lng?: number | null;
  area?: EventArea;
  venue_name?: string;
  poster_url?: string | null;
}

const POSTER_OBJECT_RE = /\/storage\/v1\/object\/public\/posters\/(.+)$/;

/** Extracts the Storage object path when a poster lives in our public posters bucket. */
export function extractPosterStoragePath(posterUrl: string | null): string | null {
  if (!posterUrl) return null;
  const match = POSTER_OBJECT_RE.exec(posterUrl);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

export async function updateAdminEvent(
  id: number,
  patch: AdminEventPatch,
): Promise<EventRecord> {
  if (supabase) {
    const { data, error } = await supabase
      .from('events')
      .update(patch)
      .eq('id', id)
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    return EventRecordSchema.parse(data);
  }

  const current = readDemoStore();
  const next = current.map((ev) =>
    ev.id === id
      ? { ...ev, ...patch, updated_at: new Date().toISOString() }
      : ev,
  );
  writeDemoStore(next);
  const updated = next.find((ev) => ev.id === id);
  if (!updated) throw new Error('Event not found');
  return updated;
}

/** Rejects an event and deletes its uploaded poster from Storage to protect free-tier quota. */
export async function rejectAdminEvent(
  event: Pick<EventRecord, 'id' | 'poster_url'>,
): Promise<EventRecord> {
  if (supabase) {
    const objectPath = extractPosterStoragePath(event.poster_url);
    if (objectPath) {
      await supabase.storage.from('posters').remove([objectPath]);
    }
  }
  return updateAdminEvent(event.id, { status: 'rejected', poster_url: null });
}

/** Replaces an event's poster via Supabase Storage upsert (live) or sessionStorage data URL (demo). */
export async function replaceAdminPoster(
  event: Pick<EventRecord, 'id' | 'slug'>,
  posterBlob: Blob,
  posterDataUrl: string,
): Promise<EventRecord> {
  if (supabase) {
    const objectPath = `${event.slug}.webp`;
    const { error: uploadErr } = await supabase.storage
      .from('posters')
      .upload(objectPath, posterBlob, {
        contentType: 'image/webp',
        upsert: true,
      });
    if (uploadErr) throw new Error(uploadErr.message);

    const { data } = supabase.storage.from('posters').getPublicUrl(objectPath);
    const cacheBustedUrl = `${data.publicUrl}?v=${Date.now()}`;
    return updateAdminEvent(event.id, { poster_url: cacheBustedUrl });
  }

  return updateAdminEvent(event.id, { poster_url: posterDataUrl });
}

export interface SubmitEventInput {
  title: string;
  description?: string;
  category: EventCategory;
  area: EventArea;
  venue_name: string;
  lat: number | null;
  lng: number | null;
  start_at: string;
  end_at: string;
  entry_fee: string;
  source_url: string;
  posterPreviewUrl?: string | null;
  turnstileToken?: string;
}

function slugify(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const suffix = Math.random().toString(36).slice(2, 8);
  return `${base || 'davao-event'}-${suffix}`;
}

export async function submitEventForReview(
  input: SubmitEventInput,
): Promise<{ mode: 'live' | 'demo'; slug: string }> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.functions.invoke('submit-event', {
      body: {
        title: input.title,
        description: input.description,
        category: input.category,
        area: input.area,
        venue_name: input.venue_name,
        lat: input.lat,
        lng: input.lng,
        start_at: input.start_at,
        end_at: input.end_at,
        entry_fee: input.entry_fee,
        source_url: input.source_url,
        posterDataUrl: input.posterPreviewUrl ?? null,
        turnstileToken: input.turnstileToken ?? '',
      },
    });
    if (error) throw new Error(error.message);
    const slug =
      typeof data?.slug === 'string' ? data.slug : slugify(input.title);
    return { mode: 'live', slug };
  }

  // Offline demo mode: enqueue into sessionStorage so /admin can immediately review it
  const current = readDemoStore();
  const nowIso = new Date().toISOString();
  const slug = slugify(input.title);
  const nextId = Math.max(200, ...current.map((e) => e.id)) + 1;
  const created: EventRecord = {
    id: nextId,
    slug,
    title: input.title,
    description: input.description || null,
    category: input.category,
    area: input.area,
    venue_name: input.venue_name,
    lat: input.lat,
    lng: input.lng,
    start_at: input.start_at,
    end_at: input.end_at,
    is_recurring: false,
    recurrence_days: null,
    entry_fee: input.entry_fee || 'Free',
    poster_url: input.posterPreviewUrl ?? null,
    source_url: input.source_url,
    is_metro_davao: true,
    status: 'pending',
    created_at: nowIso,
    updated_at: nowIso,
  };
  writeDemoStore([created, ...current]);
  return { mode: 'demo', slug };
}
