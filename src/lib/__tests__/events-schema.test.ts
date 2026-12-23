import { describe, expect, it } from 'vitest';
import { SEED_PUBLISHED_EVENTS } from '@/data/seed-events';
import {
  DAVAO_BOUNDS,
  DAVAO_VENUES,
  EventRecordSchema,
  ExtractedEventSchema,
  HttpsUrlSchema,
  matchDavaoVenue,
  parseDavaoGoogleMapsCoords,
} from '@/lib/events-schema';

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

  it('validates all local SEED_PUBLISHED_EVENTS conform to EventRecordSchema', () => {
    expect(SEED_PUBLISHED_EVENTS.length).toBeGreaterThan(0);
    for (const ev of SEED_PUBLISHED_EVENTS) {
      const parsed = EventRecordSchema.safeParse({
        ...ev,
        // Relative demo asset paths are valid in Vite public/ but not full http(s) URLs
        poster_url:
          ev.poster_url?.startsWith('/')
            ? `https://example.com${ev.poster_url}`
            : ev.poster_url,
      });
      expect(parsed.success, `seed event "${ev.slug}" failed schema`).toBe(true);
    }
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
});
