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

if (import.meta.url === `file://${process.argv[1]}`) {
  const violations = [];
  for (const file of walkTsFiles(path.join(ROOT, 'src'))) {
    const rel = path.relative(ROOT, file);
    violations.push(...checkSourceText(rel, fs.readFileSync(file, 'utf8')));
  }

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
