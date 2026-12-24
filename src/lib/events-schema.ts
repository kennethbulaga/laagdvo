import { z } from 'zod';
import rawVenues from '@/data/davao-venues.json';

export const DAVAO_BOUNDS = {
  minLat: 6.95,
  maxLat: 7.4,
  minLng: 125.25,
  maxLng: 125.85,
  center: [125.6128, 7.0731] as const,
} as const;

export const EventStatusSchema = z.enum(['pending', 'published', 'rejected']);
export type EventStatus = z.infer<typeof EventStatusSchema>;

export const EventCategorySchema = z.enum([
  'market',
  'food',
  'music',
  'sports',
  'festival',
  'community',
]);
export type EventCategory = z.infer<typeof EventCategorySchema>;

export const EventAreaSchema = z.enum([
  'downtown-poblacion',
  'coastal-road',
  'matina-talomo',
  'bajada-lanang',
  'buhangin-cabantian',
  'toril-mintal',
  'samal',
]);
export type EventArea = z.infer<typeof EventAreaSchema>;

export const EVENT_AREA_LABELS: Record<EventArea, string> = {
  'downtown-poblacion': 'Downtown / Poblacion',
  'coastal-road': 'Coastal Road',
  'matina-talomo': 'Matina / Talomo',
  'bajada-lanang': 'Bajada / Lanang',
  'buhangin-cabantian': 'Buhangin / Cabantian',
  'toril-mintal': 'Toril / Mintal',
  samal: 'Samal (IGaCoS)',
};

export const EVENT_CATEGORY_LABELS: Record<EventCategory, string> = {
  market: 'Market',
  food: 'Food',
  music: 'Music',
  sports: 'Sports',
  festival: 'Festival',
  community: 'Community',
};

export const RecurrenceDaySchema = z.number().int().min(0).max(6);

export const DavaoCoordLatSchema = z
  .number()
  .min(DAVAO_BOUNDS.minLat)
  .max(DAVAO_BOUNDS.maxLat);

export const DavaoCoordLngSchema = z
  .number()
  .min(DAVAO_BOUNDS.minLng)
  .max(DAVAO_BOUNDS.maxLng);

export const HttpsUrlSchema = z
  .string()
  .trim()
  .url()
  .refine((value) => value.startsWith('https://'), {
    message: 'URL must start with https://',
  });

export const ExtractedEventSchema = z
  .object({
    title: z.string().trim().min(3).max(120),
    description: z.string().trim().max(400).optional(),
    category: EventCategorySchema,
    area: EventAreaSchema,
    venue_name: z.string().trim().min(2).max(120),
    start_at: z.iso.datetime({ offset: true }),
    end_at: z.iso.datetime({ offset: true }),
    entry_fee: z.string().trim().min(1).max(60).default('Free'),
    is_valid_event_poster: z.boolean(),
    is_davao: z.boolean(),
    confidence: z.enum(['high', 'medium', 'low']),
  })
  .refine((data) => Date.parse(data.end_at) >= Date.parse(data.start_at), {
    message: 'End time must be on or after start time',
    path: ['end_at'],
  });
export type ExtractedEvent = z.infer<typeof ExtractedEventSchema>;

export const EventRecordSchema = z.object({
  id: z.number().int().positive(),
  slug: z.string().min(1),
  title: z.string().min(1),
  description: z.string().nullable(),
  category: EventCategorySchema,
  area: EventAreaSchema,
  venue_name: z.string().min(1),
  lat: DavaoCoordLatSchema.nullable(),
  lng: DavaoCoordLngSchema.nullable(),
  start_at: z.iso.datetime({ offset: true }),
  end_at: z.iso.datetime({ offset: true }),
  is_recurring: z.boolean(),
  recurrence_days: z.array(RecurrenceDaySchema).nullable(),
  entry_fee: z.string(),
  poster_url: z.string().url().nullable(),
  source_url: HttpsUrlSchema,
  is_davao: z.boolean(),
  status: EventStatusSchema,
  created_at: z.iso.datetime({ offset: true }),
  updated_at: z.iso.datetime({ offset: true }),
});
export type EventRecord = z.infer<typeof EventRecordSchema>;

export const DavaoVenueSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  area: EventAreaSchema,
  lat: DavaoCoordLatSchema,
  lng: DavaoCoordLngSchema,
  aliases: z.array(z.string().min(1)).min(1),
});
export type DavaoVenue = z.infer<typeof DavaoVenueSchema>;

export const DAVAO_VENUES: readonly DavaoVenue[] = z
  .array(DavaoVenueSchema)
  .parse(rawVenues);

function normalizeVenueText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Matches a free-text venue name from a poster or form against curated Davao venues.
 * Prefers exact alias/name match, then longest substring alias match to avoid false positives.
 */
export function matchDavaoVenue(venueName: string): DavaoVenue | null {
  const normalized = normalizeVenueText(venueName);
  if (normalized.length < 2) return null;

  let bestMatch: DavaoVenue | null = null;
  let bestScore = 0;

  for (const venue of DAVAO_VENUES) {
    const candidates = [venue.name, ...venue.aliases].map(normalizeVenueText);
    for (const candidate of candidates) {
      if (candidate === normalized) return venue;
      if (
        candidate.length >= 3 &&
        (normalized.includes(candidate) || candidate.includes(normalized))
      ) {
        const score = candidate.length;
        if (score > bestScore) {
          bestScore = score;
          bestMatch = venue;
        }
      }
    }
  }

  return bestMatch;
}

const GOOGLE_MAPS_PLACE_RE = /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/;
const GOOGLE_MAPS_AT_RE = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/;

/**
 * Parses exact place `!3d<lat>!4d<lng>` (or fallback camera `@lat,lng`) from a Google Maps URL
 * and validates it sits inside Davao bounds.
 * Short links (maps.app.goo.gl) intentionally return null in v1 to avoid server-side redirect SSRF.
 */
export function parseDavaoGoogleMapsCoords(
  url: string,
): { lat: number; lng: number } | null {
  const match = GOOGLE_MAPS_PLACE_RE.exec(url) ?? GOOGLE_MAPS_AT_RE.exec(url);
  if (!match) return null;

  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  if (
    lat < DAVAO_BOUNDS.minLat ||
    lat > DAVAO_BOUNDS.maxLat ||
    lng < DAVAO_BOUNDS.minLng ||
    lng > DAVAO_BOUNDS.maxLng
  ) {
    return null;
  }

  return { lat, lng };
}

/** Builds a 1-tap Google Maps turn-by-turn directions URL for a Davao event. */
export function buildGoogleMapsDirectionsHref(
  event: Pick<EventRecord, 'lat' | 'lng' | 'venue_name' | 'area'>,
): string {
  const destination =
    event.lat !== null && event.lng !== null
      ? `${event.lat},${event.lng}`
      : encodeURIComponent(
          `${event.venue_name}, ${EVENT_AREA_LABELS[event.area]}, Davao City`,
        );
  return `https://www.google.com/maps/dir/?api=1&destination=${destination}`;
}
