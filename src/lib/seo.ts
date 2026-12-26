import { useEffect } from 'react';
import { EVENT_AREA_LABELS, type EventRecord } from '@/lib/events-schema';
import { isFreeEntry } from '@/lib/manila-time';

export interface PageMetaOptions {
  title: string;
  description: string;
  robots?: string;
  image?: string;
  ogType?: 'website' | 'article';
  jsonLd?: Record<string, unknown> | null;
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  let tag = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attr, key);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
}

function upsertCanonical(href: string): void {
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

/** Builds Schema.org Event JSON-LD matching visible event details. */
export function buildEventJsonLd(
  event: EventRecord,
  canonicalUrl: string,
): Record<string, unknown> {
  const isSamal = event.area === 'samal';
  const location: Record<string, unknown> = {
    '@type': 'Place',
    name: event.venue_name,
    address: {
      '@type': 'PostalAddress',
      addressLocality: isSamal
        ? 'Island Garden City of Samal'
        : `${EVENT_AREA_LABELS[event.area]}, Davao City`,
      addressRegion: isSamal ? 'Davao del Norte' : 'Davao del Sur',
      addressCountry: 'PH',
    },
  };

  if (event.lat !== null && event.lng !== null) {
    location.geo = {
      '@type': 'GeoCoordinates',
      latitude: event.lat,
      longitude: event.lng,
    };
  }

  const ld: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: event.title,
    startDate: event.start_at,
    endDate: event.end_at,
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    eventStatus: 'https://schema.org/EventScheduled',
    url: canonicalUrl,
    location,
    isAccessibleForFree: isFreeEntry(event.entry_fee),
  };

  if (event.description) {
    ld.description = event.description;
  }
  if (event.poster_url) {
    ld.image = [event.poster_url];
  }
  if (isFreeEntry(event.entry_fee)) {
    ld.offers = {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'PHP',
      url: canonicalUrl,
    };
  }

  return ld;
}

/** Syncs document.title, canonical, OG/Twitter tags, and optional JSON-LD per SPA route. */
export function usePageMeta({
  title,
  description,
  robots = 'index, follow, max-image-preview:large',
  image,
  ogType = 'website',
  jsonLd = null,
}: PageMetaOptions): void {
  const jsonLdStr = jsonLd ? JSON.stringify(jsonLd) : null;

  useEffect(() => {
    const canonicalUrl = `${window.location.origin}${window.location.pathname}`;
    const resolvedImage = image
      ? image.startsWith('http')
        ? image
        : `${window.location.origin}${image}`
      : `${window.location.origin}/og-image.png`;

    document.title = title;
    upsertCanonical(canonicalUrl);
    upsertMeta('name', 'description', description);
    upsertMeta('name', 'robots', robots);
    upsertMeta('property', 'og:type', ogType);
    upsertMeta('property', 'og:url', canonicalUrl);
    upsertMeta('property', 'og:title', title);
    upsertMeta('property', 'og:description', description);
    upsertMeta('property', 'og:image', resolvedImage);
    upsertMeta('name', 'twitter:title', title);
    upsertMeta('name', 'twitter:description', description);
    upsertMeta('name', 'twitter:image', resolvedImage);

    const scriptId = 'laagdvo-route-jsonld';
    const existing = document.getElementById(scriptId);
    if (jsonLdStr) {
      const script = existing ?? document.createElement('script');
      script.id = scriptId;
      script.setAttribute('type', 'application/ld+json');
      script.textContent = jsonLdStr;
      if (!existing) document.head.appendChild(script);
    } else if (existing) {
      existing.remove();
    }

    return () => {
      document.getElementById(scriptId)?.remove();
    };
  }, [title, description, robots, image, ogType, jsonLdStr]);
}
