import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');

function walkTsFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkTsFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

export function checkSourceText(relPath, content) {
  const errors = [];
  const lines = content.split('\n');
  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
    const loc = `${relPath}:${idx + 1}`;
    if (/\bactive:border-b-/.test(line)) {
      errors.push(
        `${loc}: avoid layout-reflowing active:border-b-* press animation; use box-shadow + translate-y instead`,
      );
    }
    if (/\btransition-all\b/.test(line)) {
      errors.push(
        `${loc}: avoid transition-all; list explicit GPU-safe properties (transform, box-shadow, opacity)`,
      );
    }
    if (/from\s+['"]lucide-react['"]/.test(line)) {
      errors.push(
        `${loc}: lucide-react is forbidden; import icons from @phosphor-icons/react`,
      );
    }
    if (/from\s+['"]cn['"]/.test(line)) {
      errors.push(`${loc}: bare "cn" import detected; use "@/lib/utils"`);
    }
  });
  // Catch derived-state reset useEffects: useEffect(() => { setX(...); }, [...])
  const resetEffectRe = /useEffect\(\s*\(\)\s*=>\s*\{\s*set[A-Z]\w*\([^)]*\);?\s*\}\s*,/g;
  for (const m of content.matchAll(resetEffectRe)) {
    const lineNum = content.slice(0, m.index).split('\n').length;
    errors.push(
      `${relPath}:${lineNum}: avoid derived-state setState in useEffect; reset state in event handlers or derive during render`,
    );
  }
  return errors;
}

export function checkReadmeText(content) {
  const errors = [];
  const lines = content.split('\n');
  let inFence = false;
  lines.forEach((line, idx) => {
    if (line.trim().startsWith('```')) {
      inFence = !inFence;
      return;
    }
    if (inFence) return;
    const loc = `README.md:${idx + 1}`;
    if (/[—–]/.test(line)) {
      errors.push(`${loc}: avoid em/en dashes in README prose (humanizer §8)`);
    }
    if (/^- \*\*/.test(line)) {
      errors.push(
        `${loc}: avoid bold-label bullet lists in README prose (humanizer §19)`,
      );
    }
  });
  return errors;
}

export function checkEdgeFunctions(rootDir) {
  const errors = [];
  const fnDir = path.join(rootDir, 'supabase', 'functions');
  if (!fs.existsSync(fnDir)) return errors;

  for (const file of walkTsFiles(fnDir)) {
    const rel = path.relative(rootDir, file);
    const content = fs.readFileSync(file, 'utf8');
    const lines = content.split('\n');
    lines.forEach((line, idx) => {
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
      const loc = `${rel}:${idx + 1}`;
      if (/['"]gemini-2\.5-flash['"]/.test(line)) {
        errors.push(
          `${loc}: deprecated gemini-2.5-flash default; use GEMINI_MODEL env with gemini-3.5-flash-lite fallback`,
        );
      }
      if (
        rel.endsWith('telegram-ingest/index.ts') &&
        /await\s+runDiscover\s*\(/.test(line)
      ) {
        errors.push(
          `${loc}: do not await runDiscover() inline inside a Telegram webhook handler (10s grammY timeout triggers duplicate retries); use scheduleBackground(runDiscover(ctx))`,
        );
      }
      if (/api\.apify\.com\/v2\/acts\/.*run-sync/.test(line)) {
        const memMatch = /[?&]memory=(\d+)/.exec(line);
        if (!memMatch || Number(memMatch[1]) > 2048) {
          errors.push(
            `${loc}: Apify Actor calls must set memory=<=2048 to stay within the 8 GB free-tier concurrent RAM limit`,
          );
        }
        if (/[?&]token=/.test(line)) {
          errors.push(
            `${loc}: pass Apify token via Authorization: Bearer header, not URL query string`,
          );
        }
      }
      if (/redirect\s*:\s*['"]follow['"]/.test(line)) {
        errors.push(
          `${loc}: avoid redirect: 'follow' in Edge Functions (SSRF bypass); use safeFetchPublicHttps() with manual redirect validation`,
        );
      }
      if (/['"]Access-Control-Allow-Origin['"]\s*:\s*['"]\*['"]/.test(line)) {
        errors.push(
          `${loc}: avoid wildcard Access-Control-Allow-Origin: '*'; echo only allowlisted origins via ALLOWED_ORIGINS`,
        );
      }
      if (
        rel.endsWith('_shared/venues.ts') &&
        /from\s+['"](?:npm|jsr):/.test(line)
      ) {
        errors.push(
          `${loc}: keep _shared/venues.ts free of Deno npm:/jsr: imports so Vitest in Node can import pure venue/geo helpers directly`,
        );
      }
    });

    if (rel.endsWith('_shared/ingest.ts')) {
      const fnIdx = content.indexOf('export async function findDuplicateEvent');
      if (fnIdx !== -1) {
        const slice = content.slice(fnIdx, fnIdx + 2000);
        if (!slice.includes(".gte('end_at'")) {
          errors.push(
            `${rel}: findDuplicateEvent must check [start_at, end_at] interval overlap (.gte('end_at', ...)) so ongoing multi-week events dedupe cleanly`,
          );
        }
      }
    }
  }

  // Ensure curated venues stay synced between src/data/davao-venues.json and supabase/functions/_shared/venues.ts.
  const srcVenuesPath = path.join(rootDir, 'src', 'data', 'davao-venues.json');
  const edgeVenuesPath = path.join(
    rootDir,
    'supabase',
    'functions',
    '_shared',
    'venues.ts',
  );
  if (fs.existsSync(srcVenuesPath) && fs.existsSync(edgeVenuesPath)) {
    const srcVenues = JSON.parse(fs.readFileSync(srcVenuesPath, 'utf8'));
    const edgeText = fs.readFileSync(edgeVenuesPath, 'utf8');
    for (const v of srcVenues) {
      if (!edgeText.includes(`id: '${v.id}'`)) {
        errors.push(
          `supabase/functions/_shared/venues.ts: missing venue id '${v.id}' from src/data/davao-venues.json`,
        );
      }
    }
  }

  return errors;
}

export function checkMigrations(rootDir) {
  const errors = [];
  const migDir = path.join(rootDir, 'supabase', 'migrations');
  if (!fs.existsSync(migDir)) return errors;

  for (const entry of fs.readdirSync(migDir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.sql')) continue;
    const rel = path.join('supabase', 'migrations', entry.name);
    const lines = fs
      .readFileSync(path.join(migDir, entry.name), 'utf8')
      .split('\n');
    lines.forEach((line, idx) => {
      if (line.trim().startsWith('--')) return;
      if (/\b(?:raw_user_meta_data|user_metadata)\b/i.test(line)) {
        errors.push(
          `${rel}:${idx + 1}: never use user_metadata/raw_user_meta_data in SQL auth/RLS logic (user-editable); use app_metadata or auth.users`,
        );
      }
    });
  }
  return errors;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const violations = [];
  for (const file of walkTsFiles(path.join(ROOT, 'src'))) {
    const rel = path.relative(ROOT, file);
    violations.push(...checkSourceText(rel, fs.readFileSync(file, 'utf8')));
  }

  violations.push(...checkEdgeFunctions(ROOT));
  violations.push(...checkMigrations(ROOT));

  const readmePath = path.join(ROOT, 'README.md');
  if (fs.existsSync(readmePath)) {
    violations.push(...checkReadmeText(fs.readFileSync(readmePath, 'utf8')));
  }

  if (violations.length > 0) {
    console.error('Invariant check failed:\n' + violations.join('\n'));
    process.exit(1);
  }
  console.log('Invariant checks passed.');
}
