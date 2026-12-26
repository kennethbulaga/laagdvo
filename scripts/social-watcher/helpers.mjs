const TRACKING_PARAMS = new Set([
  'fbclid',
  'igshid',
  'igsh',
  'is_from_webapp',
  'sender_device',
  '__cft__[0]',
  '__tn__',
  'mibextid',
  'ref',
  'rdid',
  'share_url',
]);

export function normalizePostUrl(rawUrl, platform) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  parsed.protocol = 'https:';
  parsed.hash = '';

  if (platform === 'facebook') {
    if (
      parsed.hostname === 'm.facebook.com' ||
      parsed.hostname === 'web.facebook.com' ||
      parsed.hostname === 'mobile.facebook.com'
    ) {
      parsed.hostname = 'www.facebook.com';
    }
  }

  for (const key of [...parsed.searchParams.keys()]) {
    if (
      TRACKING_PARAMS.has(key) ||
      key.startsWith('utm_') ||
      key.startsWith('__cft__')
    ) {
      parsed.searchParams.delete(key);
    }
  }

  // Keep only story_fbid + id on permalink.php; strip noisy query params on clean paths.
  if (
    platform === 'facebook' &&
    !parsed.pathname.includes('permalink.php') &&
    !parsed.pathname.includes('photo')
  ) {
    parsed.search = '';
  }
  if (platform === 'instagram' || platform === 'tiktok') {
    parsed.search = '';
  }

  let out = parsed.toString();
  if (out.endsWith('/') && parsed.pathname.length > 1) {
    out = out.slice(0, -1);
  }
  return out;
}

const LOGIN_URL_RE =
  /(\/accounts\/login|\/login\/?(\?|$)|\/checkpoint\/|\/challenge\/|\/two_step_verification|\/verify)/i;

const CAPTCHA_TEXT_RE =
  /(verify you are human|confirm you'?re human|security check|solve this puzzle|drag the slider|captcha|unusual traffic|account temporarily locked|log in to continue|log into facebook)/i;

export function detectBlockOrLoginWall(url, bodyText = '') {
  const safeUrl = String(url ?? '');
  if (LOGIN_URL_RE.test(safeUrl)) {
    return {
      blocked: true,
      reason: `Redirected to login/checkpoint (${safeUrl})`,
    };
  }

  const head = String(bodyText ?? '').slice(0, 1500);
  const match = CAPTCHA_TEXT_RE.exec(head);
  if (match) {
    return {
      blocked: true,
      reason: `Detected gate/challenge: "${match[0]}"`,
    };
  }

  return { blocked: false, reason: null };
}

const EVENT_KEYWORD_RE =
  /\b(event|events|concert|gig|fest|festival|market|pop[\s-]?up|bazaar|expo|fair|fun\s*run|marathon|run|workshop|seminar|summit|conference|meetup|tournament|open\s*mic|live\s*band|acoustic|tickets?|admission|entrance|free\s*entry|register|registration|rsvp|save\s*the\s*date|lineup|doors\s*open|happening|see\s*you\s*at|join\s*us\s*at|fiesta|parade|art\s*fair|food\s*fest|night\s*market|car\s*show|cosplay)\b/i;

const DATE_OR_TIME_RE =
  /\b((jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}|\d{1,2}\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*|\d{1,2}\/\d{1,2}\/\d{2,4}|\d{1,2}(:\d{2})?\s*(am|pm))\b/i;

export function looksLikeEventPost(caption, hasImage) {
  const text = String(caption ?? '').trim();
  if (!text && !hasImage) return false;
  if (EVENT_KEYWORD_RE.test(text) || DATE_OR_TIME_RE.test(text)) {
    return true;
  }
  // Allow captionless or ultra-short poster drops (common on FB/IG event pages).
  if (hasImage && text.length <= 40) {
    return true;
  }
  return false;
}

export function parseEnvFile(content) {
  const env = {};
  for (const rawLine of String(content ?? '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    env[key] = val;
  }
  return env;
}
