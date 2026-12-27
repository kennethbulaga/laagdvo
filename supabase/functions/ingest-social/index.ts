import { z } from 'npm:zod@4.3.6';
import {
  buildApprovalKeyboard,
  createAdminClient,
  extractEventWithGemini,
  findDuplicateEvent,
  formatTelegramPreview,
  insertPendingEvent,
  makeSlug,
  matchesImageMagicBytes,
  readJsonBodyCapped,
  removePosterByUrl,
  sendTelegramMessage,
  timingSafeEqual,
  uploadPosterBytes,
} from '../_shared/ingest.ts';

const MAX_IMAGE_BASE64_LEN = 2_800_000; // ~2 MB decoded
const MAX_REQUEST_BODY_BYTES = 3_200_000;

const SocialPostSchema = z.object({
  platform: z.enum(['facebook', 'instagram', 'tiktok']),
  account_name: z.string().trim().min(1).max(120),
  post_url: z.string().trim().url().startsWith('https://').max(600),
  caption: z.string().trim().max(4000).default(''),
  image_base64: z.string().max(MAX_IMAGE_BASE64_LEN).optional(),
  image_mime: z
    .enum(['image/jpeg', 'image/png', 'image/webp'])
    .optional(),
});

const PLATFORM_LABELS: Record<'facebook' | 'instagram' | 'tiktok', string> = {
  facebook: 'Facebook',
  instagram: 'Instagram',
  tiktok: 'TikTok',
};

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function extractBearerToken(header: string | null): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

function decodeBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const cronSecret = Deno.env.get('CRON_SECRET');
  const geminiApiKey = Deno.env.get('GEMINI_API_KEY');
  const telegramBotToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
  const adminChatId = Deno.env.get('ADMIN_TELEGRAM_CHAT_ID');
  const siteUrl = Deno.env.get('LAAGDVO_SITE_URL') ?? undefined;

  if (!cronSecret || !geminiApiKey || !telegramBotToken || !adminChatId) {
    return jsonResponse({ error: 'Server ingest config incomplete' }, 500);
  }

  const providedToken = extractBearerToken(req.headers.get('authorization'));
  if (!providedToken || !timingSafeEqual(providedToken, cronSecret)) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  const bodyResult = await readJsonBodyCapped(req, MAX_REQUEST_BODY_BYTES);
  if (!bodyResult.ok) {
    return jsonResponse({ error: bodyResult.error }, bodyResult.status);
  }
  const rawBody = bodyResult.data;

  const parsed = SocialPostSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      {
        error: 'Validation failed',
        detail: parsed.error.issues[0]?.message ?? 'Invalid payload',
      },
      400,
    );
  }

  const payload = parsed.data;
  if (!payload.caption && !payload.image_base64) {
    return jsonResponse(
      { error: 'Provide caption or image_base64' },
      400,
    );
  }

  try {
    const admin = createAdminClient();

    // Fast URL dedupe before spending Gemini quota.
    const { data: urlMatch } = await admin
      .from('events')
      .select('id, status')
      .eq('source_url', payload.post_url)
      .limit(1);

    if (urlMatch && urlMatch.length > 0) {
      return jsonResponse(
        {
          ok: true,
          status: 'duplicate',
          existingId: urlMatch[0].id,
        },
        200,
      );
    }

    let imageBytes: Uint8Array | undefined;
    let imageMime: 'image/jpeg' | 'image/png' | 'image/webp' | undefined;
    if (payload.image_base64) {
      try {
        imageBytes = decodeBase64(payload.image_base64);
        imageMime = payload.image_mime ?? 'image/jpeg';
      } catch {
        return jsonResponse({ error: 'Invalid image_base64 encoding' }, 400);
      }
      if (!matchesImageMagicBytes(imageBytes, imageMime)) {
        return jsonResponse(
          { error: 'Image bytes do not match declared image_mime' },
          400,
        );
      }
    }

    const platformLabel = PLATFORM_LABELS[payload.platform];
    const queryText = [
      `Platform: ${platformLabel}`,
      `Account: ${payload.account_name}`,
      payload.caption ? `Caption:\n${payload.caption}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const extracted = await extractEventWithGemini({
      apiKey: geminiApiKey,
      queryText,
      imageBytes,
      imageMime,
      sourceUrlHint: payload.post_url,
      skipWebSearch: true,
    });

    if (!extracted.ok) {
      return jsonResponse(
        {
          ok: true,
          status: extracted.reason,
          message: extracted.message,
        },
        200,
      );
    }

    const dup = await findDuplicateEvent(admin, extracted.candidate);
    if (dup) {
      return jsonResponse(
        {
          ok: true,
          status: 'duplicate',
          existingId: dup.id,
        },
        200,
      );
    }

    let posterUrl: string | null = null;
    if (imageBytes && imageMime) {
      try {
        const uploaded = await uploadPosterBytes(
          admin,
          makeSlug(extracted.candidate.title),
          imageBytes,
          imageMime,
        );
        posterUrl = uploaded.publicUrl;
      } catch (uploadErr) {
        // Non-fatal: queue the event without poster if image exceeds limits.
        console.warn('ingest-social poster upload skipped:', uploadErr);
      }
    }

    let row: { id: number; slug: string };
    try {
      row = await insertPendingEvent(admin, extracted.candidate, posterUrl);
    } catch (insertErr) {
      await removePosterByUrl(admin, posterUrl);
      throw insertErr;
    }

    const preview = formatTelegramPreview(
      {
        id: row.id,
        ...extracted.candidate,
        poster_url: posterUrl,
      },
      {
        confidence: extracted.candidate.confidence,
        verifiedOnWeb: false,
        sourceLabel: `${platformLabel} · ${payload.account_name}`,
      },
    );

    await sendTelegramMessage(
      telegramBotToken,
      adminChatId,
      preview,
      buildApprovalKeyboard(row.id, siteUrl),
      posterUrl,
    );

    return jsonResponse(
      {
        ok: true,
        status: 'queued',
        id: row.id,
        title: extracted.candidate.title,
      },
      200,
    );
  } catch (err) {
    console.error('ingest-social error:', err);
    return jsonResponse({ ok: false, error: 'Social ingest failed' }, 500);
  }
});
