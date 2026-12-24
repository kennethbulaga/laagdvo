import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@4';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const MAX_POSTER_BYTES = 2 * 1024 * 1024; // 2 MB (matches storage.buckets limit)
const ALLOWED_MIMES: Record<string, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

const SubmitPayloadSchema = z
  .object({
    title: z.string().trim().min(3).max(120),
    description: z.string().trim().max(400).optional(),
    category: z.enum([
      'market',
      'food',
      'music',
      'sports',
      'festival',
      'community',
    ]),
    area: z.enum([
      'downtown-poblacion',
      'coastal-road',
      'matina-talomo',
      'bajada-lanang',
      'buhangin-cabantian',
      'toril-mintal',
      'samal',
    ]),
    venue_name: z.string().trim().min(2).max(120),
    lat: z.number().min(6.95).max(7.4).nullable().optional(),
    lng: z.number().min(125.25).max(125.85).nullable().optional(),
    start_at: z.iso.datetime({ offset: true }),
    end_at: z.iso.datetime({ offset: true }),
    entry_fee: z.string().trim().min(1).max(60).default('Free'),
    source_url: z
      .string()
      .trim()
      .url()
      .refine((v) => v.startsWith('https://'), {
        message: 'source_url must start with https://',
      }),
    posterDataUrl: z.string().nullable().optional(),
    turnstileToken: z.string().min(1),
  })
  .refine((d) => Date.parse(d.end_at) >= Date.parse(d.start_at), {
    message: 'end_at must be on or after start_at',
    path: ['end_at'],
  })
  .refine(
    (d) =>
      (d.lat == null && d.lng == null) || (d.lat != null && d.lng != null),
    {
      message: 'lat and lng must both be set or both be null',
      path: ['lat'],
    },
  );

function jsonResponse(body: Record<string, unknown>, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

function makeSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 6);
  return `${base || 'davao-event'}-${rand}`;
}

function decodeDataUrl(
  dataUrl: string,
): { bytes: Uint8Array; mime: string; ext: string } | null {
  if (dataUrl.length > 3_000_000) return null;
  const match = /^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(
    dataUrl,
  );
  if (!match) return null;
  const mime = match[1];
  const ext = ALLOWED_MIMES[mime];
  if (!ext) return null;

  let bin: string;
  try {
    bin = atob(match[2]);
  } catch {
    return null;
  }
  if (bin.length === 0 || bin.length > MAX_POSTER_BYTES) return null;
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return { bytes, mime, ext };
}

async function verifyTurnstile(
  token: string,
  secret: string,
  remoteIp: string | null,
): Promise<boolean> {
  const form = new FormData();
  form.set('secret', secret);
  form.set('response', token);
  if (remoteIp) form.set('remoteip', remoteIp);

  const res = await fetch(
    'https://challenges.cloudflare.com/turnstile/v0/siteverify',
    { method: 'POST', body: form },
  );
  if (!res.ok) return false;
  const data = (await res.json()) as { success?: boolean };
  return data.success === true;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const secretKey =
    Deno.env.get('SUPABASE_SECRET_KEY') ??
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const turnstileSecret = Deno.env.get('TURNSTILE_SECRET_KEY');

  if (!supabaseUrl || !secretKey || !turnstileSecret) {
    return jsonResponse({ error: 'Server submission config incomplete' }, 500);
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON body' }, 400);
  }

  const parsed = SubmitPayloadSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      {
        error: 'Validation failed',
        details: parsed.error.issues.map((i) => i.message),
      },
      400,
    );
  }

  const input = parsed.data;
  const clientIp =
    req.headers.get('cf-connecting-ip') ??
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    null;

  const humanOk = await verifyTurnstile(
    input.turnstileToken,
    turnstileSecret,
    clientIp,
  );
  if (!humanOk) {
    return jsonResponse(
      { error: 'Human verification failed. Please retry Turnstile.' },
      403,
    );
  }

  const admin = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Block repeat-spam floods for the same active/pending FB or IG source URL
  const { data: existing, error: dupErr } = await admin
    .from('events')
    .select('id')
    .eq('source_url', input.source_url)
    .in('status', ['pending', 'published'])
    .limit(1);

  if (dupErr) {
    return jsonResponse({ error: 'Could not check duplicate event' }, 500);
  }
  if (existing && existing.length > 0) {
    return jsonResponse(
      { error: 'An event with this FB/IG link is already listed or in review.' },
      409,
    );
  }

  const slug = makeSlug(input.title);
  let posterUrl: string | null = null;
  let uploadedPath: string | null = null;

  if (input.posterDataUrl) {
    const decoded = decodeDataUrl(input.posterDataUrl);
    if (!decoded) {
      return jsonResponse(
        { error: 'Poster must be WebP, JPEG, or PNG under 2 MB.' },
        400,
      );
    }

    uploadedPath = `${slug}.${decoded.ext}`;
    const { error: uploadErr } = await admin.storage
      .from('posters')
      .upload(uploadedPath, decoded.bytes, {
        contentType: decoded.mime,
        upsert: false,
      });

    if (uploadErr) {
      return jsonResponse({ error: 'Poster upload failed' }, 500);
    }

    const { data: pub } = admin.storage
      .from('posters')
      .getPublicUrl(uploadedPath);
    posterUrl = pub.publicUrl;
  }

  // Hardcode status = 'pending' server-side so callers can never self-publish
  const { data: inserted, error: insertErr } = await admin
    .from('events')
    .insert({
      slug,
      title: input.title,
      description: input.description ?? null,
      category: input.category,
      area: input.area,
      venue_name: input.venue_name,
      lat: input.lat ?? null,
      lng: input.lng ?? null,
      start_at: input.start_at,
      end_at: input.end_at,
      is_recurring: false,
      recurrence_days: null,
      entry_fee: input.entry_fee,
      poster_url: posterUrl,
      source_url: input.source_url,
      is_davao: true,
      status: 'pending',
    })
    .select('slug')
    .single();

  if (insertErr) {
    if (uploadedPath) {
      await admin.storage.from('posters').remove([uploadedPath]);
    }
    return jsonResponse({ error: 'Failed to save submission' }, 500);
  }

  return jsonResponse({ slug: inserted.slug, status: 'pending' }, 201);
});
