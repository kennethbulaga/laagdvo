import {
  EventRecordSchema,
  type EventArea,
  type EventCategory,
  type EventRecord,
  type EventStatus,
} from '@/lib/events-schema';
import { requireSupabase } from '@/lib/supabase';

export async function fetchPublishedEvents(): Promise<EventRecord[]> {
  const { data, error } = await requireSupabase()
    .from('events')
    .select('*')
    .eq('status', 'published')
    .order('is_recurring', { ascending: true })
    .order('start_at', { ascending: true });

  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => EventRecordSchema.parse(row));
}

export async function fetchEventBySlug(slug: string): Promise<EventRecord | null> {
  const { data, error } = await requireSupabase()
    .from('events')
    .select('*')
    .eq('slug', slug)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data ? EventRecordSchema.parse(data) : null;
}

export async function fetchAdminEvents(): Promise<EventRecord[]> {
  const { data, error } = await requireSupabase()
    .from('events')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => EventRecordSchema.parse(row));
}

export interface AdminEventPatch {
  status?: EventStatus;
  title?: string;
  description?: string | null;
  category?: EventCategory;
  entry_fee?: string;
  source_url?: string;
  lat?: number | null;
  lng?: number | null;
  area?: EventArea;
  venue_name?: string;
  poster_url?: string | null;
}

const POSTER_OBJECT_RE = /\/storage\/v1\/object\/public\/posters\/([^?#]+)/;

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
  const { data, error } = await requireSupabase()
    .from('events')
    .update(patch)
    .eq('id', id)
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return EventRecordSchema.parse(data);
}

/** Rejects an event and deletes its uploaded poster from Storage to protect free-tier quota. */
export async function rejectAdminEvent(
  event: Pick<EventRecord, 'id' | 'poster_url'>,
): Promise<EventRecord> {
  const objectPath = extractPosterStoragePath(event.poster_url);
  if (objectPath) {
    await requireSupabase().storage.from('posters').remove([objectPath]);
  }
  return updateAdminEvent(event.id, { status: 'rejected', poster_url: null });
}

/** Replaces an event's poster via Supabase Storage upsert. */
export async function replaceAdminPoster(
  event: Pick<EventRecord, 'id' | 'slug'>,
  posterBlob: Blob,
): Promise<EventRecord> {
  const client = requireSupabase();
  const objectPath = `${event.slug}.webp`;
  const { error: uploadErr } = await client.storage
    .from('posters')
    .upload(objectPath, posterBlob, {
      contentType: 'image/webp',
      upsert: true,
    });
  if (uploadErr) throw new Error(uploadErr.message);

  const { data } = client.storage.from('posters').getPublicUrl(objectPath);
  const cacheBustedUrl = `${data.publicUrl}?v=${Date.now()}`;
  return updateAdminEvent(event.id, { poster_url: cacheBustedUrl });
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

export async function submitEventForReview(
  input: SubmitEventInput,
): Promise<{ slug: string }> {
  const { data, error } = await requireSupabase().functions.invoke(
    'submit-event',
    {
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
    },
  );
  if (error) throw new Error(error.message);
  if (typeof data?.slug !== 'string') {
    throw new Error('Unexpected response from submit-event');
  }
  return { slug: data.slug };
}
