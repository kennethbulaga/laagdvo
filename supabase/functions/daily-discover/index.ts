import {
  buildApprovalKeyboard,
  createAdminClient,
  discoverDavaoEventsWithGemini,
  findDuplicateEvent,
  formatTelegramPreview,
  insertPendingEvent,
  removePosterByUrl,
  sendTelegramMessage,
  timingSafeEqual,
  tryFetchAndUploadPoster,
} from '../_shared/ingest.ts';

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
    return jsonResponse({ error: 'Server discovery config incomplete' }, 500);
  }

  const providedToken = extractBearerToken(req.headers.get('authorization'));
  if (!providedToken || !timingSafeEqual(providedToken, cronSecret)) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  try {
    const admin = createAdminClient();
    const candidates = await discoverDavaoEventsWithGemini({
      apiKey: geminiApiKey,
      maxEvents: 15,
    });

    let inserted = 0;
    let skippedDuplicates = 0;

    for (const candidate of candidates) {
      const duplicate = await findDuplicateEvent(admin, candidate);
      if (duplicate) {
        skippedDuplicates += 1;
        continue;
      }

      const autoPosterUrl = await tryFetchAndUploadPoster(
        admin,
        candidate.source_url,
        candidate.title,
        candidate.thumbnail_url,
      );
      let row: { id: number; slug: string };
      try {
        row = await insertPendingEvent(admin, candidate, autoPosterUrl);
      } catch (insertErr) {
        await removePosterByUrl(admin, autoPosterUrl);
        throw insertErr;
      }
      const preview = formatTelegramPreview(
        {
          id: row.id,
          ...candidate,
          poster_url: autoPosterUrl,
        },
        {
          confidence: candidate.confidence,
          verifiedOnWeb: candidate.verified_on_web,
          sourceLabel: 'Daily Discover',
        },
      );

      await sendTelegramMessage(
        telegramBotToken,
        adminChatId,
        preview,
        buildApprovalKeyboard(row.id, siteUrl),
        autoPosterUrl,
      );
      inserted += 1;
    }

    return jsonResponse(
      {
        ok: true,
        discovered: candidates.length,
        inserted,
        skippedDuplicates,
      },
      200,
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Daily discovery run failed';
    console.error('daily-discover error:', err);
    return jsonResponse({ ok: false, error: message }, 500);
  }
});
