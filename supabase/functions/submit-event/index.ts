import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@4';

const DEFAULT_ALLOWED_ORIGINS = [
  'https://laagdvo.me',
  'https://www.laagdvo.me',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];

const DEFAULT_TURNSTILE_HOSTNAMES = [
  'laagdvo.me',
  'www.laagdvo.me',
  'localhost',
  '127.0.0.1',
];

const MAX_REQUEST_BODY_BYTES = 3_200_000;

function getAllowedOrigins(): Set<string> {
  const configured = Deno.env.get('ALLOWED_ORIGINS')?.trim();
  const list = configured
    ? configured
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : DEFAULT_ALLOWED_ORIGINS;
  return new Set(list);
}

function getCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin')?.trim() ?? '';
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers':
      'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
  if (origin && getAllowedOrigins().has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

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

function jsonResponse(
  req: Request,
  body: Record<string, unknown>,
  status: number,
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
  });
}

function matchesImageMagicBytes(bytes: Uint8Array, mime: string): boolean {
  if (mime === 'image/jpeg') {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mime === 'image/png') {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  if (mime === 'image/webp') {
    return (
      bytes.length >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }
  return false;
}

async function readJsonBodyCapped(
  req: Request,
  maxBytes: number,
): Promise<{ ok: true; data: unknown } | { ok: false; status: number; error: string }> {
  const declaredLen = Number(req.headers.get('content-length') ?? '');
  if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
    await req.body?.cancel();
    return { ok: false, status: 413, error: 'Payload too large' };
  }
  if (!req.body) {
    return { ok: false, status: 400, error: 'Invalid JSON body' };
  }
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return { ok: false, status: 413, error: 'Payload too large' };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const buf = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    buf.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return { ok: true, data: JSON.parse(new TextDecoder().decode(buf)) };
  } catch {
    return { ok: false, status: 400, error: 'Invalid JSON body' };
  }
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
  if (!matchesImageMagicBytes(bytes, mime)) return null;
  return { bytes, mime, ext };
}

function getAllowedTurnstileHostnames(): Set<string> {
  const configured = Deno.env.get('TURNSTILE_ALLOWED_HOSTNAMES')?.trim();
  const list = configured
    ? configured
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
    : DEFAULT_TURNSTILE_HOSTNAMES;
  return new Set(list);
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
  const data = (await res.json()) as { success?: boolean; hostname?: string };
  if (data.success !== true) return false;
  const host = data.hostname?.trim().toLowerCase() ?? '';
  return Boolean(host) && getAllowedTurnstileHostnames().has(host);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: getCorsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return jsonResponse(req, { error: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const secretKey =
    Deno.env.get('SUPABASE_SECRET_KEY') ??
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const turnstileSecret = Deno.env.get('TURNSTILE_SECRET_KEY');

  if (!supabaseUrl || !secretKey || !turnstileSecret) {
    return jsonResponse(req, { error: 'Server submission config incomplete' }, 500);
  }

  const bodyResult = await readJsonBodyCapped(req, MAX_REQUEST_BODY_BYTES);
  if (!bodyResult.ok) {
    return jsonResponse(req, { error: bodyResult.error }, bodyResult.status);
  }
  const rawBody = bodyResult.data;

  const parsed = SubmitPayloadSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      req,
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
      req,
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
    return jsonResponse(req, { error: 'Could not check duplicate event' }, 500);
  }
  if (existing && existing.length > 0) {
    return jsonResponse(
      req,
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
        req,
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
      return jsonResponse(req, { error: 'Poster upload failed' }, 500);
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
    return jsonResponse(req, { error: 'Failed to save submission' }, 500);
  }

  return jsonResponse(req, { slug: inserted.slug, status: 'pending' }, 201);
});
