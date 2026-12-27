// Serves index.html with per-event OG/Twitter tags, Schema.org Event JSON-LD, and readable
// fallback HTML inside #root so social scrapers, Googlebot, and LLM crawlers (GPTBot,
// ClaudeBot, PerplexityBot) can read event details without running JavaScript.
const SUPABASE_URL = process.env.VITE_SUPABASE_URL?.trim() ?? '';
const SUPABASE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';
const SITE_ORIGIN = (process.env.SITE_ORIGIN?.trim() || 'https://laagdvo.me').replace(/\/$/, '');

interface EventMeta {
  slug: string;
  title: string;
  venue_name: string;
  area: string;
  category: string;
  description: string | null;
  poster_url: string | null;
  start_at: string;
  end_at: string;
  entry_fee: string;
  lat: number | null;
  lng: number | null;
}

const AREA_LABELS: Record<string, string> = {
  'downtown-poblacion': 'Downtown / Poblacion',
  'coastal-road': 'Coastal Road',
  'matina-talomo': 'Matina / Talomo',
  'bajada-lanang': 'Bajada / Lanang',
  'buhangin-cabantian': 'Buhangin / Cabantian',
  'toril-mintal': 'Toril / Mintal',
  samal: 'Samal (IGaCoS)',
};

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const isFreeFee = (fee: string): boolean => /^(free|free entry|free admission|₱0|0)$/i.test(fee.trim());

const formatManila = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-PH', {
    timeZone: 'Asia/Manila',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
};

const STRIP =
  /<meta\s+(?:property|name)="(?:og:(?:title|description|image|image:alt|url|type)|twitter:(?:title|description|image|image:alt)|description)"[^>]*?\/>|<link\s+rel="canonical"[^>]*?\/>|<title>[^<]*<\/title>/gs;

async function fetchEvent(slug: string): Promise<EventMeta | null> {
  if (!SUPABASE_URL || !SUPABASE_KEY || !/^[a-z0-9-]{1,120}$/i.test(slug)) return null;
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/events?slug=eq.${encodeURIComponent(slug)}&status=eq.published&select=slug,title,venue_name,area,category,description,poster_url,start_at,end_at,entry_fee,lat,lng&limit=1`,
    { headers: { apikey: SUPABASE_KEY } },
  );
  if (!res.ok) return null;
  const rows = (await res.json()) as EventMeta[];
  return rows[0] ?? null;
}

function buildJsonLd(ev: EventMeta, pageUrl: string, fallbackImage: string): string {
  const isSamal = ev.area === 'samal';
  const areaLabel = AREA_LABELS[ev.area] ?? 'Davao City';
  const location: Record<string, unknown> = {
    '@type': 'Place',
    name: ev.venue_name,
    address: {
      '@type': 'PostalAddress',
      addressLocality: isSamal ? 'Island Garden City of Samal' : `${areaLabel}, Davao City`,
      addressRegion: isSamal ? 'Davao del Norte' : 'Davao del Sur',
      addressCountry: 'PH',
    },
  };
  if (ev.lat !== null && ev.lng !== null) {
    location.geo = { '@type': 'GeoCoordinates', latitude: ev.lat, longitude: ev.lng };
  }

  const free = isFreeFee(ev.entry_fee);
  const ld: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: ev.title,
    startDate: ev.start_at,
    endDate: ev.end_at,
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    eventStatus: 'https://schema.org/EventScheduled',
    url: pageUrl,
    location,
    isAccessibleForFree: free,
    image: [ev.poster_url ?? fallbackImage],
  };
  if (ev.description) ld.description = ev.description;
  if (free) {
    ld.offers = { '@type': 'Offer', price: '0', priceCurrency: 'PHP', url: pageUrl };
  }
  return JSON.stringify(ld).replace(/</g, '\\u003c');
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const slug = url.searchParams.get('slug') ?? '';
  const html = await (await fetch(`${SITE_ORIGIN}/index.html`)).text();
  const headers = {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'public, s-maxage=300, stale-while-revalidate=600',
  };

  const ev = await fetchEvent(slug).catch(() => null);
  if (!ev) return new Response(html, { headers });

  const pageUrl = `${SITE_ORIGIN}/events/${ev.slug}`;
  const fallbackImage = `${SITE_ORIGIN}/og-image.png`;
  const title = esc(`${ev.title} | LaagDVO`);
  const summary = ev.description ?? '';
  const desc = esc(`${ev.title} at ${ev.venue_name}. ${summary}`.trim().slice(0, 160));
  const image = esc(ev.poster_url ?? fallbackImage);
  const alt = esc(`${ev.title} poster`);
  const jsonLd = buildJsonLd(ev, pageUrl, fallbackImage);
  const tags = `<title>${title}</title>
<meta name="description" content="${desc}" />
<link rel="canonical" href="${pageUrl}" />
<meta property="og:type" content="article" />
<meta property="og:url" content="${pageUrl}" />
<meta property="og:title" content="${title}" />
<meta property="og:description" content="${desc}" />
<meta property="og:image" content="${image}" />
<meta property="og:image:alt" content="${alt}" />
<meta name="twitter:title" content="${title}" />
<meta name="twitter:description" content="${desc}" />
<meta name="twitter:image" content="${image}" />
<meta name="twitter:image:alt" content="${alt}" />
<script type="application/ld+json">${jsonLd}</script>
`;
  const fallbackBody = `<div id="root"><main style="max-width:680px;margin:2rem auto;padding:0 1rem;font-family:system-ui,sans-serif">
  <h1>${esc(ev.title)}</h1>
  <p><strong>When:</strong> ${esc(formatManila(ev.start_at))} – ${esc(formatManila(ev.end_at))} (Asia/Manila)</p>
  <p><strong>Where:</strong> ${esc(ev.venue_name)}, ${esc(AREA_LABELS[ev.area] ?? 'Davao City')}</p>
  <p><strong>Entry:</strong> ${esc(ev.entry_fee)}</p>
  ${summary ? `<p>${esc(summary)}</p>` : ''}
  <p><a href="${SITE_ORIGIN}/">Browse all Davao &amp; Samal events on LaagDVO</a></p>
</main></div>`;
  const output = html
    .replace(STRIP, '')
    .replace('</head>', `${tags}</head>`)
    .replace('<div id="root"></div>', fallbackBody);
  return new Response(output, { headers });
}
