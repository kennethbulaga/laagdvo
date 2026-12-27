// Dynamic sitemap: static routes plus every currently published event (RLS hides expired ones).
const SUPABASE_URL = process.env.VITE_SUPABASE_URL?.trim() ?? '';
const SUPABASE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';
const SITE_ORIGIN = (process.env.SITE_ORIGIN?.trim() || 'https://laagdvo.me').replace(/\/$/, '');

export async function GET(): Promise<Response> {
  const origin = SITE_ORIGIN;
  const paths = ['/', '/submit'];
  if (SUPABASE_URL && SUPABASE_KEY) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/events?status=eq.published&select=slug&limit=1000`, {
      headers: { apikey: SUPABASE_KEY },
    }).catch(() => null);
    if (res?.ok) {
      for (const { slug } of (await res.json()) as { slug: string }[]) {
        if (/^[a-z0-9-]+$/i.test(slug)) paths.push(`/events/${slug}`);
      }
    }
  }
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths
    .map((p) => `  <url><loc>${origin}${p}</loc></url>`)
    .join('\n')}\n</urlset>\n`;
  return new Response(body, {
    headers: {
      'content-type': 'application/xml; charset=utf-8',
      'cache-control': 'public, s-maxage=3600, stale-while-revalidate=86400',
    },
  });
}
