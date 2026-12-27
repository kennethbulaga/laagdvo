import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';
import { chromium } from 'playwright-core';
import {
  detectBlockOrLoginWall,
  looksLikeEventPost,
  normalizePostUrl,
  parseEnvFile,
} from './helpers.mjs';

const DATA_DIR = path.join(os.homedir(), '.local', 'share', 'laagdvo-watcher');
const PROFILE_DIR = path.join(DATA_DIR, 'browser-profile');
const SEEN_PATH = path.join(DATA_DIR, 'seen.json');
const CONFIG_ENV_PATH = path.join(
  os.homedir(),
  '.config',
  'laagdvo-watcher',
  '.env',
);
const SOURCES_PATH = path.join(import.meta.dirname, 'sources.json');
const MAX_SEEN = 2000;
const MAX_POSTER_BYTES = 2 * 1024 * 1024;
const MIN_POSTER_BYTES = 3000;

function parseArgs(argv) {
  const opts = {
    login: false,
    dryRun: false,
    headed: false,
    printSystemd: false,
    platform: null,
    limit: 5,
  };
  for (const arg of argv) {
    if (arg === '--login') opts.login = true;
    else if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--headed') opts.headed = true;
    else if (arg === '--print-systemd') opts.printSystemd = true;
    else if (arg.startsWith('--platform=')) {
      opts.platform = arg.slice('--platform='.length).toLowerCase();
    } else if (arg.startsWith('--limit=')) {
      const n = Number(arg.slice('--limit='.length));
      if (Number.isInteger(n) && n >= 1 && n <= 20) opts.limit = n;
    }
  }
  return opts;
}

function loadConfigEnv() {
  const fileEnv = fs.existsSync(CONFIG_ENV_PATH)
    ? parseEnvFile(fs.readFileSync(CONFIG_ENV_PATH, 'utf8'))
    : {};
  return {
    supabaseUrl:
      process.env.LAAGDVO_SUPABASE_URL ?? fileEnv.LAAGDVO_SUPABASE_URL ?? '',
    cronSecret:
      process.env.LAAGDVO_CRON_SECRET ?? fileEnv.LAAGDVO_CRON_SECRET ?? '',
    browserPath:
      process.env.PLAYWRIGHT_BROWSER_PATH ?? fileEnv.PLAYWRIGHT_BROWSER_PATH ?? '',
  };
}

function findBrowserExecutable(configuredPath) {
  const candidates = [
    configuredPath,
    '/usr/bin/brave-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error(
    'No Chromium-based browser found. Install Brave/Chromium or set PLAYWRIGHT_BROWSER_PATH.',
  );
}

function loadSeen() {
  if (!fs.existsSync(SEEN_PATH)) return new Set();
  try {
    const arr = JSON.parse(fs.readFileSync(SEEN_PATH, 'utf8'));
    return new Set(Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

function saveSeen(seenSet) {
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  const arr = [...seenSet].slice(-MAX_SEEN);
  fs.writeFileSync(SEEN_PATH, JSON.stringify(arr, null, 2) + '\n', {
    encoding: 'utf8',
    mode: 0o600,
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomDelay(minMs = 2500, maxMs = 5000) {
  return sleep(minMs + Math.floor(Math.random() * (maxMs - minMs)));
}

function printSystemdUnits() {
  const repoDir = path.resolve(import.meta.dirname, '..', '..');
  const nodeBin = process.execPath;
  console.log(`# 1. Save your credentials once (outside the git repo):
mkdir -p ~/.config/laagdvo-watcher
cat > ~/.config/laagdvo-watcher/.env <<'EOF'
LAAGDVO_SUPABASE_URL=https://cedejxsiupldsnjtuzyq.supabase.co
LAAGDVO_CRON_SECRET=YOUR_CRON_SECRET_HERE
EOF
chmod 600 ~/.config/laagdvo-watcher/.env

# 2. Install the systemd user service + timer (runs at 09:15 and 18:15 PHT when PC is on):
mkdir -p ~/.config/systemd/user

cat > ~/.config/systemd/user/laagdvo-social.service <<EOF
[Unit]
Description=LaagDVO Local Social Watcher (FB/IG/TikTok)
After=network-online.target

[Service]
Type=oneshot
WorkingDirectory=${repoDir}
ExecStart=${nodeBin} ${repoDir}/scripts/social-watcher/watch.mjs
EOF

cat > ~/.config/systemd/user/laagdvo-social.timer <<'EOF'
[Unit]
Description=Run LaagDVO Local Social Watcher twice daily

[Timer]
OnCalendar=*-*-* 09:15,18:15:00
Persistent=true
RandomizedDelaySec=5m

[Install]
WantedBy=timers.target
EOF

systemctl --user daemon-reload
systemctl --user enable --now laagdvo-social.timer
systemctl --user list-timers laagdvo-social.timer`);
}

async function runLoginMode(executablePath) {
  fs.mkdirSync(PROFILE_DIR, { recursive: true, mode: 0o700 });
  console.log(`Opening persistent burner profile at:\n  ${PROFILE_DIR}`);
  console.log('Log into your burner Facebook, Instagram, and TikTok accounts in the browser.');
  const context = await chromium.launchPersistentContext(PROFILE_DIR, {
    executablePath,
    headless: false,
    viewport: { width: 1280, height: 860 },
  });

  const urls = [
    'https://www.facebook.com/',
    'https://www.instagram.com/',
    'https://www.tiktok.com/',
  ];
  const firstPage = context.pages()[0] ?? (await context.newPage());
  await firstPage.goto(urls[0], { waitUntil: 'domcontentloaded' }).catch(() => {});
  for (const u of urls.slice(1)) {
    const p = await context.newPage();
    await p.goto(u, { waitUntil: 'domcontentloaded' }).catch(() => {});
  }

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  await rl.question('\nPress Enter here after finishing sign-in to save session and close...');
  rl.close();
  await context.close();
  console.log('Session saved.');
}

async function extractFacebookPosts(page, limit) {
  await page.waitForTimeout(3000);
  for (let i = 0; i < 2; i += 1) {
    await page.mouse.wheel(0, 1400);
    await page.waitForTimeout(1500);
  }

  return page.evaluate((maxItems) => {
    const results = [];
    const articles = Array.from(document.querySelectorAll('[role="article"]'));
    for (const el of articles) {
      if (results.length >= maxItems) break;
      const linkEl = el.querySelector(
        'a[href*="/posts/"], a[href*="/events/"], a[href*="/photos/"], a[href*="permalink.php"], a[href*="/reel/"], a[href*="/videos/"]',
      );
      if (!linkEl) continue;
      const href = linkEl.getAttribute('href');
      if (!href) continue;
      const absUrl = href.startsWith('http')
        ? href
        : `https://www.facebook.com${href.startsWith('/') ? '' : '/'}${href}`;

      const msgEls = Array.from(
        el.querySelectorAll('[data-ad-preview="message"], [dir="auto"]'),
      );
      const seenText = new Set();
      const parts = [];
      for (const m of msgEls) {
        const t = (m.textContent ?? '').trim();
        if (t.length >= 12 && !seenText.has(t)) {
          seenText.add(t);
          parts.push(t);
        }
      }
      const caption = parts.join('\n').slice(0, 3500);

      let bestImg = null;
      let bestArea = 0;
      for (const img of el.querySelectorAll('img')) {
        const src = img.currentSrc || img.src || '';
        if (!src.startsWith('https://') || src.includes('emoji')) continue;
        const area = (img.naturalWidth || 0) * (img.naturalHeight || 0);
        if (img.naturalWidth >= 280 && area > bestArea) {
          bestArea = area;
          bestImg = src;
        }
      }

      results.push({ url: absUrl, caption, imageUrl: bestImg });
    }
    return results;
  }, limit);
}

async function extractInstagramPosts(page, limit, seen) {
  await page.waitForTimeout(3000);
  const links = await page.evaluate((maxItems) => {
    const out = [];
    const seenHref = new Set();
    for (const a of document.querySelectorAll('a[href*="/p/"], a[href*="/reel/"]')) {
      const href = a.getAttribute('href');
      if (!href) continue;
      const abs = href.startsWith('http')
        ? href
        : `https://www.instagram.com${href}`;
      if (!seenHref.has(abs)) {
        seenHref.add(abs);
        out.push(abs);
      }
      if (out.length >= maxItems * 2) break;
    }
    return out;
  }, limit);

  const results = [];
  for (const rawLink of links) {
    if (results.length >= limit) break;
    const norm = normalizePostUrl(rawLink, 'instagram');
    if (!norm || seen.has(norm)) continue;

    await randomDelay(1800, 3500);
    await page.goto(norm, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(2500);

    const bodyText = await page.evaluate(() => document.body?.innerText ?? '');
    const gate = detectBlockOrLoginWall(page.url(), bodyText);
    if (gate.blocked) {
      throw new Error(`BLOCKED:${gate.reason}`);
    }

    const detail = await page.evaluate(() => {
      const metaDesc =
        document
          .querySelector('meta[property="og:description"], meta[name="description"]')
          ?.getAttribute('content') ?? '';
      const h1Text = document.querySelector('h1')?.textContent?.trim() ?? '';
      const caption = (h1Text.length >= 20 ? h1Text : metaDesc).slice(0, 3500);

      let bestImg =
        document.querySelector('meta[property="og:image"]')?.getAttribute('content') ??
        null;
      let bestArea = 0;
      for (const img of document.querySelectorAll('article img, main img')) {
        const src = img.currentSrc || img.src || '';
        if (!src.startsWith('https://')) continue;
        const area = (img.naturalWidth || 0) * (img.naturalHeight || 0);
        if (img.naturalWidth >= 300 && area > bestArea) {
          bestArea = area;
          bestImg = src;
        }
      }
      return { caption, imageUrl: bestImg };
    });

    results.push({
      url: norm,
      caption: detail.caption,
      imageUrl: detail.imageUrl,
    });
  }
  return results;
}

async function extractTikTokPosts(page, limit) {
  await page.waitForTimeout(3500);
  await page.mouse.wheel(0, 900);
  await page.waitForTimeout(1500);

  return page.evaluate((maxItems) => {
    const results = [];
    const seenHref = new Set();
    for (const a of document.querySelectorAll('a[href*="/video/"]')) {
      if (results.length >= maxItems) break;
      const href = a.getAttribute('href');
      if (!href) continue;
      const absUrl = href.startsWith('http')
        ? href
        : `https://www.tiktok.com${href.startsWith('/') ? '' : '/'}${href}`;
      if (seenHref.has(absUrl)) continue;
      seenHref.add(absUrl);

      const container = a.closest('[data-e2e="challenge-item"], [data-e2e="user-post-item"], div');
      const img = container?.querySelector('img') ?? a.querySelector('img');
      const caption = (
        a.getAttribute('title') ||
        img?.getAttribute('alt') ||
        container?.textContent ||
        ''
      )
        .trim()
        .slice(0, 3500);
      const imageUrl = img?.currentSrc || img?.src || null;

      results.push({ url: absUrl, caption, imageUrl });
    }
    return results;
  }, limit);
}

async function downloadPosterAsBase64(context, imageUrl) {
  if (!imageUrl || !imageUrl.startsWith('https://')) return null;
  try {
    const res = await context.request.get(imageUrl, { timeout: 15000 });
    if (!res.ok()) return null;
    const rawMime = (res.headers()['content-type'] ?? '').split(';')[0].trim().toLowerCase();
    const mime =
      rawMime === 'image/jpg'
        ? 'image/jpeg'
        : rawMime === 'image/jpeg' || rawMime === 'image/png' || rawMime === 'image/webp'
          ? rawMime
          : null;
    if (!mime) return null;

    const buf = await res.body();
    if (buf.byteLength < MIN_POSTER_BYTES || buf.byteLength > MAX_POSTER_BYTES) {
      return null;
    }
    return { base64: buf.toString('base64'), mime };
  } catch {
    return null;
  }
}

async function sendToIngestSocial(config, payload) {
  const endpoint = `${config.supabaseUrl.replace(/\/$/, '')}/functions/v1/ingest-social`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.cronSecret}`,
    },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.error || `HTTP ${res.status}`);
  }
  return body;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.printSystemd) {
    printSystemdUnits();
    return;
  }

  const config = loadConfigEnv();
  const executablePath = findBrowserExecutable(config.browserPath);

  if (opts.login) {
    await runLoginMode(executablePath);
    return;
  }

  if (!opts.dryRun && (!config.supabaseUrl || !config.cronSecret)) {
    console.error(
      `Missing LAAGDVO_SUPABASE_URL or LAAGDVO_CRON_SECRET.\n` +
        `Create ${CONFIG_ENV_PATH} or pass env vars (run with --print-systemd for template).`,
    );
    process.exit(1);
  }

  const allSources = JSON.parse(fs.readFileSync(SOURCES_PATH, 'utf8'));
  const sources = allSources.filter(
    (s) => s.enabled && (!opts.platform || s.platform === opts.platform),
  );
  if (sources.length === 0) {
    console.log('No enabled sources matched.');
    return;
  }

  fs.mkdirSync(PROFILE_DIR, { recursive: true, mode: 0o700 });
  const seen = loadSeen();
  const blockedPlatforms = new Set();
  const stats = { checked: 0, queued: 0, skipped: 0, duplicates: 0, errors: 0 };

  const context = await chromium.launchPersistentContext(PROFILE_DIR, {
    executablePath,
    headless: !opts.headed,
    viewport: { width: 1280, height: 860 },
  });

  try {
    const page = context.pages()[0] ?? (await context.newPage());

    for (const source of sources) {
      if (blockedPlatforms.has(source.platform)) continue;
      console.log(`\n[${source.platform}] ${source.name} -> ${source.url}`);

      try {
        await page.goto(source.url, {
          waitUntil: 'domcontentloaded',
          timeout: 35000,
        });
        await randomDelay(2500, 4500);

        const bodyText = await page.evaluate(() => document.body?.innerText ?? '');
        const gate = detectBlockOrLoginWall(page.url(), bodyText);
        if (gate.blocked) {
          console.warn(
            `  [STOP] ${source.platform} blocked (${gate.reason}). Skipping remaining ${source.platform} sources. Run "pnpm social:login" to sign in manually.`,
          );
          blockedPlatforms.add(source.platform);
          continue;
        }

        let posts = [];
        if (source.platform === 'facebook') {
          posts = await extractFacebookPosts(page, opts.limit);
        } else if (source.platform === 'instagram') {
          posts = await extractInstagramPosts(page, opts.limit, seen);
        } else if (source.platform === 'tiktok') {
          posts = await extractTikTokPosts(page, opts.limit);
        }

        console.log(`  Found ${posts.length} recent post(s).`);

        for (const post of posts) {
          const normUrl = normalizePostUrl(post.url, source.platform);
          if (!normUrl) continue;
          if (seen.has(normUrl)) {
            stats.skipped += 1;
            continue;
          }

          stats.checked += 1;
          const hasImage = Boolean(post.imageUrl);
          if (!looksLikeEventPost(post.caption, hasImage)) {
            console.log(`  - skip (no event signal): ${normUrl}`);
            if (!opts.dryRun) seen.add(normUrl);
            stats.skipped += 1;
            continue;
          }

          if (opts.dryRun) {
            console.log(
              `  + [dry-run] candidate: ${normUrl}\n    caption: ${(post.caption || '(image only)').slice(0, 120).replace(/\n/g, ' ')}`,
            );
            continue;
          }

          const image = await downloadPosterAsBase64(context, post.imageUrl);
          const result = await sendToIngestSocial(config, {
            platform: source.platform,
            account_name: source.name,
            post_url: normUrl,
            caption: post.caption || '',
            image_base64: image?.base64,
            image_mime: image?.mime,
          });

          seen.add(normUrl);
          saveSeen(seen);

          if (result.status === 'queued') {
            stats.queued += 1;
            console.log(`  + QUEUED #ev:${result.id} ${result.title}`);
          } else if (result.status === 'duplicate') {
            stats.duplicates += 1;
            console.log(`  = duplicate (#ev:${result.existingId}): ${normUrl}`);
          } else {
            stats.skipped += 1;
            console.log(`  - ${result.status}: ${result.message ?? normUrl}`);
          }

          await randomDelay(1500, 3000);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.startsWith('BLOCKED:')) {
          console.warn(
            `  [STOP] ${source.platform} blocked (${msg.slice(8)}). Run "pnpm social:login" to refresh session.`,
          );
          blockedPlatforms.add(source.platform);
        } else {
          stats.errors += 1;
          console.error(`  [ERROR] ${source.name}: ${msg}`);
        }
      }

      await randomDelay(3000, 5500);
    }
  } finally {
    if (!opts.dryRun) saveSeen(seen);
    await context.close();
  }

  console.log(
    `\nDone: checked=${stats.checked} queued=${stats.queued} duplicates=${stats.duplicates} skipped=${stats.skipped} errors=${stats.errors}`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
