import { describe, expect, it } from 'vitest';
import { extractPosterStoragePath } from '@/lib/events-api';
import {
  DAVAO_BOUNDS,
  DAVAO_VENUES,
  EventRecordSchema,
  ExtractedEventSchema,
  HttpsUrlSchema,
  buildGoogleMapsDirectionsHref,
  matchDavaoVenue,
  parseDavaoGoogleMapsCoords,
} from '@/lib/events-schema';
import { buildEventJsonLd } from '@/lib/seo';

describe('events-schema & Davao geo parsing', () => {
  it('validates all curated Davao venues stay within DAVAO_BOUNDS', () => {
    expect(DAVAO_VENUES.length).toBeGreaterThanOrEqual(20);
    for (const venue of DAVAO_VENUES) {
      expect(venue.lat).toBeGreaterThanOrEqual(DAVAO_BOUNDS.minLat);
      expect(venue.lat).toBeLessThanOrEqual(DAVAO_BOUNDS.maxLat);
      expect(venue.lng).toBeGreaterThanOrEqual(DAVAO_BOUNDS.minLng);
      expect(venue.lng).toBeLessThanOrEqual(DAVAO_BOUNDS.maxLng);
    }
  });

  it('validates a live Supabase EventRecord shape and extracts Storage poster paths', () => {
    const parsed = EventRecordSchema.safeParse({
      id: 1,
      slug: 'roxas-night-market-staple',
      title: 'Roxas Night Market',
      description: 'Nightly street food strip along Roxas Avenue.',
      category: 'food',
      area: 'downtown-poblacion',
      venue_name: 'Roxas Night Market',
      lat: 7.0718,
      lng: 125.6123,
      start_at: '2026-12-01T09:00:00+00:00',
      end_at: '2026-12-01T16:00:00+00:00',
      is_recurring: true,
      recurrence_days: [0, 1, 2, 3, 4, 5, 6],
      entry_fee: 'Free',
      poster_url:
        'https://cedejxsiupldsnjtuzyq.supabase.co/storage/v1/object/public/posters/roxas-night-market-staple.webp?v=1766530000',
      source_url: 'https://www.facebook.com/davaocitygov',
      is_davao: true,
      status: 'published',
      created_at: '2026-12-24T00:00:00.123456+00:00',
      updated_at: '2026-12-24T00:00:00.123456+00:00',
    });
    expect(parsed.success).toBe(true);
    expect(
      extractPosterStoragePath(
        'https://cedejxsiupldsnjtuzyq.supabase.co/storage/v1/object/public/posters/roxas-night-market-staple.webp?v=1766530000',
      ),
    ).toBe('roxas-night-market-staple.webp');
  });

  it('matches known Davao venues by exact name or alias and ignores noise', () => {
    expect(matchDavaoVenue('Roxas Night Market')?.area).toBe(
      'downtown-poblacion',
    );
    expect(matchDavaoVenue('azuela cove')?.area).toBe('bajada-lanang');
    expect(matchDavaoVenue('SM Lanang Premier!')?.area).toBe('bajada-lanang');
    expect(matchDavaoVenue('x')).toBeNull();
    expect(matchDavaoVenue('Random Unknown Warehouse 999')).toBeNull();
  });

  it('parses Google Maps coordinates with !3d/!4d priority and Davao bounds check', () => {
    // Exact place !3d/!4d should win over camera @lat,lng
    const placeUrl =
      'https://www.google.com/maps/place/Rizal+Park/@7.0700,125.6100,16z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d7.0644!4d125.6088';
    expect(parseDavaoGoogleMapsCoords(placeUrl)).toEqual({
      lat: 7.0644,
      lng: 125.6088,
    });

    // Camera @lat,lng fallback
    const cameraUrl =
      'https://www.google.com/maps/@7.0718,125.6123,17z';
    expect(parseDavaoGoogleMapsCoords(cameraUrl)).toEqual({
      lat: 7.0718,
      lng: 125.6123,
    });

    // Reject coordinates outside Davao (Manila)
    const manilaUrl =
      'https://www.google.com/maps/@14.5995,120.9842,15z';
    expect(parseDavaoGoogleMapsCoords(manilaUrl)).toBeNull();

    // Short links intentionally return null (avoid SSRF redirect resolution)
    expect(
      parseDavaoGoogleMapsCoords('https://maps.app.goo.gl/abc123'),
    ).toBeNull();
  });

  it('builds Google Maps directions URLs from coordinates or venue fallback', () => {
    expect(
      buildGoogleMapsDirectionsHref({
        lat: 7.0718,
        lng: 125.6123,
        venue_name: 'Roxas Night Market',
        area: 'downtown-poblacion',
      }),
    ).toBe('https://www.google.com/maps/dir/?api=1&destination=7.0718,125.6123');

    expect(
      buildGoogleMapsDirectionsHref({
        lat: null,
        lng: null,
        venue_name: 'Rizal Park',
        area: 'downtown-poblacion',
      }),
    ).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=Rizal%20Park%2C%20Downtown%20%2F%20Poblacion%2C%20Davao%20City',
    );
  });

  it('enforces https URLs and chronological event bounds in schemas', () => {
    expect(HttpsUrlSchema.safeParse('https://facebook.com/events/1').success).toBe(
      true,
    );
    expect(HttpsUrlSchema.safeParse('http://facebook.com/events/1').success).toBe(
      false,
    );
    expect(HttpsUrlSchema.safeParse('javascript:alert(1)').success).toBe(false);

    const invalidRange = ExtractedEventSchema.safeParse({
      title: 'Test Event',
      category: 'food',
      area: 'downtown-poblacion',
      venue_name: 'Roxas',
      start_at: '2026-12-25T20:00:00+08:00',
      end_at: '2026-12-25T18:00:00+08:00',
      entry_fee: 'Free',
      is_valid_event_poster: true,
      is_davao: true,
      confidence: 'high',
    });
    expect(invalidRange.success).toBe(false);
  });

  it('builds Schema.org Event JSON-LD with GeoCoordinates and free offer', () => {
    const ld = buildEventJsonLd(
      {
        id: 1,
        slug: 'roxas-night-market-staple',
        title: 'Roxas Night Market',
        description: 'Nightly street food strip along Roxas Avenue.',
        category: 'food',
        area: 'downtown-poblacion',
        venue_name: 'Roxas Night Market',
        lat: 7.0718,
        lng: 125.6123,
        start_at: '2026-12-01T09:00:00+00:00',
        end_at: '2026-12-01T16:00:00+00:00',
        is_recurring: true,
        recurrence_days: [0, 1, 2, 3, 4, 5, 6],
        entry_fee: 'Free',
        poster_url: 'https://example.com/poster.webp',
        source_url: 'https://www.facebook.com/davaocitygov',
        is_davao: true,
        status: 'published',
        created_at: '2026-12-24T00:00:00+00:00',
        updated_at: '2026-12-24T00:00:00+00:00',
      },
      'https://laagdvo.com/events/roxas-night-market-staple',
    );
    expect(ld['@type']).toBe('Event');
    expect(ld.isAccessibleForFree).toBe(true);
    expect(ld.image).toEqual(['https://example.com/poster.webp']);
    expect((ld.location as { geo: { latitude: number } }).geo.latitude).toBe(
      7.0718,
    );
  });
});
