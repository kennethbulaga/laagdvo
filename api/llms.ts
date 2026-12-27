// Dynamic /llms.txt following llmstxt.org: gives ChatGPT, Claude, Gemini, and other AI
// crawlers a clean Markdown directory of LaagDVO and currently published Davao & Samal events.
const SUPABASE_URL = process.env.VITE_SUPABASE_URL?.trim() ?? '';
const SUPABASE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';
const SITE_ORIGIN = (process.env.SITE_ORIGIN?.trim() || 'https://laagdvo.me').replace(/\/$/, '');

interface LlmsEventRow {
  slug: string;
  title: string;
  venue_name: string;
  area: string;
  category: string;
  start_at: string;
  end_at: string;
  entry_fee: string;
  is_recurring: boolean;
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

const formatDate = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-PH', {
    timeZone: 'Asia/Manila',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
};

export async function GET(): Promise<Response> {
  const origin = SITE_ORIGIN;
  const lines: string[] = [
    '# LaagDVO',
    '',
    '> Public event directory and map for Davao City and Samal (Island Garden City of Samal), Philippines. Browse weekend markets, food fairs, gigs, runs, festivals, and recurring community events without creating an account.',
    '',
    '## Key Pages',
    `- [All Davao & Samal Events](${origin}/): Live list and interactive map of upcoming and recurring events.`,
    `- [Submit an Event](${origin}/submit): Free community form to submit a Davao or Samal event for review.`,
    `- [Sitemap](${origin}/sitemap.xml): Full XML sitemap including every published event URL.`,
    '',
    '## Area Coverage',
    '- Downtown / Poblacion, Coastal Road, Matina / Talomo, Bajada / Lanang, Buhangin / Cabantian, Toril / Mintal, and Samal (IGaCoS).',
    '- All event times are displayed in `Asia/Manila` (UTC+8).',
  ];

  if (SUPABASE_URL && SUPABASE_KEY) {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/events?status=eq.published&select=slug,title,venue_name,area,category,start_at,end_at,entry_fee,is_recurring&order=is_recurring.asc,start_at.asc&limit=100`,
      { headers: { apikey: SUPABASE_KEY } },
    ).catch(() => null);

    if (res?.ok) {
      const rows = (await res.json()) as LlmsEventRow[];
      if (rows.length > 0) {
        lines.push('', '## Published Events');
        for (const ev of rows) {
          if (!/^[a-z0-9-]+$/i.test(ev.slug)) continue;
          const area = AREA_LABELS[ev.area] ?? ev.area;
          const when = ev.is_recurring ? `Recurring (next: ${formatDate(ev.start_at)})` : formatDate(ev.start_at);
          lines.push(
            `- [${ev.title}](${origin}/events/${ev.slug}): ${when} · ${ev.venue_name} (${area}) · ${ev.category} · Entry: ${ev.entry_fee}`,
          );
        }
      }
    }
  }

  return new Response(`${lines.join('\n')}\n`, {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'public, s-maxage=1800, stale-while-revalidate=3600',
    },
  });
}
