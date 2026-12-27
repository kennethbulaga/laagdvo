import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@4';
import {
  DAVAO_BOUNDS,
  type IngestArea,
  isOutsideDavaoAndSamal,
  matchDavaoVenue,
} from './venues.ts';

export type { IngestArea };

export type IngestCategory =
  | 'market'
  | 'food'
  | 'music'
  | 'sports'
  | 'festival'
  | 'community';

export interface ExtractedEventCandidate {
  title: string;
  description: string | null;
  category: IngestCategory;
  area: IngestArea;
  venue_name: string;
  lat: number | null;
  lng: number | null;
  start_at: string;
  end_at: string;
  entry_fee: string;
  source_url: string;
  is_davao: boolean;
  confidence: 'high' | 'medium' | 'low';
  verified_on_web: boolean;
  thumbnail_url?: string | null;
}

export type ExtractResult =
  | { ok: true; candidate: ExtractedEventCandidate }
  | {
      ok: false;
      reason:
        | 'not_found'
        | 'not_davao'
        | 'invalid_poster'
        | 'past_event'
        | 'error';
      message: string;
    };

const CATEGORIES = [
  'market',
  'food',
  'music',
  'sports',
  'festival',
  'community',
] as const;

const AREAS = [
  'downtown-poblacion',
  'coastal-road',
  'matina-talomo',
  'bajada-lanang',
  'buhangin-cabantian',
  'toril-mintal',
  'samal',
] as const;

const AREA_LABELS: Record<IngestArea, string> = {
  'downtown-poblacion': 'Downtown / Poblacion',
  'coastal-road': 'Coastal Road',
  'matina-talomo': 'Matina / Talomo',
  'bajada-lanang': 'Bajada / Lanang',
  'buhangin-cabantian': 'Buhangin / Cabantian',
  'toril-mintal': 'Toril / Mintal',
  samal: 'Samal (IGaCoS)',
};

const MAX_POSTER_BYTES = 2 * 1024 * 1024;
const ALLOWED_MIMES: Record<string, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

const HttpsUrlSchema = z
  .string()
  .trim()
  .url()
  .refine((v) => v.startsWith('https://'), {
    message: 'URL must start with https://',
  });

const GeminiEventItemSchema = z.object({
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().max(400).nullable().optional(),
  category: z.enum(CATEGORIES),
  area: z.enum(AREAS),
  venue_name: z.string().trim().min(2).max(120),
  start_at: z.iso.datetime({ offset: true }),
  end_at: z.iso.datetime({ offset: true }),
  entry_fee: z.string().trim().min(1).max(60).default('Free'),
  source_url: z.string().trim().nullable().optional(),
  is_davao: z.boolean(),
  confidence: z.enum(['high', 'medium', 'low']).default('medium'),
});

const GeminiSingleEventSchema = GeminiEventItemSchema.extend({
  found_on_web: z.boolean(),
  is_valid_event: z.boolean().default(true),
});

const GeminiDiscoveryResponseSchema = z.object({
  events: z.array(GeminiEventItemSchema).default([]),
});

interface GeminiResponsePayload {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
    groundingMetadata?: {
      groundingChunks?: Array<{
        web?: { uri?: string; title?: string };
      }>;
    };
  }>;
  error?: { message?: string };
}

export function createAdminClient(): ReturnType<typeof createClient> {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const secretKey =
    Deno.env.get('SUPABASE_SECRET_KEY') ??
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !secretKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SECRET_KEY');
  }

  return createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function timingSafeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const bufA = encoder.encode(a);
  const bufB = encoder.encode(b);
  const maxLen = Math.max(bufA.length, bufB.length);
  let diff = bufA.length ^ bufB.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (bufA[i] ?? 0) ^ (bufB[i] ?? 0);
  }
  return diff === 0;
}

export function makeSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 6);
  return `${base || 'davao-event'}-${rand}`;
}

export function manilaTodayIso(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function manilaDateKey(isoString: string): string | null {
  const ms = Date.parse(isoString);
  if (!Number.isFinite(ms)) return null;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(ms));
}

function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return btoa(parts.join(''));
}

function stripJsonFences(text: string): string {
  const trimmed = text.trim();
  const match = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return match ? match[1].trim() : trimmed;
}

function sanitizeHttpsUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const parsed = HttpsUrlSchema.safeParse(trimmed);
  return parsed.success ? parsed.data : null;
}

async function resolveRedirectUrl(rawUrl: string): Promise<string | null> {
  const clean = sanitizeHttpsUrl(rawUrl);
  if (!clean) return null;

  if (!clean.includes('vertexaisearch.cloud.google.com/grounding-api-redirect')) {
    return clean;
  }

  // Try HEAD first to avoid downloading page bodies; fall back to GET if HEAD is rejected.
  for (const method of ['HEAD', 'GET'] as const) {
    try {
      const fetched = await safeFetchPublicHttps(clean, {
        method,
        signal: AbortSignal.timeout(5000),
      });
      if (!fetched) continue;
      if (method === 'GET') {
        await fetched.res.body?.cancel();
      }
      if (fetched.finalUrl && fetched.finalUrl !== clean) {
        const resolved = sanitizeHttpsUrl(fetched.finalUrl);
        if (resolved) return resolved;
      }
    } catch {
      // Try next method or fall through to null
    }
  }

  return null;
}

async function pickResolvedSourceUrl(
  candidates: Array<string | null | undefined>,
  fallbackTitle: string | null,
): Promise<string | null> {
  for (const raw of candidates) {
    if (!raw) continue;
    const resolved = await resolveRedirectUrl(raw);
    if (resolved) return resolved;
  }
  if (fallbackTitle) {
    return `https://facebook.com/search/top?q=${encodeURIComponent(fallbackTitle)}`;
  }
  return null;
}

function buildSystemInstruction(todayIso: string): string {
  return [
    `You extract public events in Davao City and Island Garden City of Samal (IGaCoS), Philippines.`,
    `Today's date in Asia/Manila (+08:00) is ${todayIso}.`,
    `All start_at and end_at values MUST be valid ISO 8601 timestamps with the +08:00 offset.`,
    `Scope: Only events located in Davao City or Samal (IGaCoS). Never write "Metro Davao". If the event is outside Davao City or Samal, set is_davao to false.`,
    `Accuracy: Never invent dates, times, venues, ticket prices, or events. If no poster image is provided and the event cannot be confirmed from Google Search results, set found_on_web to false.`,
    `Categories: market, food, music, sports, festival, community.`,
    `Areas: downtown-poblacion, coastal-road, matina-talomo, bajada-lanang, buhangin-cabantian, toril-mintal, samal.`,
    `Description rules: Write 1 to 2 plain factual sentences (max 400 characters) about what happens, who is performing or selling, or key schedule details. No markdown, no emojis, no em-dashes, no "not X, but Y" phrasing, and no hype or AI filler words (never use vibrant, must-visit, stunning, showcasing, unforgettable, exciting, delve, tapestry, or immerse).`,
  ].join('\n');
}

const SINGLE_EVENT_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    found_on_web: { type: 'BOOLEAN' },
    is_valid_event: { type: 'BOOLEAN' },
    is_davao: { type: 'BOOLEAN' },
    title: { type: 'STRING' },
    description: { type: 'STRING', nullable: true },
    category: { type: 'STRING', enum: [...CATEGORIES] },
    area: { type: 'STRING', enum: [...AREAS] },
    venue_name: { type: 'STRING' },
    start_at: { type: 'STRING' },
    end_at: { type: 'STRING' },
    entry_fee: { type: 'STRING' },
    source_url: { type: 'STRING', nullable: true },
    confidence: { type: 'STRING', enum: ['high', 'medium', 'low'] },
  },
  required: [
    'found_on_web',
    'is_valid_event',
    'is_davao',
    'title',
    'category',
    'area',
    'venue_name',
    'start_at',
    'end_at',
    'entry_fee',
    'confidence',
  ],
};

const DISCOVERY_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    events: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          title: { type: 'STRING' },
          description: { type: 'STRING', nullable: true },
          category: { type: 'STRING', enum: [...CATEGORIES] },
          area: { type: 'STRING', enum: [...AREAS] },
          venue_name: { type: 'STRING' },
          start_at: { type: 'STRING' },
          end_at: { type: 'STRING' },
          entry_fee: { type: 'STRING' },
          source_url: { type: 'STRING', nullable: true },
          is_davao: { type: 'BOOLEAN' },
          confidence: { type: 'STRING', enum: ['high', 'medium', 'low'] },
        },
        required: [
          'title',
          'category',
          'area',
          'venue_name',
          'start_at',
          'end_at',
          'entry_fee',
          'is_davao',
          'confidence',
        ],
      },
    },
  },
  required: ['events'],
};

interface TavilySearchResult {
  title?: string;
  url?: string;
  content?: string;
}

interface TavilyResponsePayload {
  results?: TavilySearchResult[];
  detail?: { error?: string };
  error?: string;
}

async function searchWithTavily(
  apiKey: string,
  query: string,
  maxResults = 6,
): Promise<{ contextText: string; urls: string[] }> {
  const res = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      query,
      search_depth: 'basic',
      max_results: maxResults,
      include_answer: false,
    }),
    signal: AbortSignal.timeout(15_000),
  });

  const payload = (await res.json()) as TavilyResponsePayload;
  if (!res.ok) {
    const detail =
      payload.detail?.error ??
      payload.error ??
      `Tavily search failed with HTTP ${res.status}`;
    throw new Error(detail);
  }

  const items = payload.results ?? [];
  const urls: string[] = [];
  const blocks: string[] = [];

  for (const item of items) {
    const url = item.url?.trim();
    if (url && (url.startsWith('https://') || url.startsWith('http://'))) {
      urls.push(url);
    }
    const title = item.title?.trim() ?? 'Result';
    const content = (item.content ?? '').trim().slice(0, 600);
    if (url || content) {
      blocks.push(`- ${title}\n  URL: ${url ?? 'none'}\n  Snippet: ${content}`);
    }
  }

  return {
    contextText: blocks.join('\n'),
    urls,
  };
}

async function callGeminiApi(params: {
  apiKey: string;
  model: string;
  systemInstruction: string;
  parts: Array<
    | { text: string }
    | { inline_data: { mime_type: string; data: string } }
  >;
  responseSchema: Record<string, unknown>;
  useGoogleSearch: boolean;
}): Promise<{ text: string; groundingUrls: string[] }> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(params.model)}:generateContent`;

  const requestBody: Record<string, unknown> = {
    system_instruction: {
      parts: [{ text: params.systemInstruction }],
    },
    contents: [{ role: 'user', parts: params.parts }],
    generationConfig: {
      temperature: 0.7,
      responseMimeType: 'application/json',
      responseSchema: params.responseSchema,
    },
  };
  if (params.useGoogleSearch) {
    requestBody.tools = [{ google_search: {} }];
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': params.apiKey,
    },
    body: JSON.stringify(requestBody),
    signal: AbortSignal.timeout(45_000),
  });

  const payload = (await res.json()) as GeminiResponsePayload;
  if (!res.ok) {
    throw new Error(
      payload.error?.message ?? `Gemini API failed with HTTP ${res.status}`,
    );
  }

  const candidate = payload.candidates?.[0];
  const text =
    candidate?.content?.parts
      ?.map((p) => p.text ?? '')
      .join('')
      .trim() ?? '';

  const chunks = candidate?.groundingMetadata?.groundingChunks ?? [];
  const groundingUrls: string[] = [];
  for (const chunk of chunks) {
    const uri = chunk.web?.uri;
    if (uri && (uri.startsWith('https://') || uri.startsWith('http://'))) {
      groundingUrls.push(uri);
    }
  }

  return { text, groundingUrls };
}

const GENERIC_TITLE_TOKENS = new Set([
  'davao',
  'city',
  'samal',
  'igacos',
  'ph',
  'philippines',
  'the',
  'in',
  'at',
  'of',
  'and',
  'for',
  'a',
  'an',
  'live',
  'event',
  'events',
]);

function significantTitleTokens(title: string): Set<string> {
  const tokens = normalizeTitle(title)
    .split(' ')
    .filter(
      (t) =>
        t.length >= 2 &&
        !/^20\d{2}$/.test(t) &&
        !GENERIC_TITLE_TOKENS.has(t),
    );
  return new Set(tokens);
}

function titlesFuzzyMatch(a: string, b: string): boolean {
  const normA = normalizeTitle(a);
  const normB = normalizeTitle(b);
  if (!normA || !normB) return false;
  if (normA === normB) return true;

  const setA = significantTitleTokens(a);
  const setB = significantTitleTokens(b);
  const minSize = Math.min(setA.size, setB.size);
  if (minSize === 0) return false;

  let shared = 0;
  for (const token of setA) {
    if (setB.has(token)) shared += 1;
  }

  // Handle single distinctive name matches on +-3 days (e.g. "Tiffany Live in Davao" vs "Tiffany Concert").
  if (minSize === 1 && shared === 1) {
    for (const token of setA) {
      if (setB.has(token) && token.length >= 4) return true;
    }
    return false;
  }

  return minSize >= 2 && shared >= 2 && shared / minSize >= 0.65;
}

function isPublicHttpsHost(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^127\.|^10\.|^192\.168\.|^169\.254\.|^172\.(1[6-9]|2\d|3[01])\.|^0\./.test(
        host,
      ) ||
      host.includes(':')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export async function safeFetchPublicHttps(
  rawUrl: string,
  init: Omit<RequestInit, 'redirect'> = {},
  maxRedirects = 3,
): Promise<{ res: Response; finalUrl: string } | null> {
  let currentUrl = rawUrl;
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    if (!isPublicHttpsHost(currentUrl)) return null;
    const res = await fetch(currentUrl, { ...init, redirect: 'manual' });
    if (REDIRECT_STATUSES.has(res.status)) {
      const location = res.headers.get('location');
      await res.body?.cancel();
      if (!location || hop === maxRedirects) return null;
      try {
        currentUrl = new URL(location, currentUrl).toString();
      } catch {
        return null;
      }
      continue;
    }
    return { res, finalUrl: currentUrl };
  }
  return null;
}

export async function readResponseBytesCapped(
  res: Response,
  maxBytes: number,
): Promise<Uint8Array | null> {
  const declaredLen = Number(res.headers.get('content-length') ?? '');
  if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
    await res.body?.cancel();
    return null;
  }
  if (!res.body) return new Uint8Array(0);

  const reader = res.body.getReader();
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
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export async function readJsonBodyCapped(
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

export function matchesImageMagicBytes(bytes: Uint8Array, mime: string): boolean {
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

async function geocodeDavaoVenue(
  venueName: string,
): Promise<{ lat: number; lng: number } | null> {
  const cleaned = venueName.trim();
  if (cleaned.length < 3) return null;

  const params = new URLSearchParams({
    format: 'json',
    limit: '1',
    bounded: '1',
    viewbox: `${DAVAO_BOUNDS.minLng},${DAVAO_BOUNDS.maxLat},${DAVAO_BOUNDS.maxLng},${DAVAO_BOUNDS.minLat}`,
    q: `${cleaned}, Davao, Philippines`,
  });

  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?${params.toString()}`,
      {
        headers: {
          'User-Agent': 'LaagDVO-Ingest/1.0 (https://laagdvo.com)',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(5_000),
      },
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{ lat?: string; lon?: string }>;
    const first = rows[0];
    if (!first?.lat || !first?.lon) return null;

    const lat = Number(first.lat);
    const lng = Number(first.lon);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < DAVAO_BOUNDS.minLat ||
      lat > DAVAO_BOUNDS.maxLat ||
      lng < DAVAO_BOUNDS.minLng ||
      lng > DAVAO_BOUNDS.maxLng
    ) {
      return null;
    }
    return {
      lat: Math.round(lat * 100000) / 100000,
      lng: Math.round(lng * 100000) / 100000,
    };
  } catch {
    return null;
  }
}

async function finalizeCandidate(
  item: z.infer<typeof GeminiEventItemSchema>,
  sourceUrl: string,
  verifiedOnWeb: boolean,
): Promise<ExtractedEventCandidate> {
  const matchedVenue = matchDavaoVenue(item.venue_name);
  const geocoded = matchedVenue ? null : await geocodeDavaoVenue(item.venue_name);
  const startMs = Date.parse(item.start_at);
  const endMs = Date.parse(item.end_at);
  const safeEndAt = endMs >= startMs ? item.end_at : item.start_at;
  const cleanDescription =
    item.description && item.description.trim().length > 0
      ? item.description.trim().slice(0, 400)
      : null;

  return {
    title: item.title,
    description: cleanDescription,
    category: item.category,
    area: matchedVenue ? matchedVenue.area : item.area,
    venue_name: item.venue_name,
    lat: matchedVenue ? matchedVenue.lat : (geocoded?.lat ?? null),
    lng: matchedVenue ? matchedVenue.lng : (geocoded?.lng ?? null),
    start_at: item.start_at,
    end_at: safeEndAt,
    entry_fee: item.entry_fee || 'Free',
    source_url: sourceUrl,
    is_davao: item.is_davao,
    confidence: item.confidence,
    verified_on_web: verifiedOnWeb,
  };
}

export async function extractEventWithGemini(params: {
  apiKey: string;
  model?: string;
  tavilyApiKey?: string;
  queryText?: string;
  imageBytes?: Uint8Array;
  imageMime?: string;
  sourceUrlHint?: string;
  skipWebSearch?: boolean;
}): Promise<ExtractResult> {
  const model =
    params.model ?? Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.5-flash-lite';
  const skipWebSearch = params.skipWebSearch === true;
  const tavilyApiKey = skipWebSearch
    ? undefined
    : (params.tavilyApiKey ?? Deno.env.get('TAVILY_API_KEY')?.trim() ?? undefined);
  const hasImage = Boolean(params.imageBytes && params.imageBytes.byteLength > 0);
  const todayIso = manilaTodayIso();

  if (!hasImage && (!params.queryText || params.queryText.trim().length < 2)) {
    return {
      ok: false,
      reason: 'error',
      message: 'Provide an event name, link, or poster image.',
    };
  }

  const promptLines: string[] = [];
  if (skipWebSearch) {
    promptLines.push(
      `Extract the upcoming Davao City or Samal event (ending on or after ${todayIso}) directly from this social media post caption and optional image. Do NOT invent missing dates or venues. If the post is not a real upcoming event announcement (for example, a store promo, meme, greeting, or lacks a concrete upcoming date), set is_valid_event to false.`,
    );
  } else if (hasImage) {
    promptLines.push(
      'Extract the Davao City or Samal event details from the attached poster image. Also search the web to confirm details or find an official event link if available. If the image is not an event poster, set is_valid_event to false.',
    );
  } else {
    promptLines.push(
      `Search the web for this upcoming Davao City or Samal event (ending on or after ${todayIso}) and extract verified details. The search results MUST specifically match the user's requested event name or link. If the user input is just a greeting, random chatter, or does not match a real upcoming Davao/Samal event in the results, set found_on_web to false.`,
    );
  }
  if (params.queryText?.trim()) {
    promptLines.push(`User input: ${params.queryText.trim()}`);
  }
  if (params.sourceUrlHint?.trim()) {
    promptLines.push(`Source URL hint: ${params.sourceUrlHint.trim()}`);
  }

  let tavilyUrls: string[] = [];
  if (tavilyApiKey && (!hasImage || params.queryText?.trim())) {
    const searchQuery = hasImage
      ? `${params.queryText?.trim()} Davao City Philippines event`
      : `${params.queryText?.trim()} Davao City Samal event`;
    try {
      const searchRes = await searchWithTavily(tavilyApiKey, searchQuery, 6);
      tavilyUrls = searchRes.urls;
      if (!hasImage && tavilyUrls.length === 0) {
        return {
          ok: false,
          reason: 'not_found',
          message:
            'No matching web results found for this event. Try sending a poster photo or an official event link.',
        };
      }
      if (searchRes.contextText) {
        promptLines.push(
          `\nWeb search results (use ONLY these verified facts and URLs; do not invent details):\n${searchRes.contextText}`,
        );
      }
    } catch (err) {
      if (!hasImage) {
        return {
          ok: false,
          reason: 'error',
          message:
            err instanceof Error ? err.message : 'Web search request failed',
        };
      }
    }
  }

  const parts: Array<
    | { text: string }
    | { inline_data: { mime_type: string; data: string } }
  > = [{ text: promptLines.join('\n') }];

  if (params.imageBytes && params.imageBytes.byteLength > 0) {
    parts.push({
      inline_data: {
        mime_type: params.imageMime ?? 'image/jpeg',
        data: bytesToBase64(params.imageBytes),
      },
    });
  }

  let rawText: string;
  let groundingUrls: string[];
  try {
    const res = await callGeminiApi({
      apiKey: params.apiKey,
      model,
      systemInstruction: buildSystemInstruction(todayIso),
      parts,
      responseSchema: SINGLE_EVENT_RESPONSE_SCHEMA,
      useGoogleSearch: !skipWebSearch && !tavilyApiKey,
    });
    rawText = res.text;
    groundingUrls = skipWebSearch ? [] : (tavilyApiKey ? tavilyUrls : res.groundingUrls);
  } catch (err) {
    return {
      ok: false,
      reason: 'error',
      message: err instanceof Error ? err.message : 'Gemini request failed',
    };
  }

  let jsonObj: unknown;
  try {
    jsonObj = JSON.parse(stripJsonFences(rawText));
  } catch {
    return {
      ok: false,
      reason: 'error',
      message: 'Gemini returned unreadable JSON.',
    };
  }

  // Check early flags before strict field validation so non-posters / not-found return accurate reasons.
  if (jsonObj && typeof jsonObj === 'object') {
    const rec = jsonObj as Record<string, unknown>;
    if ((hasImage || skipWebSearch) && rec.is_valid_event === false) {
      return {
        ok: false,
        reason: 'invalid_poster',
        message: skipWebSearch
          ? 'Post does not look like an upcoming event announcement.'
          : 'Image does not look like a valid event poster.',
      };
    }
    if (
      !hasImage &&
      !skipWebSearch &&
      (groundingUrls.length === 0 || rec.found_on_web !== true)
    ) {
      return {
        ok: false,
        reason: 'not_found',
        message:
          'Could not verify this event on the web. Try sending a poster photo or an official event link.',
      };
    }
    if (rec.is_davao === false) {
      return {
        ok: false,
        reason: 'not_davao',
        message: 'This event appears to be outside Davao City and Samal.',
      };
    }
  }

  const parsed = GeminiSingleEventSchema.safeParse(jsonObj);
  if (!parsed.success) {
    return {
      ok: false,
      reason: 'error',
      message: `Could not parse event details: ${parsed.error.issues[0]?.message ?? 'invalid fields'}`,
    };
  }

  const item = parsed.data;
  const verifiedOnWeb =
    !skipWebSearch && groundingUrls.length > 0 && item.found_on_web === true;

  if (!hasImage && !skipWebSearch && !verifiedOnWeb) {
    return {
      ok: false,
      reason: 'not_found',
      message:
        'Could not verify this event on the web. Try sending a poster photo or an official event link.',
    };
  }
  if (!item.is_davao) {
    return {
      ok: false,
      reason: 'not_davao',
      message: 'This event appears to be outside Davao City and Samal.',
    };
  }

  const endMs = Date.parse(item.end_at);
  if (!Number.isFinite(endMs) || endMs < Date.now()) {
    return {
      ok: false,
      reason: 'past_event',
      message: `"${item.title}" already ended (${formatManilaRange(item.start_at, item.end_at)}).`,
    };
  }

  const sourceUrl = await pickResolvedSourceUrl(
    [params.sourceUrlHint, item.source_url, ...groundingUrls],
    hasImage ? item.title : null,
  );

  if (!sourceUrl) {
    return {
      ok: false,
      reason: 'not_found',
      message: 'Could not resolve a valid HTTPS source link for this event.',
    };
  }

  return {
    ok: true,
    candidate: await finalizeCandidate(item, sourceUrl, verifiedOnWeb),
  };
}

interface SerpApiEventItem {
  title?: string;
  date?: { start_date?: string; when?: string };
  address?: string[];
  venue?: { name?: string };
  link?: string;
  description?: string;
  thumbnail?: string;
  image?: string;
  ticket_info?: Array<{ source?: string; link?: string; link_type?: string }>;
}

interface SerpApiEventsPayload {
  events_results?: SerpApiEventItem[];
  error?: string;
}

interface SerpApiOrganicResult {
  title?: string;
  link?: string;
  snippet?: string;
  date?: string;
  thumbnail?: string;
}

interface SerpApiOrganicPayload {
  organic_results?: SerpApiOrganicResult[];
  error?: string;
}

async function fetchSerpApiGoogleEvents(
  apiKey: string,
): Promise<SerpApiEventItem[]> {
  const queries: Array<Record<string, string>> = [
    { engine: 'google_events', q: 'Events in Davao City', gl: 'ph', hl: 'en' },
    {
      engine: 'google_events',
      q: 'Events in Davao City',
      htichips: 'date:next_month',
      gl: 'ph',
      hl: 'en',
    },
    {
      engine: 'google_events',
      q: 'Concerts markets runs festivals in Davao City Samal',
      gl: 'ph',
      hl: 'en',
    },
  ];

  const settled = await Promise.allSettled(
    queries.map(async (q) => {
      const qs = new URLSearchParams({ ...q, api_key: apiKey });
      const res = await fetch(`https://serpapi.com/search.json?${qs.toString()}`, {
        signal: AbortSignal.timeout(15_000),
      });
      const payload = (await res.json()) as SerpApiEventsPayload;
      if (!res.ok || payload.error) {
        throw new Error(
          payload.error ?? `SerpApi google_events failed with HTTP ${res.status}`,
        );
      }
      return payload.events_results ?? [];
    }),
  );

  const items: SerpApiEventItem[] = [];
  for (const outcome of settled) {
    if (outcome.status === 'fulfilled') {
      items.push(...outcome.value);
    }
  }
  return items;
}

const GENERIC_ALLEVENTS_PATH_RE =
  /^\/davao\/(all|today|tomorrow|this-weekend|this-week|this-month|free|davao\+city|music|sports|food-drinks|business|workshops|parties|concerts)?\/?$/i;

async function fetchSerpApiAllEventsDavao(
  apiKey: string,
  yearRange: string,
): Promise<SerpApiOrganicResult[]> {
  const qs = new URLSearchParams({
    engine: 'google',
    q: `site:allevents.in/davao/ ${yearRange}`,
    gl: 'ph',
    hl: 'en',
    num: '20',
    api_key: apiKey,
  });
  const res = await fetch(`https://serpapi.com/search.json?${qs.toString()}`, {
    signal: AbortSignal.timeout(15_000),
  });
  const payload = (await res.json()) as SerpApiOrganicPayload;
  if (!res.ok || payload.error) {
    throw new Error(
      payload.error ?? `SerpApi organic failed with HTTP ${res.status}`,
    );
  }
  return (payload.organic_results ?? []).filter((r) => {
    if (!r.link?.startsWith('https://')) return false;
    try {
      const u = new URL(r.link);
      return !GENERIC_ALLEVENTS_PATH_RE.test(u.pathname);
    } catch {
      return false;
    }
  });
}

const ACADEMIC_SPAM_TITLE_RE =
  /^(international|world|global)\s+conference\s+on\b/i;

function isGenericDirectoryUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    const path = u.pathname.replace(/\/+$/, '');
    if (path === '' || path === '/davao' || path === '/events') return true;
    if (GENERIC_ALLEVENTS_PATH_RE.test(u.pathname)) return true;
    return false;
  } catch {
    return true;
  }
}

function pickGoogleEventLink(ev: SerpApiEventItem, title: string): string {
  const candidates: Array<string | undefined> = [
    ...(ev.ticket_info ?? []).map((t) => t.link),
    ev.link,
  ];
  for (const raw of candidates) {
    const clean = sanitizeHttpsUrl(raw);
    if (clean && !isGenericDirectoryUrl(clean)) return clean;
  }
  // Unique clickable fallback so events sharing a generic directory link (e.g. /davao/all) don't collide.
  return `https://www.google.com/search?q=${encodeURIComponent(`${title} Davao`)}`;
}

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseClockTime(
  hourStr: string,
  minStr: string | undefined,
  ampm: string,
): { hour: number; minute: number } {
  let hour = Number(hourStr);
  const minute = minStr ? Number(minStr) : 0;
  const isPm = ampm.toLowerCase() === 'pm';
  if (isPm && hour < 12) hour += 12;
  if (!isPm && hour === 12) hour = 0;
  return { hour: Math.min(23, Math.max(0, hour)), minute: Math.min(59, Math.max(0, minute)) };
}

function parseGoogleEventDates(
  whenRaw: string,
  startDateRaw: string,
  todayIso: string,
): { start_at: string; end_at: string } | null {
  const combined = `${whenRaw} ${startDateRaw}`.trim();
  if (!combined) return null;

  const [todayY, todayM, todayD] = todayIso.split('-').map(Number);
  let year = todayY;
  let month = 0;
  let day = 0;
  let explicitYear = false;

  if (/\btoday\b/i.test(combined)) {
    month = todayM;
    day = todayD;
    explicitYear = true;
  } else if (/\btomorrow\b/i.test(combined)) {
    const tmr = new Date(
      Date.UTC(todayY, todayM - 1, todayD) + 24 * 60 * 60 * 1000,
    );
    year = tmr.getUTCFullYear();
    month = tmr.getUTCMonth() + 1;
    day = tmr.getUTCDate();
    explicitYear = true;
  } else {
    // Match both "Jan 10, 2027" and "10 Jan 2027" (PH/UK day-first format).
    const monthFirst =
      /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+(\d{1,2})(?:(?:,|\s)+(20\d{2}))?/i.exec(
        combined,
      );
    const dayFirst =
      /\b(\d{1,2})\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?(?:(?:,|\s)+(20\d{2}))?/i.exec(
        combined,
      );

    if (monthFirst) {
      month = MONTH_MAP[monthFirst[1].toLowerCase()] ?? 0;
      day = Number(monthFirst[2]);
      if (monthFirst[3]) {
        year = Number(monthFirst[3]);
        explicitYear = true;
      }
    } else if (dayFirst) {
      day = Number(dayFirst[1]);
      month = MONTH_MAP[dayFirst[2].toLowerCase()] ?? 0;
      if (dayFirst[3]) {
        year = Number(dayFirst[3]);
        explicitYear = true;
      }
    } else {
      return null;
    }
  }

  if (!month || !Number.isFinite(day) || day < 1 || day > 31) return null;

  if (!explicitYear) {
    if (month < todayM || (month === todayM && day < todayD)) {
      year = todayY + 1;
    }
  }

  const timeMatches = [
    ...whenRaw.matchAll(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/gi),
  ];

  let startHour = 9;
  let startMin = 0;
  let endHour = 17;
  let endMin = 0;

  if (timeMatches.length >= 2) {
    const s = parseClockTime(
      timeMatches[0][1],
      timeMatches[0][2],
      timeMatches[0][3],
    );
    const e = parseClockTime(
      timeMatches[1][1],
      timeMatches[1][2],
      timeMatches[1][3],
    );
    startHour = s.hour;
    startMin = s.minute;
    endHour = e.hour;
    endMin = e.minute;
  } else if (timeMatches.length === 1) {
    const s = parseClockTime(
      timeMatches[0][1],
      timeMatches[0][2],
      timeMatches[0][3],
    );
    startHour = s.hour;
    startMin = s.minute;
    endHour = Math.min(23, s.hour + 3);
    endMin = s.minute;
  }

  const startIso = `${year}-${pad2(month)}-${pad2(day)}T${pad2(startHour)}:${pad2(startMin)}:00+08:00`;
  const startMs = Date.parse(startIso);
  if (!Number.isFinite(startMs)) return null;

  let endIso = `${year}-${pad2(month)}-${pad2(day)}T${pad2(endHour)}:${pad2(endMin)}:00+08:00`;
  const endMs = Date.parse(endIso);
  if (!Number.isFinite(endMs) || endMs < startMs) {
    endIso = new Date(startMs + 3 * 60 * 60 * 1000).toISOString().replace('Z', '');
    // Keep +08:00 offset cleanly
    const plus3 = new Date(startMs + 3 * 60 * 60 * 1000 + 8 * 60 * 60 * 1000);
    endIso = `${plus3.getUTCFullYear()}-${pad2(plus3.getUTCMonth() + 1)}-${pad2(plus3.getUTCDate())}T${pad2(plus3.getUTCHours())}:${pad2(plus3.getUTCMinutes())}:00+08:00`;
  }

  return { start_at: startIso, end_at: endIso };
}

function inferCategoryFromText(text: string): IngestCategory {
  const lower = text.toLowerCase();
  if (/\b(run|marathon|triathlon|sprint|swim|aquatic|fun run|takbo|race|tournament|basketball|volleyball|badminton|cycling|sports)\b/.test(lower)) {
    return 'sports';
  }
  if (/\b(concert|live music|band|gig|tour|dj|symphony|choir|sing|acoustic|music)\b/.test(lower)) {
    return 'music';
  }
  if (/\b(food|wofex|culinary|coffee|dining|buffet|tasting|feast|brew)\b/.test(lower)) {
    return 'food';
  }
  if (/\b(market|bazaar|pop-up|popup|tiangge|flea|expo|fair|trade show)\b/.test(lower)) {
    return 'market';
  }
  if (/\b(festival|fiesta|kadayawan|pasko|araw ng davao|parade|carnival)\b/.test(lower)) {
    return 'festival';
  }
  return 'community';
}

function inferAreaFromText(text: string): IngestArea {
  const lower = text.toLowerCase();
  if (/\b(samal|igacos|babak|kaputian|peñaplata|penaplata)\b/.test(lower)) {
    return 'samal';
  }
  if (/\b(coastal|times beach|bucana|bago aplaya)\b/.test(lower)) {
    return 'coastal-road';
  }
  if (/\b(lanang|bajada|abreeza|smx|azuela|obrero|usep|damosa|mamay)\b/.test(lower)) {
    return 'bajada-lanang';
  }
  if (/\b(matina|talomo|ecoland|tulip|las terrazas|bago gallera|maa|bangkal)\b/.test(lower)) {
    return 'matina-talomo';
  }
  if (/\b(buhangin|cabantian|milan|tigatto|indangan)\b/.test(lower)) {
    return 'buhangin-cabantian';
  }
  if (/\b(toril|mintal|calinan|tugbok|catalunan)\b/.test(lower)) {
    return 'toril-mintal';
  }
  return 'downtown-poblacion';
}

function cleanPlainFallbackDescription(raw: string | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (cleaned.length < 10) return null;
  return cleaned.length > 380 ? `${cleaned.slice(0, 377).trim()}...` : cleaned;
}

function stripHtmlToText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|li|div|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&#8217;/gi, "'")
    .replace(/&#8211;|&ndash;|&#8212;|&mdash;/gi, '-')
    .replace(/&#8369;/gi, 'PHP ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

interface DirectScrapedFeedItem {
  source: string;
  title: string;
  url: string;
  date_hint?: string;
  snippet: string;
  thumbnail?: string;
}

interface EventbriteLdItem {
  '@type'?: string;
  name?: string;
  description?: string;
  startDate?: string;
  endDate?: string;
  image?: string;
  url?: string;
  location?: {
    name?: string;
    address?: {
      streetAddress?: string;
      addressLocality?: string;
      addressRegion?: string;
    };
  };
}

function normalizeEventbriteIso(
  raw: string | undefined,
  defaultTime: string,
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return `${trimmed}T${defaultTime}+08:00`;
  }
  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

async function fetchEventbriteDavaoEvents(): Promise<EventbriteLdItem[]> {
  const res = await fetch(
    'https://www.eventbrite.com/d/philippines--davao-city/all-events/',
    {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; LaagDVO-Bot/1.0; +https://laagdvo.me)',
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: AbortSignal.timeout(12_000),
    },
  );
  if (!res.ok) {
    throw new Error(`Eventbrite Davao HTTP ${res.status}`);
  }
  const html = await res.text();
  const events: EventbriteLdItem[] = [];
  const scriptRe =
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  for (const match of html.matchAll(scriptRe)) {
    try {
      const parsed = JSON.parse(match[1]) as Record<string, unknown>;
      const list = parsed.itemListElement;
      if (!Array.isArray(list)) continue;
      for (const entry of list) {
        const rec = entry as { item?: EventbriteLdItem };
        if (rec?.item && rec.item['@type'] === 'Event') {
          events.push(rec.item);
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks.
    }
  }
  return events;
}

interface WpRestPost {
  link?: string;
  date?: string;
  title?: { rendered?: string };
  content?: { rendered?: string };
  excerpt?: { rendered?: string };
}

async function fetchPinoyFitnessDavaoRaw(): Promise<DirectScrapedFeedItem[]> {
  const res = await fetch(
    'https://www.pinoyfitness.com/wp-json/wp/v2/pf_event?search=Davao&per_page=15&_fields=link,title,content',
    {
      headers: { 'User-Agent': 'LaagDVO-Bot/1.0 (+https://laagdvo.me)' },
      signal: AbortSignal.timeout(12_000),
    },
  );
  if (!res.ok) {
    throw new Error(`PinoyFitness API HTTP ${res.status}`);
  }
  const posts = (await res.json()) as WpRestPost[];
  if (!Array.isArray(posts)) return [];
  return posts
    .map((p) => ({
      source: 'PinoyFitness',
      title: stripHtmlToText(p.title?.rendered ?? ''),
      url: p.link?.trim() ?? '',
      snippet: stripHtmlToText(p.content?.rendered ?? '').slice(0, 480),
    }))
    .filter((item) => item.title && item.url.startsWith('https://'));
}

async function fetchTakboPhDavaoRaw(): Promise<DirectScrapedFeedItem[]> {
  const res = await fetch(
    'https://www.takbo.ph/wp-json/wp/v2/posts?search=Davao&per_page=10&_fields=link,title,date,content,excerpt',
    {
      headers: { 'User-Agent': 'LaagDVO-Bot/1.0 (+https://laagdvo.me)' },
      signal: AbortSignal.timeout(12_000),
    },
  );
  if (!res.ok) {
    throw new Error(`Takbo.ph API HTTP ${res.status}`);
  }
  const posts = (await res.json()) as WpRestPost[];
  if (!Array.isArray(posts)) return [];
  return posts
    .map((p) => ({
      source: 'Takbo.ph',
      title: stripHtmlToText(p.title?.rendered ?? ''),
      url: p.link?.trim() ?? '',
      date_hint: p.date?.slice(0, 10) ?? '',
      snippet: stripHtmlToText(
        p.content?.rendered || p.excerpt?.rendered || '',
      ).slice(0, 480),
    }))
    .filter((item) => item.title && item.url.startsWith('https://'));
}

const DAVAO_FB_PAGE_URLS = [
  { name: 'SM Lanang', url: 'https://www.facebook.com/smlanangpremier' },
  { name: 'Abreeza', url: 'https://www.facebook.com/AbreezaMall' },
  { name: 'SM City Davao', url: 'https://www.facebook.com/smcitydavao' },
  {
    name: 'SMX Convention Center Davao',
    url: 'https://www.facebook.com/SMXConventionCenterDavao',
  },
  { name: 'Azuela Cove', url: 'https://www.facebook.com/AzuelaCove' },
  {
    name: 'Matina Town Square',
    url: 'https://www.facebook.com/MatinaTownSquareDavao',
  },
  {
    name: 'Three Yards Davao',
    url: 'https://www.facebook.com/threeyards.dvo',
  },
  {
    name: 'Huckleberry Davao',
    url: 'https://www.facebook.com/HuckleberrySouthernKitchen',
  },
  {
    name: 'Davao City Tourism',
    url: 'https://www.facebook.com/DavaoCityTourism',
  },
  {
    name: 'City Government of Davao',
    url: 'https://www.facebook.com/davaocitygov',
  },
] as const;

const SOCIAL_EVENT_SIGNAL_RE =
  /\b(event|concert|gig|fest|festival|market|pop[\s-]?up|bazaar|expo|fair|fun\s*run|marathon|workshop|seminar|summit|meetup|tournament|open\s*mic|live\s*band|acoustic|tickets?|admission|entrance|free\s*entry|register|registration|rsvp|save\s*the\s*date|lineup|happening|(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}|\d{1,2}\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*)\b/i;

const NON_EVENT_JUNK_RE =
  /\b(now\s+hiring|we\s+are\s+hiring|we'?re\s+hiring|job\s+opening|lost\s+and\s+found|advisory:\s*mall\s+hours)\b/i;

const POSTER_TEASER_RE =
  /\b(see\s+you|this\s+weekend|this\s+friday|this\s+saturday|this\s+sunday|tonight|tomorrow|drop\s+by|catch\s+us|live\s+at|laag|doors\s+open|poster|schedule)\b/i;

interface ApifySocialSplitResult {
  textItems: DirectScrapedFeedItem[];
  posterItems: DirectScrapedFeedItem[];
}

interface ApifyFbPostItem {
  facebookUrl?: string;
  url?: string;
  postUrl?: string;
  time?: string;
  text?: string;
  images?: string[];
  media?: Array<{ url?: string; thumbnail?: string }>;
}

async function fetchApifyDavaoFacebookPosts(
  apifyToken: string,
): Promise<ApifySocialSplitResult> {
  const endpoint = `https://api.apify.com/v2/acts/apify~facebook-posts-scraper/run-sync-get-dataset-items?timeout=45&memory=2048`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apifyToken}`,
    },
    body: JSON.stringify({
      startUrls: DAVAO_FB_PAGE_URLS.map((p) => ({ url: p.url })),
      resultsLimit: 2,
    }),
    signal: AbortSignal.timeout(50_000),
  });
  if (!res.ok) {
    throw new Error(`Apify facebook-posts-scraper HTTP ${res.status}`);
  }
  const items = (await res.json()) as ApifyFbPostItem[];
  if (!Array.isArray(items)) return { textItems: [], posterItems: [] };

  const textItems: DirectScrapedFeedItem[] = [];
  const posterItems: DirectScrapedFeedItem[] = [];
  for (const item of items) {
    const postUrl = (item.url ?? item.postUrl ?? '').trim();
    const text = (item.text ?? '').trim();
    if (!postUrl.startsWith('https://')) continue;
    if (NON_EVENT_JUNK_RE.test(text)) continue;

    const matchedPage = DAVAO_FB_PAGE_URLS.find((p) =>
      (item.facebookUrl ?? postUrl).toLowerCase().includes(
        new URL(p.url).pathname.replace(/\//g, '').toLowerCase(),
      ),
    );
    const thumb = sanitizeHttpsUrl(
      item.images?.[0] ?? item.media?.[0]?.url ?? item.media?.[0]?.thumbnail,
    );
    const entry: DirectScrapedFeedItem = {
      source: matchedPage ? `Facebook (${matchedPage.name})` : 'Facebook',
      title: `${matchedPage?.name ?? 'Davao'} Post`,
      url: postUrl,
      date_hint: item.time?.slice(0, 10),
      snippet: text.slice(0, 500),
      thumbnail: thumb ?? undefined,
    };

    if (text && SOCIAL_EVENT_SIGNAL_RE.test(text)) {
      textItems.push(entry);
    } else if (thumb && (text.length <= 180 || POSTER_TEASER_RE.test(text))) {
      posterItems.push(entry);
    }
  }
  return { textItems, posterItems };
}

const DAVAO_IG_URLS = [
  'https://www.instagram.com/smlanang/',
  'https://www.instagram.com/abreezadavao/',
  'https://www.instagram.com/azuelacovedavao/',
  'https://www.instagram.com/threeyards.dvo/',
  'https://www.instagram.com/huckleberry_davao/',
] as const;

interface ApifyIgPostItem {
  url?: string;
  caption?: string;
  displayUrl?: string;
  images?: string[];
  timestamp?: string;
  ownerUsername?: string;
}

async function fetchApifyDavaoInstagramPosts(
  apifyToken: string,
): Promise<ApifySocialSplitResult> {
  const endpoint = `https://api.apify.com/v2/acts/apify~instagram-scraper/run-sync-get-dataset-items?timeout=45&memory=2048`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apifyToken}`,
    },
    body: JSON.stringify({
      resultsType: 'posts',
      directUrls: [...DAVAO_IG_URLS],
      resultsLimit: 2,
    }),
    signal: AbortSignal.timeout(50_000),
  });
  if (!res.ok) {
    throw new Error(`Apify instagram-scraper HTTP ${res.status}`);
  }
  const items = (await res.json()) as ApifyIgPostItem[];
  if (!Array.isArray(items)) return { textItems: [], posterItems: [] };

  const textItems: DirectScrapedFeedItem[] = [];
  const posterItems: DirectScrapedFeedItem[] = [];
  for (const item of items) {
    const postUrl = (item.url ?? '').trim();
    const caption = (item.caption ?? '').trim();
    if (!postUrl.startsWith('https://')) continue;
    if (NON_EVENT_JUNK_RE.test(caption)) continue;

    const handle = item.ownerUsername ? `@${item.ownerUsername}` : 'Davao IG';
    const thumb = sanitizeHttpsUrl(item.displayUrl ?? item.images?.[0]);
    const entry: DirectScrapedFeedItem = {
      source: `Instagram (${handle})`,
      title: `${handle} Post`,
      url: postUrl,
      date_hint: item.timestamp?.slice(0, 10),
      snippet: caption.slice(0, 500),
      thumbnail: thumb ?? undefined,
    };

    if (caption && SOCIAL_EVENT_SIGNAL_RE.test(caption)) {
      textItems.push(entry);
    } else if (
      thumb &&
      (caption.length <= 180 || POSTER_TEASER_RE.test(caption))
    ) {
      posterItems.push(entry);
    }
  }
  return { textItems, posterItems };
}

async function fetchImageInlinePart(
  imageUrl: string,
): Promise<{ mime_type: string; data: string } | null> {
  try {
    const fetched = await safeFetchPublicHttps(imageUrl, {
      signal: AbortSignal.timeout(7_000),
    });
    if (!fetched || !fetched.res.ok) return null;
    const rawMime = fetched.res.headers
      .get('content-type')
      ?.split(';')[0]
      .trim()
      .toLowerCase();
    const mime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    if (!mime || !ALLOWED_MIMES[mime]) {
      await fetched.res.body?.cancel();
      return null;
    }
    const bytes = await readResponseBytesCapped(fetched.res, 1_500_000);
    if (!bytes || bytes.byteLength < 4_000 || !matchesImageMagicBytes(bytes, mime)) {
      return null;
    }
    return { mime_type: mime, data: bytesToBase64(bytes) };
  } catch {
    return null;
  }
}

interface ApifyTikTokItem {
  webVideoUrl?: string;
  text?: string;
  createTimeISO?: string;
  authorMeta?: { name?: string };
  videoMeta?: { coverUrl?: string };
  covers?: { default?: string };
}

async function fetchApifyDavaoTikTokPosts(
  apifyToken: string,
  nextYear: string,
): Promise<DirectScrapedFeedItem[]> {
  const endpoint = `https://api.apify.com/v2/acts/clockworks~tiktok-scraper/run-sync-get-dataset-items?timeout=45&memory=2048`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apifyToken}`,
    },
    body: JSON.stringify({
      hashtags: ['davaoevents', 'davaocityevents'],
      searchQueries: [`Davao upcoming event ${nextYear}`],
      resultsPerPage: 4,
      commentsPerPost: 0,
      maxFollowersPerProfile: 0,
      maxFollowingPerProfile: 0,
    }),
    signal: AbortSignal.timeout(50_000),
  });
  if (!res.ok) {
    throw new Error(`Apify tiktok-scraper HTTP ${res.status}`);
  }
  const items = (await res.json()) as ApifyTikTokItem[];
  if (!Array.isArray(items)) return [];

  const out: DirectScrapedFeedItem[] = [];
  for (const item of items) {
    const postUrl = (item.webVideoUrl ?? '').trim();
    const text = (item.text ?? '').trim();
    if (!postUrl.startsWith('https://') || !text) continue;
    if (!SOCIAL_EVENT_SIGNAL_RE.test(text)) continue;

    const author = item.authorMeta?.name ? `@${item.authorMeta.name}` : 'TikTok';
    const thumb = item.videoMeta?.coverUrl ?? item.covers?.default;

    out.push({
      source: `TikTok (${author})`,
      title: `${author} Video`,
      url: postUrl,
      date_hint: item.createTimeISO?.slice(0, 10),
      snippet: text.slice(0, 500),
      thumbnail: sanitizeHttpsUrl(thumb) ?? undefined,
    });
  }
  return out;
}

function rangesOverlapWithBuffer(
  aStartMs: number,
  aEndMs: number,
  bStartMs: number,
  bEndMs: number,
  bufferMs = 3 * 24 * 60 * 60 * 1000,
): boolean {
  const aEnd = Number.isFinite(aEndMs) && aEndMs >= aStartMs ? aEndMs : aStartMs;
  const bEnd = Number.isFinite(bEndMs) && bEndMs >= bStartMs ? bEndMs : bStartMs;
  return aStartMs <= bEnd + bufferMs && bStartMs <= aEnd + bufferMs;
}

const POLISH_BATCH_SCHEMA = {
  type: 'OBJECT',
  properties: {
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          idx: { type: 'INTEGER' },
          is_davao: { type: 'BOOLEAN' },
          category: { type: 'STRING', enum: [...CATEGORIES] },
          description: { type: 'STRING' },
        },
        required: ['idx', 'is_davao', 'category', 'description'],
      },
    },
  },
  required: ['items'],
};

const REFUSAL_DESC_RE =
  /\b(outside the allowed scope|outside davao city|not located in davao)\b/i;

export async function discoverDavaoEventsWithGemini(params: {
  apiKey: string;
  model?: string;
  tavilyApiKey?: string;
  serpApiKey?: string;
  apifyApiToken?: string;
  maxEvents?: number;
}): Promise<ExtractedEventCandidate[]> {
  const model =
    params.model ?? Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.5-flash-lite';
  const serpApiKey =
    params.serpApiKey ?? Deno.env.get('SERPAPI_API_KEY')?.trim() ?? undefined;
  const tavilyApiKey =
    params.tavilyApiKey ?? Deno.env.get('TAVILY_API_KEY')?.trim() ?? undefined;
  const apifyApiToken =
    params.apifyApiToken ?? Deno.env.get('APIFY_API_TOKEN')?.trim() ?? undefined;
  const maxEvents = params.maxEvents ?? 15;
  const todayIso = manilaTodayIso();
  const nowMs = Date.now();
  const year = todayIso.slice(0, 4);
  const nextYear = String(Number(year) + 1);
  const yearRange = `${year} OR ${nextYear}`;

  const existingUrls = new Set<string>();
  const existingRows: Array<{ title: string; start_at: string; end_at: string }> =
    [];
  try {
    const admin = createAdminClient();
    const { data } = await admin
      .from('events')
      .select('title, start_at, end_at, source_url')
      .in('status', ['pending', 'published', 'rejected'])
      .limit(500);
    for (const row of (data ?? []) as Array<{
      title: string;
      start_at: string;
      end_at: string;
      source_url: string;
    }>) {
      if (row.source_url) existingUrls.add(row.source_url.trim());
      if (row.title && row.start_at) {
        existingRows.push({
          title: row.title,
          start_at: row.start_at,
          end_at: row.end_at || row.start_at,
        });
      }
    }
  } catch {
    // Non-fatal; DB dedupe still runs on insert.
  }

  const [
    eventsOutcome,
    allEventsOutcome,
    eventbriteOutcome,
    pinoyFitnessOutcome,
    takboOutcome,
    apifyFbOutcome,
    apifyIgOutcome,
    apifyTtOutcome,
    tavilySocialOutcome,
    tavilyTicketingOutcome,
  ] = await Promise.allSettled([
    serpApiKey ? fetchSerpApiGoogleEvents(serpApiKey) : Promise.resolve([]),
    serpApiKey
      ? fetchSerpApiAllEventsDavao(serpApiKey, yearRange)
      : Promise.resolve([]),
    fetchEventbriteDavaoEvents(),
    fetchPinoyFitnessDavaoRaw(),
    fetchTakboPhDavaoRaw(),
    apifyApiToken
      ? fetchApifyDavaoFacebookPosts(apifyApiToken)
      : Promise.resolve({ textItems: [], posterItems: [] }),
    apifyApiToken
      ? fetchApifyDavaoInstagramPosts(apifyApiToken)
      : Promise.resolve({ textItems: [], posterItems: [] }),
    apifyApiToken
      ? fetchApifyDavaoTikTokPosts(apifyApiToken, nextYear)
      : Promise.resolve([]),
    tavilyApiKey
      ? searchWithTavily(
          tavilyApiKey,
          `(site:facebook.com OR site:instagram.com OR site:tiktok.com) ("Davao City" OR "SM Lanang" OR "Abreeza" OR "Azuela Cove" OR "SMX Davao" OR "Matina Town Square") (concert OR gig OR market OR "pop-up" OR bazaar OR expo OR "fun run" OR festival) ${yearRange}`,
          6,
        )
      : Promise.resolve({ contextText: '', urls: [] as string[] }),
    tavilyApiKey
      ? searchWithTavily(
          tavilyApiKey,
          `(site:veent.net OR site:ticketmelon.com OR site:raceroster.com OR site:smtickets.com OR site:ticket2me.net) ("Davao" OR "Samal") ${yearRange}`,
          6,
        )
      : Promise.resolve({ contextText: '', urls: [] as string[] }),
  ]);

  const googleEventsRaw =
    eventsOutcome.status === 'fulfilled' ? eventsOutcome.value : [];
  const allEventsRaw =
    allEventsOutcome.status === 'fulfilled' ? allEventsOutcome.value : [];
  const eventbriteRaw =
    eventbriteOutcome.status === 'fulfilled' ? eventbriteOutcome.value : [];
  const pinoyFitnessRaw =
    pinoyFitnessOutcome.status === 'fulfilled' ? pinoyFitnessOutcome.value : [];
  const takboRaw =
    takboOutcome.status === 'fulfilled' ? takboOutcome.value : [];
  const apifyFbSplit =
    apifyFbOutcome.status === 'fulfilled'
      ? apifyFbOutcome.value
      : { textItems: [], posterItems: [] };
  const apifyIgSplit =
    apifyIgOutcome.status === 'fulfilled'
      ? apifyIgOutcome.value
      : { textItems: [], posterItems: [] };
  const apifyFbRaw = apifyFbSplit.textItems;
  const apifyIgRaw = apifyIgSplit.textItems;
  const apifyPosterCandidates = [
    ...apifyFbSplit.posterItems,
    ...apifyIgSplit.posterItems,
  ];
  const apifyTtRaw =
    apifyTtOutcome.status === 'fulfilled' ? apifyTtOutcome.value : [];
  const tavilySocialRaw =
    tavilySocialOutcome.status === 'fulfilled'
      ? tavilySocialOutcome.value
      : { contextText: '', urls: [] as string[] };
  const tavilyTicketingRaw =
    tavilyTicketingOutcome.status === 'fulfilled'
      ? tavilyTicketingOutcome.value
      : { contextText: '', urls: [] as string[] };

  if (eventsOutcome.status === 'rejected') {
    console.warn('SerpApi google_events failed:', eventsOutcome.reason);
  }
  if (allEventsOutcome.status === 'rejected') {
    console.warn('SerpApi allevents organic failed:', allEventsOutcome.reason);
  }
  if (eventbriteOutcome.status === 'rejected') {
    console.warn('Eventbrite direct scrape failed:', eventbriteOutcome.reason);
  }
  if (pinoyFitnessOutcome.status === 'rejected') {
    console.warn('PinoyFitness API scrape failed:', pinoyFitnessOutcome.reason);
  }
  if (takboOutcome.status === 'rejected') {
    console.warn('Takbo.ph API scrape failed:', takboOutcome.reason);
  }
  if (apifyFbOutcome.status === 'rejected') {
    console.warn('Apify FB scrape failed:', apifyFbOutcome.reason);
  }
  if (apifyIgOutcome.status === 'rejected') {
    console.warn('Apify IG scrape failed:', apifyIgOutcome.reason);
  }
  if (apifyTtOutcome.status === 'rejected') {
    console.warn('Apify TikTok scrape failed:', apifyTtOutcome.reason);
  }

  console.info(
    `discover sources: google_events=${googleEventsRaw.length} allevents=${allEventsRaw.length} eventbrite=${eventbriteRaw.length} pinoyfitness=${pinoyFitnessRaw.length} takbo=${takboRaw.length} apify_fb=${apifyFbRaw.length} apify_ig=${apifyIgRaw.length} apify_posters=${apifyPosterCandidates.length} apify_tt=${apifyTtRaw.length} tavily_social=${tavilySocialRaw.urls.length} tavily_tickets=${tavilyTicketingRaw.urls.length} existing_db=${existingRows.length}`,
  );

  const results: ExtractedEventCandidate[] = [];
  const seenUrls = new Set<string>(existingUrls);

  const isDupOfExistingOrBatch = (
    title: string,
    startMs: number,
    endMs = startMs,
  ): boolean => {
    for (const row of existingRows) {
      const rowStartMs = Date.parse(row.start_at);
      const rowEndMs = Date.parse(row.end_at || row.start_at);
      if (
        Number.isFinite(rowStartMs) &&
        rangesOverlapWithBuffer(rowStartMs, rowEndMs, startMs, endMs) &&
        titlesFuzzyMatch(row.title, title)
      ) {
        return true;
      }
    }
    for (const item of results) {
      const itemStartMs = Date.parse(item.start_at);
      const itemEndMs = Date.parse(item.end_at || item.start_at);
      if (
        Number.isFinite(itemStartMs) &&
        rangesOverlapWithBuffer(itemStartMs, itemEndMs, startMs, endMs) &&
        titlesFuzzyMatch(item.title, title)
      ) {
        return true;
      }
    }
    return false;
  };

  // 1a. Deterministic parse of Eventbrite Davao JSON-LD events.
  let parsedEventbriteCount = 0;
  for (const eb of eventbriteRaw) {
    if (results.length >= maxEvents) break;
    const title = eb.name?.trim();
    const url = sanitizeHttpsUrl(eb.url?.trim());
    if (!title || title.length < 3 || !url || seenUrls.has(url)) continue;
    if (ACADEMIC_SPAM_TITLE_RE.test(title)) continue;

    const startAt = normalizeEventbriteIso(eb.startDate, '09:00:00');
    const endAt =
      normalizeEventbriteIso(eb.endDate, '17:00:00') ??
      (startAt
        ? new Date(Date.parse(startAt) + 4 * 3600 * 1000).toISOString()
        : null);
    if (!startAt || !endAt) continue;

    const startMs = Date.parse(startAt);
    const endMs = Date.parse(endAt);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < nowMs) {
      continue;
    }
    if (isDupOfExistingOrBatch(title, startMs, endMs)) continue;

    const venueRaw =
      eb.location?.name?.trim() ||
      eb.location?.address?.streetAddress?.trim() ||
      'Davao City';
    const localityRaw = eb.location?.address?.addressLocality?.trim();
    if (isOutsideDavaoAndSamal(venueRaw, localityRaw)) continue;
    const addrText = [
      venueRaw,
      eb.location?.address?.streetAddress ?? '',
      localityRaw ?? '',
    ].join(' ');
    const matchedVenue = matchDavaoVenue(venueRaw);
    const geocoded = matchedVenue ? null : await geocodeDavaoVenue(venueRaw);

    seenUrls.add(url);
    parsedEventbriteCount += 1;
    results.push({
      title: title.slice(0, 120),
      description: cleanPlainFallbackDescription(eb.description),
      category: inferCategoryFromText(`${title} ${eb.description ?? ''}`),
      area: matchedVenue ? matchedVenue.area : inferAreaFromText(addrText),
      venue_name: venueRaw.slice(0, 120),
      lat: matchedVenue ? matchedVenue.lat : (geocoded?.lat ?? null),
      lng: matchedVenue ? matchedVenue.lng : (geocoded?.lng ?? null),
      start_at: startAt,
      end_at: endAt,
      entry_fee: 'See link',
      source_url: url,
      is_davao: true,
      confidence: 'high',
      verified_on_web: true,
      thumbnail_url: sanitizeHttpsUrl(eb.image?.trim()),
    });
  }

  // 1b. Deterministic parse of ALL SerpApi google_events (immune to LLM array truncation).
  let parsedGoogleCount = 0;
  let skippedLink = 0;
  let skippedDate = 0;
  let skippedPast = 0;
  let skippedDup = 0;
  let sampleUnparsedDate = '';
  for (const ev of googleEventsRaw) {
    if (results.length >= maxEvents) break;
    const title = ev.title?.trim();
    if (!title || title.length < 3) continue;
    if (ACADEMIC_SPAM_TITLE_RE.test(title)) continue;

    const bestLink = pickGoogleEventLink(ev, title);
    if (seenUrls.has(bestLink)) {
      skippedLink += 1;
      continue;
    }

    const dates = parseGoogleEventDates(
      ev.date?.when ?? '',
      ev.date?.start_date ?? '',
      todayIso,
    );
    if (!dates) {
      skippedDate += 1;
      if (!sampleUnparsedDate) {
        sampleUnparsedDate = `${ev.date?.when ?? ''} | ${ev.date?.start_date ?? ''}`;
      }
      continue;
    }

    const startMs = Date.parse(dates.start_at);
    const endMs = Date.parse(dates.end_at);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < nowMs) {
      skippedPast += 1;
      continue;
    }
    if (isDupOfExistingOrBatch(title, startMs, endMs)) {
      skippedDup += 1;
      continue;
    }

    const venueRaw =
      ev.venue?.name?.trim() || ev.address?.[0]?.trim() || 'Davao City';
    const addressText = [venueRaw, ...(ev.address ?? [])].join(' ');
    const matchedVenue = matchDavaoVenue(venueRaw);
    const geocoded = matchedVenue ? null : await geocodeDavaoVenue(venueRaw);
    const thumb = sanitizeHttpsUrl(ev.image?.trim() || ev.thumbnail?.trim());

    seenUrls.add(bestLink);
    parsedGoogleCount += 1;
    results.push({
      title: title.slice(0, 120),
      description: cleanPlainFallbackDescription(ev.description),
      category: inferCategoryFromText(`${title} ${ev.description ?? ''}`),
      area: matchedVenue ? matchedVenue.area : inferAreaFromText(addressText),
      venue_name: venueRaw.slice(0, 120),
      lat: matchedVenue ? matchedVenue.lat : (geocoded?.lat ?? null),
      lng: matchedVenue ? matchedVenue.lng : (geocoded?.lng ?? null),
      start_at: dates.start_at,
      end_at: dates.end_at,
      entry_fee: 'See link',
      source_url: bestLink,
      is_davao: true,
      confidence: 'high',
      verified_on_web: true,
      thumbnail_url: thumb,
    });
  }

  // 2. Polish descriptions & categories in 1 lightweight Gemini call (non-fatal if skipped/truncated).
  if (results.length > 0) {
    try {
      const polishInput = results.map((r, idx) => ({
        idx,
        title: r.title,
        venue: r.venue_name,
        raw_description: r.description ?? '',
      }));
      const polishPrompt = [
        `For each event below, return its exact idx, is_davao (true ONLY if the venue is in Davao City or Island Garden City of Samal; false for other cities/municipalities like Santo Tomas, Tagum, Panabo, Digos, Cebu, Manila, etc.), best category, and a clean 1–2 sentence plain-text description (<=350 chars) following all humanizer rules (no hype words, no em-dashes, no emojis, no markdown, no invented details). Never write a scope-refusal message inside description—set is_davao to false instead. Return an entry for every idx.`,
        JSON.stringify(polishInput),
      ].join('\n\n');

      const polished = await callGeminiApi({
        apiKey: params.apiKey,
        model,
        systemInstruction: buildSystemInstruction(todayIso),
        parts: [{ text: polishPrompt }],
        responseSchema: POLISH_BATCH_SCHEMA,
        useGoogleSearch: false,
      });
      const parsedPolish = JSON.parse(stripJsonFences(polished.text)) as {
        items?: Array<{
          idx?: number;
          is_davao?: boolean;
          category?: string;
          description?: string;
        }>;
      };
      const droppedIndices = new Set<number>();
      for (const p of parsedPolish.items ?? []) {
        if (
          typeof p.idx === 'number' &&
          p.idx >= 0 &&
          p.idx < results.length
        ) {
          const target = results[p.idx];
          const desc = p.description?.trim() ?? '';
          if (p.is_davao === false || REFUSAL_DESC_RE.test(desc)) {
            droppedIndices.add(p.idx);
            continue;
          }
          if (desc) {
            target.description = desc.slice(0, 400);
          }
          if (
            p.category &&
            (CATEGORIES as readonly string[]).includes(p.category)
          ) {
            target.category = p.category as IngestCategory;
          }
        }
      }
      if (droppedIndices.size > 0) {
        const kept = results.filter((_, idx) => !droppedIndices.has(idx));
        results.length = 0;
        results.push(...kept);
      }
    } catch (polishErr) {
      console.warn(
        'discover polish step failed (keeping deterministic items):',
        polishErr,
      );
    }
  }

  // 3. Extract additional upcoming events from PinoyFitness, Takbo.ph, Apify FB, AllEvents, and Tavily.
  let extraExtractedCount = 0;
  if (results.length < maxEvents) {
    const extraSections: string[] = [];
    const extraThumbByUrl = new Map<string, string>();

    const freshDirectFeeds = [
      ...pinoyFitnessRaw,
      ...takboRaw,
      ...apifyFbRaw,
      ...apifyIgRaw,
      ...apifyTtRaw,
    ].filter((item) => item.url && !seenUrls.has(item.url));

    for (const item of freshDirectFeeds) {
      if (item.thumbnail) extraThumbByUrl.set(item.url, item.thumbnail);
    }
    if (freshDirectFeeds.length > 0) {
      extraSections.push(
        `Direct Scraped Feeds (PinoyFitness, Takbo.ph, Davao FB/IG/TikTok):\n${JSON.stringify(
          freshDirectFeeds.slice(0, 28).map((f) => ({
            source: f.source,
            title: f.title,
            url: f.url,
            date_hint: f.date_hint ?? '',
            snippet: f.snippet,
          })),
        )}`,
      );
    }

    const freshAllEvents = allEventsRaw
      .map((r) => {
        const link = r.link?.trim() ?? '';
        const thumb = r.thumbnail?.trim() ?? '';
        if (link && thumb) extraThumbByUrl.set(link, thumb);
        return {
          title: r.title ?? '',
          url: link,
          date_hint: r.date ?? '',
          snippet: (r.snippet ?? '').slice(0, 280),
        };
      })
      .filter((r) => r.title && r.url && !seenUrls.has(r.url))
      .slice(0, 15);

    if (freshAllEvents.length > 0) {
      extraSections.push(
        `AllEvents Davao Results JSON:\n${JSON.stringify(freshAllEvents)}`,
      );
    }
    if (tavilyTicketingRaw.urls.length > 0 && tavilyTicketingRaw.contextText) {
      extraSections.push(
        `Ticketing Sites Search Results:\n${tavilyTicketingRaw.contextText}`,
      );
    }
    if (tavilySocialRaw.urls.length > 0 && tavilySocialRaw.contextText) {
      extraSections.push(
        `Social Search Results:\n${tavilySocialRaw.contextText}`,
      );
    }

    if (extraSections.length > 0) {
      try {
        const remaining = maxEvents - results.length;
        const extraPrompt = [
          `Extract up to ${remaining} distinct upcoming public events in Davao City or Samal (IGaCoS) ending on or after ${todayIso} using ONLY the scraped feeds and search results below.`,
          `Rules:`,
          `- Skip past events, nationwide virtual-only runs without a physical Davao/Samal race venue, gear/shoe articles, academic conferences, or items without a real upcoming date.`,
          `- For multi-city events (such as 7-Eleven Run), include ONLY if Davao City or Samal is explicitly confirmed as a physical venue.`,
          `- If a month/day has no year, infer the next upcoming occurrence on or after ${todayIso} (Jan-Nov after Dec ${year} are in ${nextYear}).`,
          `- If only a date is given, use 09:00:00+08:00 to 17:00:00+08:00; if only start time is given, add 3 hours for end_at.`,
          `- Extract exact lowest entry_fee when stated (for example "1,200 PHP" or "Free"); otherwise use "Paid" or "See link".`,
          `- Keep each item's exact event URL as source_url and write a clean humanized description.`,
          '',
          extraSections.join('\n\n'),
        ].join('\n');

        const extraRes = await callGeminiApi({
          apiKey: params.apiKey,
          model,
          systemInstruction: buildSystemInstruction(todayIso),
          parts: [{ text: extraPrompt }],
          responseSchema: DISCOVERY_RESPONSE_SCHEMA,
          useGoogleSearch: false,
        });
        const extraParsed = GeminiDiscoveryResponseSchema.safeParse(
          JSON.parse(stripJsonFences(extraRes.text)),
        );
        if (extraParsed.success) {
          for (const item of extraParsed.data.events) {
            if (results.length >= maxEvents) break;
            if (
              !item.is_davao ||
              ACADEMIC_SPAM_TITLE_RE.test(item.title) ||
              isOutsideDavaoAndSamal(item.venue_name)
            ) {
              continue;
            }
            const startMs = Date.parse(item.start_at);
            const endMs = Date.parse(item.end_at);
            if (
              !Number.isFinite(startMs) ||
              !Number.isFinite(endMs) ||
              endMs < nowMs
            ) {
              continue;
            }
            const sourceUrl = await pickResolvedSourceUrl(
              [item.source_url],
              null,
            );
            if (
              !sourceUrl ||
              isGenericDirectoryUrl(sourceUrl) ||
              seenUrls.has(sourceUrl)
            ) {
              continue;
            }
            if (isDupOfExistingOrBatch(item.title, startMs, endMs)) continue;

            seenUrls.add(sourceUrl);
            const finalized = await finalizeCandidate(item, sourceUrl, true);
            results.push({
              ...finalized,
              thumbnail_url: extraThumbByUrl.get(sourceUrl) ?? null,
            });
            extraExtractedCount += 1;
          }
        }
      } catch (extraErr) {
        console.warn(
          'discover extra feeds/AllEvents/Tavily pass failed:',
          extraErr,
        );
      }
    }
  }

  // 4. Quota-safe batched Vision pass (max 1 Gemini call, up to 3 unseen poster-heavy FB/IG posts).
  let visionExtractedCount = 0;
  if (results.length < maxEvents && apifyPosterCandidates.length > 0) {
    const unseenPosters = apifyPosterCandidates
      .filter((p) => p.url && p.thumbnail && !seenUrls.has(p.url))
      .slice(0, 3);

    if (unseenPosters.length > 0) {
      const downloaded = await Promise.all(
        unseenPosters.map(async (p) => ({
          item: p,
          inline: p.thumbnail ? await fetchImageInlinePart(p.thumbnail) : null,
        })),
      );
      const validPosters = downloaded.filter(
        (
          d,
        ): d is {
          item: DirectScrapedFeedItem;
          inline: { mime_type: string; data: string };
        } => d.inline !== null,
      );

      if (validPosters.length > 0) {
        try {
          const posterThumbByUrl = new Map<string, string>();
          const visionParts: Array<
            | { text: string }
            | { inline_data: { mime_type: string; data: string } }
          > = [
            {
              text: [
                `Inspect the ${validPosters.length} Davao social media poster image(s) below and extract ONLY real upcoming public events in Davao City or Samal (IGaCoS) ending on or after ${todayIso}.`,
                `Rules:`,
                `- Skip retail store ads, food menu promos, greetings, memes, or posters without a concrete upcoming event date.`,
                `- If a poster shows month/day without a year, infer the next upcoming occurrence on or after ${todayIso} (Jan-Nov after Dec ${year} are in ${nextYear}).`,
                `- Use each poster's exact post_url as source_url and write a clean humanized description.`,
              ].join('\n'),
            },
          ];

          validPosters.forEach(({ item, inline }, idx) => {
            if (item.thumbnail) posterThumbByUrl.set(item.url, item.thumbnail);
            visionParts.push({
              text: `\nPoster #${idx + 1} (${item.source})\npost_url: ${item.url}\nposted_date: ${item.date_hint ?? ''}\ncaption: ${item.snippet || '(image-only post)'}`,
            });
            visionParts.push({ inline_data: inline });
          });

          const visionRes = await callGeminiApi({
            apiKey: params.apiKey,
            model,
            systemInstruction: buildSystemInstruction(todayIso),
            parts: visionParts,
            responseSchema: DISCOVERY_RESPONSE_SCHEMA,
            useGoogleSearch: false,
          });
          const visionParsed = GeminiDiscoveryResponseSchema.safeParse(
            JSON.parse(stripJsonFences(visionRes.text)),
          );
          if (visionParsed.success) {
            for (const item of visionParsed.data.events) {
              if (results.length >= maxEvents) break;
              if (
                !item.is_davao ||
                ACADEMIC_SPAM_TITLE_RE.test(item.title) ||
                isOutsideDavaoAndSamal(item.venue_name)
              ) {
                continue;
              }
              const startMs = Date.parse(item.start_at);
              const endMs = Date.parse(item.end_at);
              if (
                !Number.isFinite(startMs) ||
                !Number.isFinite(endMs) ||
                endMs < nowMs
              ) {
                continue;
              }
              const sourceUrl = await pickResolvedSourceUrl(
                [item.source_url],
                null,
              );
              if (!sourceUrl || seenUrls.has(sourceUrl)) continue;
              if (isDupOfExistingOrBatch(item.title, startMs, endMs)) continue;

              seenUrls.add(sourceUrl);
              const finalized = await finalizeCandidate(item, sourceUrl, false);
              results.push({
                ...finalized,
                thumbnail_url: posterThumbByUrl.get(sourceUrl) ?? null,
              });
              visionExtractedCount += 1;
            }
          }
        } catch (visionErr) {
          console.warn('discover social poster vision pass failed:', visionErr);
        }
      }
    }
  }

  console.info(
    `discover eventbrite=${parsedEventbriteCount} deterministic_google=${parsedGoogleCount} extra_feeds=${extraExtractedCount} vision_posters=${visionExtractedCount} returning=${results.length} skipped_link=${skippedLink} skipped_date=${skippedDate} skipped_past=${skippedPast} skipped_dup=${skippedDup} sample_date="${sampleUnparsedDate}"`,
  );

  results.sort((a, b) => Date.parse(a.start_at) - Date.parse(b.start_at));
  return results.slice(0, maxEvents);
}

export async function findDuplicateEvent(
  admin: ReturnType<typeof createClient>,
  candidate: {
    source_url: string;
    title: string;
    start_at: string;
    end_at?: string;
  },
): Promise<{ id: number; status: string } | null> {
  const statuses = ['pending', 'published', 'rejected'];

  const { data: byUrl, error: urlErr } = await admin
    .from('events')
    .select('id, status')
    .eq('source_url', candidate.source_url)
    .in('status', statuses)
    .limit(1);

  if (urlErr) {
    throw new Error(`Duplicate check by URL failed: ${urlErr.message}`);
  }
  if (byUrl && byUrl.length > 0) {
    const row = byUrl[0] as { id: number; status: string };
    return { id: row.id, status: row.status };
  }

  const startMs = Date.parse(candidate.start_at);
  if (!Number.isFinite(startMs)) return null;
  const parsedEndMs = candidate.end_at ? Date.parse(candidate.end_at) : startMs;
  const endMs =
    Number.isFinite(parsedEndMs) && parsedEndMs >= startMs
      ? parsedEndMs
      : startMs;

  // Check [start_at, end_at] interval overlap (+-3 days buffer) so ongoing multi-week events dedupe cleanly.
  const windowMs = 3 * 24 * 60 * 60 * 1000;
  const minEndIso = new Date(startMs - windowMs).toISOString();
  const maxStartIso = new Date(endMs + windowMs).toISOString();

  const { data: nearby, error: dayErr } = await admin
    .from('events')
    .select('id, title, status')
    .gte('end_at', minEndIso)
    .lte('start_at', maxStartIso)
    .in('status', statuses)
    .limit(100);

  if (dayErr) {
    throw new Error(`Duplicate check by date failed: ${dayErr.message}`);
  }

  for (const row of (nearby ?? []) as Array<{
    id: number;
    title: string;
    status: string;
  }>) {
    if (titlesFuzzyMatch(row.title, candidate.title)) {
      return { id: row.id, status: row.status };
    }
  }

  return null;
}

const META_LOGIN_WALL_HOSTS = new Set([
  'facebook.com',
  'www.facebook.com',
  'm.facebook.com',
  'fb.com',
  'www.fb.com',
  'instagram.com',
  'www.instagram.com',
]);

function extractOgImageFromHtml(html: string, baseUrl: string): string | null {
  const patterns = [
    /<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image(?::secure_url)?["']/i,
    /<meta[^>]+name=["']twitter:image(?::src)?["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image(?::src)?["']/i,
  ];

  for (const re of patterns) {
    const match = re.exec(html);
    const raw = match?.[1]?.trim().replaceAll('&amp;', '&');
    if (!raw) continue;
    try {
      const resolved = new URL(raw, baseUrl).toString();
      if (!isPublicHttpsHost(resolved)) continue;
      if (/(favicon|site-logo|default[-_]?og|avatar|sprite)/i.test(resolved)) {
        continue;
      }
      return resolved;
    } catch {
      continue;
    }
  }

  return null;
}

async function downloadAndUploadImageUrl(
  admin: ReturnType<typeof createClient>,
  imageUrl: string,
  title: string,
  minBytes: number,
): Promise<string | null> {
  const fetched = await safeFetchPublicHttps(imageUrl, {
    headers: { Accept: 'image/webp,image/jpeg,image/png,*/*' },
    signal: AbortSignal.timeout(8_000),
  });
  if (!fetched || !fetched.res.ok) return null;

  const rawMime = fetched.res.headers
    .get('content-type')
    ?.split(';')[0]
    ?.trim()
    .toLowerCase();
  if (!rawMime || !ALLOWED_MIMES[rawMime]) {
    await fetched.res.body?.cancel();
    return null;
  }

  const bytes = await readResponseBytesCapped(fetched.res, MAX_POSTER_BYTES);
  if (
    !bytes ||
    bytes.byteLength < minBytes ||
    !matchesImageMagicBytes(bytes, rawMime)
  ) {
    return null;
  }

  const uploaded = await uploadPosterBytes(
    admin,
    makeSlug(title),
    bytes,
    rawMime,
  );
  return uploaded.publicUrl;
}

export async function tryFetchAndUploadPoster(
  admin: ReturnType<typeof createClient>,
  sourceUrl: string,
  title: string,
  preferredImageUrl?: string | null,
): Promise<string | null> {
  if (preferredImageUrl) {
    try {
      const fromPreferred = await downloadAndUploadImageUrl(
        admin,
        preferredImageUrl,
        title,
        3 * 1024,
      );
      if (fromPreferred) return fromPreferred;
    } catch {
      // Fall through to og:image extraction below.
    }
  }

  if (!isPublicHttpsHost(sourceUrl)) return null;

  try {
    const host = new URL(sourceUrl).hostname.toLowerCase();
    // Skip Meta login walls (datacenter fetches return generic logos or login redirects).
    if (META_LOGIN_WALL_HOSTS.has(host)) return null;

    const fetched = await safeFetchPublicHttps(sourceUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; LaagDVO-Bot/1.0; +https://laagdvo.com)',
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: AbortSignal.timeout(5_000),
    });
    if (!fetched || !fetched.res.ok) return null;
    const ct = fetched.res.headers.get('content-type')?.toLowerCase() ?? '';
    if (!ct.includes('text/html') && !ct.includes('application/xhtml')) {
      await fetched.res.body?.cancel();
      return null;
    }

    const htmlBytes = await readResponseBytesCapped(fetched.res, 200_000);
    if (!htmlBytes) return null;
    const html = new TextDecoder().decode(htmlBytes);
    const imageUrl = extractOgImageFromHtml(html, fetched.finalUrl || sourceUrl);
    if (!imageUrl) return null;

    return await downloadAndUploadImageUrl(admin, imageUrl, title, 8 * 1024);
  } catch {
    return null;
  }
}

export async function uploadPosterBytes(
  admin: ReturnType<typeof createClient>,
  slug: string,
  bytes: Uint8Array,
  mime: string,
): Promise<{ publicUrl: string; path: string }> {
  const ext = ALLOWED_MIMES[mime];
  if (!ext) {
    throw new Error('Poster must be image/webp, image/jpeg, or image/png.');
  }
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_POSTER_BYTES) {
    throw new Error('Poster must be under 2 MB.');
  }
  if (!matchesImageMagicBytes(bytes, mime)) {
    throw new Error('Poster bytes do not match declared image format.');
  }

  const path = `${slug}.${ext}`;
  const { error } = await admin.storage.from('posters').upload(path, bytes, {
    contentType: mime,
    upsert: false,
  });

  if (error) {
    throw new Error(`Poster upload failed: ${error.message}`);
  }

  const { data } = admin.storage.from('posters').getPublicUrl(path);
  return { publicUrl: data.publicUrl, path };
}

export async function removePosterByUrl(
  admin: ReturnType<typeof createClient>,
  posterUrl: string | null,
): Promise<void> {
  if (!posterUrl) return;
  const marker = '/storage/v1/object/public/posters/';
  const idx = posterUrl.indexOf(marker);
  if (idx === -1) return;

  const rawPath = posterUrl.slice(idx + marker.length).split('?')[0];
  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(rawPath).trim();
  } catch {
    return;
  }

  if (!decodedPath || decodedPath.includes('..')) return;
  try {
    await admin.storage.from('posters').remove([decodedPath]);
  } catch {
    // Best-effort storage cleanup
  }
}

export async function insertPendingEvent(
  admin: ReturnType<typeof createClient>,
  candidate: ExtractedEventCandidate,
  posterUrl: string | null,
): Promise<{ id: number; slug: string }> {
  const slug = makeSlug(candidate.title);

  const { data, error } = await admin
    .from('events')
    .insert({
      slug,
      title: candidate.title,
      description: candidate.description,
      category: candidate.category,
      area: candidate.area,
      venue_name: candidate.venue_name,
      lat: candidate.lat,
      lng: candidate.lng,
      start_at: candidate.start_at,
      end_at: candidate.end_at,
      is_recurring: false,
      recurrence_days: null,
      entry_fee: candidate.entry_fee,
      poster_url: posterUrl,
      source_url: candidate.source_url,
      is_davao: true,
      status: 'pending',
    })
    .select('id, slug')
    .single();

  if (error || !data) {
    throw new Error(
      `Failed to insert pending event: ${error?.message ?? 'no row returned'}`,
    );
  }

  const row = data as { id: number; slug: string };
  return { id: row.id, slug: row.slug };
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function formatManilaRange(startIso: string, endIso: string): string {
  const startDate = new Date(startIso);
  const endDate = new Date(endIso);
  if (!Number.isFinite(startDate.getTime())) return startIso;

  const dateFmt = new Intl.DateTimeFormat('en-PH', {
    timeZone: 'Asia/Manila',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const timeFmt = new Intl.DateTimeFormat('en-PH', {
    timeZone: 'Asia/Manila',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });

  const startKey = manilaDateKey(startIso);
  const endKey = manilaDateKey(endIso);

  if (!Number.isFinite(endDate.getTime()) || startIso === endIso) {
    return `${dateFmt.format(startDate)} · ${timeFmt.format(startDate)} PHT`;
  }

  if (startKey && startKey === endKey) {
    return `${dateFmt.format(startDate)} · ${timeFmt.format(startDate)} - ${timeFmt.format(endDate)} PHT`;
  }

  return `${dateFmt.format(startDate)}, ${timeFmt.format(startDate)} - ${dateFmt.format(endDate)}, ${timeFmt.format(endDate)} PHT`;
}

export function formatTelegramPreview(
  event: {
    id: number;
    title: string;
    description: string | null;
    category: string;
    area: string;
    venue_name: string;
    lat: number | null;
    lng: number | null;
    start_at: string;
    end_at: string;
    entry_fee: string;
    source_url: string;
    poster_url?: string | null;
  },
  meta: {
    confidence?: string;
    verifiedOnWeb?: boolean;
    sourceLabel: string;
  },
): string {
  const areaLabel =
    AREA_LABELS[event.area as IngestArea] ?? event.area;
  const pinStatus =
    event.lat !== null && event.lng !== null
      ? 'Pinned'
      : 'Unpinned (set pin in Admin)';

  const badges: string[] = [meta.sourceLabel];
  if (meta.verifiedOnWeb === true) badges.push('Web-verified');
  if (meta.verifiedOnWeb === false) badges.push('Poster-only');
  if (meta.confidence) badges.push(`Confidence: ${meta.confidence}`);

  const lines: string[] = [
    `<b>${escapeHtml(event.title)}</b>`,
    `<i>${escapeHtml(badges.join(' · '))}</i>`,
    '',
    `<b>When:</b> ${escapeHtml(formatManilaRange(event.start_at, event.end_at))}`,
    `<b>Where:</b> ${escapeHtml(event.venue_name)} (${escapeHtml(areaLabel)})`,
    `<b>Map:</b> ${escapeHtml(pinStatus)}`,
    `<b>Category:</b> ${escapeHtml(event.category)} · <b>Fee:</b> ${escapeHtml(event.entry_fee)}`,
    `<b>Source:</b> <a href="${escapeHtml(event.source_url)}">${escapeHtml(event.source_url)}</a>`,
    `<b>Event ID:</b> #ev:${event.id}`,
  ];

  if (event.description) {
    lines.push('', `<b>About:</b> ${escapeHtml(event.description)}`);
  }

  if (event.poster_url) {
    lines.push('<b>Poster:</b> Attached');
  } else {
    lines.push('', 'Reply to this message with a poster photo to attach it.');
  }

  return lines.join('\n');
}

export function buildApprovalKeyboard(
  eventId: number,
  siteUrl?: string,
): {
  inline_keyboard: Array<
    Array<{ text: string; callback_data?: string; url?: string }>
  >;
} {
  const row1: Array<{ text: string; callback_data?: string; url?: string }> = [
    { text: '✅ Publish', callback_data: `ev:${eventId}:pub` },
    { text: '🕒 Keep Pending', callback_data: `ev:${eventId}:pen` },
  ];
  const row2: Array<{ text: string; callback_data?: string; url?: string }> = [
    { text: '❌ Reject', callback_data: `ev:${eventId}:rej` },
  ];

  const trimmedSite = siteUrl?.trim();
  if (trimmedSite) {
    row2.push({
      text: '✏️ Edit in Admin',
      url: `${trimmedSite.replace(/\/$/, '')}/admin`,
    });
  }

  return { inline_keyboard: [row1, row2] };
}

export async function sendTelegramMessage(
  botToken: string,
  chatId: number | string,
  text: string,
  replyMarkup?: unknown,
  posterUrl?: string | null,
): Promise<{ message_id: number }> {
  const trimmedPoster = posterUrl?.trim();
  const plainLen = text.replace(/<[^>]+>/g, '').length;

  if (trimmedPoster && plainLen <= 1024) {
    try {
      const photoBody: Record<string, unknown> = {
        chat_id: chatId,
        photo: trimmedPoster,
        caption: text,
        parse_mode: 'HTML',
      };
      if (replyMarkup !== undefined) {
        photoBody.reply_markup = replyMarkup;
      }

      const photoRes = await fetch(
        `https://api.telegram.org/bot${botToken}/sendPhoto`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(photoBody),
          signal: AbortSignal.timeout(15_000),
        },
      );
      const photoData = (await photoRes.json()) as {
        ok?: boolean;
        description?: string;
        result?: { message_id?: number };
      };
      if (
        photoRes.ok &&
        photoData.ok &&
        typeof photoData.result?.message_id === 'number'
      ) {
        return { message_id: photoData.result.message_id };
      }
      console.warn(
        'Telegram sendPhoto fallback to sendMessage:',
        photoData.description ?? `HTTP ${photoRes.status}`,
      );
    } catch (err) {
      console.warn('Telegram sendPhoto fallback to sendMessage:', err);
    }
  }

  const endpoint = `https://api.telegram.org/bot${botToken}/sendMessage`;
  const body: Record<string, unknown> = {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
  };
  if (replyMarkup !== undefined) {
    body.reply_markup = replyMarkup;
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });

  const data = (await res.json()) as {
    ok?: boolean;
    description?: string;
    result?: { message_id?: number };
  };

  if (!res.ok || !data.ok || typeof data.result?.message_id !== 'number') {
    throw new Error(
      `Telegram sendMessage failed: ${data.description ?? `HTTP ${res.status}`}`,
    );
  }

  return { message_id: data.result.message_id };
}
