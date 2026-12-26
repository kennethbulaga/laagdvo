import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  detectBlockOrLoginWall,
  looksLikeEventPost,
  normalizePostUrl,
  parseEnvFile,
} from '../helpers.mjs';
import {
  isOutsideDavaoAndSamal,
  matchDavaoVenue,
} from '../../../supabase/functions/_shared/venues.ts';

describe('social-watcher helpers', () => {
  it('normalizes Facebook, Instagram, and TikTok post URLs and strips tracking params', () => {
    expect(
      normalizePostUrl(
        'https://m.facebook.com/smlanangpremier/posts/123456/?fbclid=abc&utm_source=ig',
        'facebook',
      ),
    ).toBe('https://www.facebook.com/smlanangpremier/posts/123456');

    expect(
      normalizePostUrl(
        'https://www.facebook.com/permalink.php?story_fbid=99&id=42&fbclid=xyz',
        'facebook',
      ),
    ).toBe('https://www.facebook.com/permalink.php?story_fbid=99&id=42');

    expect(
      normalizePostUrl(
        'https://www.instagram.com/p/C9abc123/?igsh=foo&utm_medium=copy_link',
        'instagram',
      ),
    ).toBe('https://www.instagram.com/p/C9abc123');

    expect(
      normalizePostUrl(
        'https://www.tiktok.com/@davaoguide/video/74000012345?is_from_webapp=1&sender_device=pc',
        'tiktok',
      ),
    ).toBe('https://www.tiktok.com/@davaoguide/video/74000012345');
  });

  it('detects login walls, checkpoints, and CAPTCHA gates without bypassing', () => {
    expect(
      detectBlockOrLoginWall('https://www.instagram.com/accounts/login/?next=/smlanang/'),
    ).toMatchObject({ blocked: true });

    expect(
      detectBlockOrLoginWall('https://www.facebook.com/checkpoint/?next'),
    ).toMatchObject({ blocked: true });

    expect(
      detectBlockOrLoginWall(
        'https://www.tiktok.com/tag/davaoevents',
        'Please verify you are human to continue',
      ),
    ).toMatchObject({ blocked: true });

    expect(
      detectBlockOrLoginWall(
        'https://www.facebook.com/smlanangpremier',
        'Join us this Saturday for the Davao Coffee Festival at the Atrium!',
      ),
    ).toEqual({ blocked: false, reason: null });
  });

  it('pre-filters event candidates while keeping short/captionless poster drops', () => {
    expect(
      looksLikeEventPost('Davao Night Market happening Jan 18 at Roxas Ave, 6 PM!', true),
    ).toBe(true);
    expect(looksLikeEventPost('Live acoustic gig this Friday, free entry', false)).toBe(
      true,
    );
    expect(looksLikeEventPost('', true)).toBe(true);
    expect(
      looksLikeEventPost(
        'Good morning Davao! Stop by our store today for fresh pastries and iced lattes made daily.',
        true,
      ),
    ).toBe(false);
    expect(looksLikeEventPost('', false)).toBe(false);
  });

  it('parses simple .env config files', () => {
    const parsed = parseEnvFile(`
      # comment
      LAAGDVO_SUPABASE_URL="https://example.supabase.co"
      LAAGDVO_CRON_SECRET='secret-123'
    `);
    expect(parsed).toEqual({
      LAAGDVO_SUPABASE_URL: 'https://example.supabase.co',
      LAAGDVO_CRON_SECRET: 'secret-123',
    });
  });

  it('matches expanded Davao venues/aliases and filters neighboring non-Davao/Samal towns', () => {
    expect(matchDavaoVenue('SM Store Lanang')?.id).toBe('sm-lanang-smx');
    expect(matchDavaoVenue('Sunny Point Hotel')?.id).toBe('sunny-point');
    expect(matchDavaoVenue('Huckleberry Southern Kitchen')?.id).toBe(
      'huckleberry-davao',
    );
    expect(matchDavaoVenue('Suazo Bar')?.id).toBe('suazo-bar');

    expect(isOutsideDavaoAndSamal('Santo Tomas')).toBe(true);
    expect(isOutsideDavaoAndSamal('Gymnasium', 'Tagum City')).toBe(true);
    expect(isOutsideDavaoAndSamal('Civic Center, Digos City')).toBe(true);
    expect(isOutsideDavaoAndSamal('Azuela Cove', 'Davao City')).toBe(false);
    expect(isOutsideDavaoAndSamal('Babak Wharf', 'Island Garden City of Samal')).toBe(
      false,
    );

    const sources = JSON.parse(
      fs.readFileSync(
        path.resolve(import.meta.dirname, '..', 'sources.json'),
        'utf8',
      ),
    );
    expect(sources.length).toBeGreaterThanOrEqual(15);
  });
});
