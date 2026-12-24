// Serves index.html with per-event OG/Twitter tags so Facebook, Messenger, X, and WhatsApp
// (which do not run JS) can render the poster. Real browsers still boot the SPA from the same HTML.
const SUPABASE_URL = process.env.VITE_SUPABASE_URL?.trim() ?? '';
const SUPABASE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';

interface EventMeta {
  slug: string;
  title: string;
  venue_name: string;
  description: string;
  poster_url: string | null;
}

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const STRIP =
  /<meta\s+(?:property|name)="(?:og:(?:title|description|image|image:alt|url|type)|twitter:(?:title|description|image|image:alt)|description)"[^>]*?\/>|<link\s+rel="canonical"[^>]*?\/>|<title>[^<]*<\/title>/gs;

async function fetchEvent(slug: string): Promise<EventMeta | null> {
  if (!SUPABASE_URL || !SUPABASE_KEY || !/^[a-z0-9-]{1,120}$/i.test(slug)) return null;
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/events?slug=eq.${encodeURIComponent(slug)}&status=eq.published&select=slug,title,venue_name,description,poster_url&limit=1`,
    { headers: { apikey: SUPABASE_KEY } },
  );
  if (!res.ok) return null;
  const rows = (await res.json()) as EventMeta[];
  return rows[0] ?? null;
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const slug = url.searchParams.get('slug') ?? '';
  const html = await (await fetch(new URL('/index.html', url.origin))).text();
  const headers = {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'public, s-maxage=300, stale-while-revalidate=600',
  };

  const ev = await fetchEvent(slug).catch(() => null);
  if (!ev) return new Response(html, { headers });

  const pageUrl = `${url.origin}/events/${ev.slug}`;
  const title = esc(`${ev.title} | LaagDVO`);
  const desc = esc(`${ev.title} at ${ev.venue_name}. ${ev.description}`.slice(0, 160));
  const image = esc(ev.poster_url ?? `${url.origin}/og-image.png`);
  const alt = esc(`${ev.title} poster`);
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
`;
  return new Response(html.replace(STRIP, '').replace('</head>', `${tags}</head>`), { headers });
}
