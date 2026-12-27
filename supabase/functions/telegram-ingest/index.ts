import { Bot, type Context, webhookCallback } from 'npm:grammy';
import {
  buildApprovalKeyboard,
  createAdminClient,
  discoverDavaoEventsWithGemini,
  extractEventWithGemini,
  findDuplicateEvent,
  formatTelegramPreview,
  insertPendingEvent,
  makeSlug,
  readResponseBytesCapped,
  removePosterByUrl,
  timingSafeEqual,
  tryFetchAndUploadPoster,
  uploadPosterBytes,
} from '../_shared/ingest.ts';

interface TelegramFileResponse {
  ok?: boolean;
  description?: string;
  result?: { file_path?: string };
}

interface EventLookupRow {
  id: number;
  slug: string;
  title: string;
  poster_url: string | null;
}

declare const EdgeRuntime:
  | { waitUntil: (promise: Promise<unknown>) => void }
  | undefined;

function scheduleBackground(task: Promise<unknown>): void {
  if (typeof EdgeRuntime !== 'undefined' && EdgeRuntime?.waitUntil) {
    EdgeRuntime.waitUntil(task);
  }
}

const MAX_TELEGRAM_FILE_BYTES = 2 * 1024 * 1024;

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function extractFirstHttpsUrl(text: string | undefined): string | undefined {
  if (!text) return undefined;
  const match = /https:\/\/[^\s<>()]+/i.exec(text);
  if (!match) return undefined;
  return match[0].replace(/[.,;!?]+$/, '');
}

function parseEventIdFromReply(text: string | undefined): number | null {
  if (!text) return null;
  const match = /#ev:(\d+)/.exec(text);
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function inferImageMime(filePath: string, contentType: string | null): string {
  const normalizedCt = contentType?.split(';')[0]?.trim().toLowerCase();
  if (
    normalizedCt === 'image/webp' ||
    normalizedCt === 'image/jpeg' ||
    normalizedCt === 'image/png'
  ) {
    return normalizedCt;
  }
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

async function downloadTelegramPhoto(
  botToken: string,
  fileId: string,
): Promise<{ bytes: Uint8Array; mime: string }> {
  const infoRes = await fetch(
    `https://api.telegram.org/bot${botToken}/getFile?file_id=${encodeURIComponent(fileId)}`,
    { signal: AbortSignal.timeout(15_000) },
  );
  const info = (await infoRes.json()) as TelegramFileResponse;
  const filePath = info.result?.file_path;
  if (!infoRes.ok || !info.ok || !filePath) {
    throw new Error(
      `Telegram getFile failed: ${info.description ?? `HTTP ${infoRes.status}`}`,
    );
  }

  const fileRes = await fetch(
    `https://api.telegram.org/file/bot${botToken}/${filePath}`,
    { signal: AbortSignal.timeout(20_000) },
  );
  if (!fileRes.ok) {
    throw new Error(`Telegram file download failed: HTTP ${fileRes.status}`);
  }

  const bytes = await readResponseBytesCapped(fileRes, MAX_TELEGRAM_FILE_BYTES);
  if (!bytes || bytes.byteLength === 0) {
    throw new Error('Poster photo must be under 2 MB.');
  }

  return {
    bytes,
    mime: inferImageMime(filePath, fileRes.headers.get('content-type')),
  };
}

async function finalizeCardMessage(
  ctx: Context,
  footerHtml: string,
): Promise<void> {
  const msg = ctx.callbackQuery?.message;
  const originalText = msg?.text;
  if (originalText) {
    await ctx.editMessageText(`${escapeHtml(originalText)}\n\n${footerHtml}`, {
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      reply_markup: { inline_keyboard: [] },
    });
    return;
  }

  const originalCaption = msg?.caption;
  if (originalCaption) {
    const plainFooterLen = footerHtml.replace(/<[^>]+>/g, '').length;
    const maxBase = Math.max(0, 1020 - plainFooterLen);
    const trimmed =
      originalCaption.length > maxBase
        ? `${originalCaption.slice(0, Math.max(0, maxBase - 1))}…`
        : originalCaption;
    await ctx.editMessageCaption({
      caption: `${escapeHtml(trimmed)}\n\n${footerHtml}`,
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: [] },
    });
    return;
  }

  await ctx.editMessageReplyMarkup({ reply_markup: { inline_keyboard: [] } });
}

async function replyWithPreview(
  ctx: Context,
  preview: string,
  replyMarkup: ReturnType<typeof buildApprovalKeyboard>,
  posterUrl?: string | null,
): Promise<void> {
  const trimmedPoster = posterUrl?.trim();
  const plainLen = preview.replace(/<[^>]+>/g, '').length;

  if (trimmedPoster && plainLen <= 1024) {
    try {
      await ctx.replyWithPhoto(trimmedPoster, {
        caption: preview,
        parse_mode: 'HTML',
        reply_markup: replyMarkup,
      });
      return;
    } catch (err) {
      console.warn('Telegram replyWithPhoto fallback to reply:', err);
    }
  }

  await ctx.reply(preview, {
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
    reply_markup: replyMarkup,
  });
}

function createBotHandler(config: {
  botToken: string;
  adminChatId: number;
  geminiApiKey: string;
  siteUrl?: string;
}): (req: Request) => Promise<Response> {
  const bot = new Bot(config.botToken);
  const cleanSiteUrl = config.siteUrl?.trim().replace(/\/$/, '');

  // Hard-allowlist solo admin chat; ignore all other chats silently.
  bot.use(async (ctx, next) => {
    if (ctx.chat?.id !== config.adminChatId) return;
    await next();
  });

  async function runDiscover(ctx: Context): Promise<void> {
    try {
      const admin = createAdminClient();
      const candidates = await discoverDavaoEventsWithGemini({
        apiKey: config.geminiApiKey,
        maxEvents: 15,
      });

      let inserted = 0;
      let skippedDuplicates = 0;

      for (const candidate of candidates) {
        const dup = await findDuplicateEvent(admin, candidate);
        if (dup) {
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
            sourceLabel: 'Auto-Discover',
          },
        );

        await replyWithPreview(
          ctx,
          preview,
          buildApprovalKeyboard(row.id, cleanSiteUrl),
          autoPosterUrl,
        );
        inserted += 1;
      }

      if (inserted === 0) {
        const note =
          skippedDuplicates > 0
            ? `No new events (${skippedDuplicates} already in database).`
            : 'No new upcoming Davao & Samal events found right now.';
        await ctx.reply(note);
      } else {
        await ctx.reply(
          `Done: ${inserted} new queued${skippedDuplicates > 0 ? `, ${skippedDuplicates} duplicates skipped` : ''}.`,
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Auto-discovery failed.';
      await ctx.reply(`Discover error: ${msg}`);
    }
  }

  bot.command(['start', 'help'], async (ctx) => {
    await ctx.reply(
      [
        '<b>LaagDVO Ingest Bot</b>',
        '',
        '• Send a <b>poster photo</b> (optional caption or link) to extract and queue an event.',
        '• Send an <b>event name</b> (optional link) to search the web and queue it.',
        '• <b>Reply to any preview card with a poster photo</b> to attach or replace its poster.',
        '• Run /discover to search for upcoming Davao &amp; Samal events on demand.',
      ].join('\n'),
      {
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [
            [{ text: '🔍 Run Auto-Discover Now', callback_data: 'cmd:discover' }],
          ],
        },
      },
    );
  });

  bot.command('discover', async (ctx) => {
    await ctx.reply('Searching for upcoming Davao & Samal events...');
    scheduleBackground(runDiscover(ctx));
  });

  bot.callbackQuery('cmd:discover', async (ctx) => {
    await ctx.answerCallbackQuery({ text: 'Starting discovery...' });
    await ctx.reply('Searching for upcoming Davao & Samal events...');
    scheduleBackground(runDiscover(ctx));
  });

  bot.on('message:photo', async (ctx) => {
    const photos = ctx.message.photo;
    const largest = photos[photos.length - 1];
    if (!largest) return;

    const admin = createAdminClient();
    const replySource =
      ctx.message.reply_to_message?.text ??
      ctx.message.reply_to_message?.caption;
    const replyEventId = parseEventIdFromReply(replySource);

    // Case A: Reply to an existing preview card to attach or replace its poster.
    if (replyEventId !== null) {
      const { data: existingData, error: lookupErr } = await admin
        .from('events')
        .select('id, slug, title, poster_url')
        .eq('id', replyEventId)
        .single();

      if (lookupErr || !existingData) {
        await ctx.reply(`Could not find event #ev:${replyEventId}.`);
        return;
      }

      const existing = existingData as EventLookupRow;
      let uploadedUrl: string | null = null;

      try {
        const { bytes, mime } = await downloadTelegramPhoto(
          config.botToken,
          largest.file_id,
        );
        const uploaded = await uploadPosterBytes(
          admin,
          `${existing.slug}-${Date.now().toString(36)}`,
          bytes,
          mime,
        );
        uploadedUrl = uploaded.publicUrl;

        const { error: updateErr } = await admin
          .from('events')
          .update({ poster_url: uploaded.publicUrl })
          .eq('id', replyEventId);

        if (updateErr) {
          throw new Error(updateErr.message);
        }

        if (existing.poster_url) {
          await removePosterByUrl(admin, existing.poster_url);
        }

        await ctx.reply(
          `Poster attached to <b>${escapeHtml(existing.title)}</b> (#ev:${existing.id}).`,
          { parse_mode: 'HTML' },
        );
      } catch (err) {
        if (uploadedUrl) {
          await removePosterByUrl(admin, uploadedUrl);
        }
        const msg =
          err instanceof Error ? err.message : 'Failed to attach poster.';
        await ctx.reply(`Could not attach poster: ${msg}`);
      }
      return;
    }

    // Case B: New poster ingestion.
    try {
      const { bytes, mime } = await downloadTelegramPhoto(
        config.botToken,
        largest.file_id,
      );
      const caption = ctx.message.caption?.trim() ?? '';
      const sourceUrlHint = extractFirstHttpsUrl(caption);

      const extracted = await extractEventWithGemini({
        apiKey: config.geminiApiKey,
        imageBytes: bytes,
        imageMime: mime,
        queryText: caption || undefined,
        sourceUrlHint,
      });

      if (!extracted.ok) {
        await ctx.reply(`Could not add event: ${extracted.message}`);
        return;
      }

      const dup = await findDuplicateEvent(admin, extracted.candidate);
      if (dup) {
        await ctx.reply(
          `Already in database (#ev:${dup.id}, status: ${dup.status}). Skipped.`,
        );
        return;
      }

      const uploaded = await uploadPosterBytes(
        admin,
        makeSlug(extracted.candidate.title),
        bytes,
        mime,
      );

      let inserted: { id: number; slug: string };
      try {
        inserted = await insertPendingEvent(
          admin,
          extracted.candidate,
          uploaded.publicUrl,
        );
      } catch (insertErr) {
        await removePosterByUrl(admin, uploaded.publicUrl);
        throw insertErr;
      }

      const preview = formatTelegramPreview(
        {
          id: inserted.id,
          ...extracted.candidate,
          poster_url: uploaded.publicUrl,
        },
        {
          confidence: extracted.candidate.confidence,
          verifiedOnWeb: extracted.candidate.verified_on_web,
          sourceLabel: 'Poster',
        },
      );

      await replyWithPreview(
        ctx,
        preview,
        buildApprovalKeyboard(inserted.id, cleanSiteUrl),
        uploaded.publicUrl,
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to process poster.';
      await ctx.reply(`Poster ingest error: ${msg}`);
    }
  });

  bot.on('message:text', async (ctx) => {
    const text = ctx.message.text.trim();
    if (!text || text.startsWith('/')) return;

    const lower = text.toLowerCase().replace(/[!?.]+$/g, '').trim();
    const isGreeting =
      /^(hi|hey|hello|yo|sup|test|ping|ok|okay|thanks|thank you)$/.test(lower);
    if (isGreeting || (text.length < 4 && !text.includes('https://'))) {
      await ctx.reply(
        'Send a Davao/Samal event name, an event link, or a poster photo to ingest it.',
      );
      return;
    }

    try {
      const sourceUrlHint = extractFirstHttpsUrl(text);
      const extracted = await extractEventWithGemini({
        apiKey: config.geminiApiKey,
        queryText: text,
        sourceUrlHint,
      });

      if (!extracted.ok) {
        const prefix =
          extracted.reason === 'error'
            ? 'Error'
            : extracted.reason === 'past_event'
              ? 'Skipped (ended)'
              : 'Not found';
        await ctx.reply(`${prefix}: ${extracted.message}`);
        return;
      }

      const admin = createAdminClient();
      const dup = await findDuplicateEvent(admin, extracted.candidate);
      if (dup) {
        await ctx.reply(
          `Already in database (#ev:${dup.id}, status: ${dup.status}). Skipped.`,
        );
        return;
      }

      const autoPosterUrl = await tryFetchAndUploadPoster(
        admin,
        extracted.candidate.source_url,
        extracted.candidate.title,
      );
      let inserted: { id: number; slug: string };
      try {
        inserted = await insertPendingEvent(
          admin,
          extracted.candidate,
          autoPosterUrl,
        );
      } catch (insertErr) {
        await removePosterByUrl(admin, autoPosterUrl);
        throw insertErr;
      }
      const preview = formatTelegramPreview(
        {
          id: inserted.id,
          ...extracted.candidate,
          poster_url: autoPosterUrl,
        },
        {
          confidence: extracted.candidate.confidence,
          verifiedOnWeb: extracted.candidate.verified_on_web,
          sourceLabel: 'Search',
        },
      );

      await replyWithPreview(
        ctx,
        preview,
        buildApprovalKeyboard(inserted.id, cleanSiteUrl),
        autoPosterUrl,
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to search event.';
      await ctx.reply(`Search ingest error: ${msg}`);
    }
  });

  bot.callbackQuery(/^ev:(\d+):(pub|pen|rej)$/, async (ctx) => {
    const eventId = Number(ctx.match[1]);
    const action = ctx.match[2] as 'pub' | 'pen' | 'rej';
    const admin = createAdminClient();

    try {
      await ctx.answerCallbackQuery();

      if (action === 'pub') {
        const { data, error } = await admin
          .from('events')
          .update({ status: 'published' })
          .eq('id', eventId)
          .select('slug')
          .single();

        if (error || !data) {
          await ctx.reply(`Failed to publish #ev:${eventId}.`);
          return;
        }

        const slug = (data as { slug: string }).slug;
        const liveUrl = cleanSiteUrl
          ? `\n<a href="${escapeHtml(`${cleanSiteUrl}/e/${slug}`)}">${escapeHtml(`${cleanSiteUrl}/e/${slug}`)}</a>`
          : '';

        await finalizeCardMessage(ctx, `✅ <b>Published</b>${liveUrl}`);
        return;
      }

      if (action === 'pen') {
        const adminHint = cleanSiteUrl
          ? ` (<a href="${escapeHtml(`${cleanSiteUrl}/admin`)}">Open Admin</a>)`
          : '';
        await finalizeCardMessage(
          ctx,
          `🕒 <b>Saved in /admin pending queue</b>${adminHint}`,
        );
        return;
      }

      // action === 'rej': keep row as 'rejected' so daily-discover never re-pitches it.
      const { data: existingData } = await admin
        .from('events')
        .select('poster_url')
        .eq('id', eventId)
        .single();

      const posterUrl =
        (existingData as { poster_url?: string | null } | null)?.poster_url ??
        null;

      const { error: rejErr } = await admin
        .from('events')
        .update({ status: 'rejected', poster_url: null })
        .eq('id', eventId);

      if (rejErr) {
        await ctx.reply(`Failed to reject #ev:${eventId}.`);
        return;
      }

      await removePosterByUrl(admin, posterUrl);
      await finalizeCardMessage(
        ctx,
        '❌ <b>Rejected &amp; poster cleaned up</b>',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Callback action failed';
      await ctx.reply(`Action error on #ev:${eventId}: ${msg}`);
    }
  });

  bot.catch((err) => {
    console.error('telegram-ingest bot error:', err.error);
  });

  return webhookCallback(bot, 'std/http');
}

let cachedHandler: ((req: Request) => Promise<Response>) | null = null;

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const webhookSecret = Deno.env.get('TELEGRAM_WEBHOOK_SECRET');
  const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
  const adminChatIdRaw = Deno.env.get('ADMIN_TELEGRAM_CHAT_ID');
  const geminiApiKey = Deno.env.get('GEMINI_API_KEY');
  const siteUrl = Deno.env.get('LAAGDVO_SITE_URL') ?? undefined;

  if (!webhookSecret || !botToken || !adminChatIdRaw || !geminiApiKey) {
    return jsonResponse({ error: 'Server webhook config incomplete' }, 500);
  }

  const providedSecret = req.headers.get('x-telegram-bot-api-secret-token');
  if (!providedSecret || !timingSafeEqual(providedSecret, webhookSecret)) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  const adminChatId = Number(adminChatIdRaw);
  if (!Number.isSafeInteger(adminChatId)) {
    return jsonResponse({ error: 'Invalid ADMIN_TELEGRAM_CHAT_ID' }, 500);
  }

  if (!cachedHandler) {
    cachedHandler = createBotHandler({
      botToken,
      adminChatId,
      geminiApiKey,
      siteUrl,
    });
  }

  return await cachedHandler(req);
});
