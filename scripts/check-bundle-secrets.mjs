/**
 * Fail the build if production dist JS still contains markers of real ITGC data.
 *
 * Usage:
 *   node scripts/check-bundle-secrets.mjs [distDir]
 *
 * Also exported for unit tests against arbitrary strings.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

/** Strings that must never appear in shipped client bundles. */
export const BUNDLE_DENY_LIST = [
  'Aaron Pick',
  'Paivi Jauhola',
  '08.02.05_Aria',
  '08.01.04_Aria',
  '08.02.05_ATC',
  'Power CSR',
  'drive.google.com/drive/folders/',
  'KPMG',
];

export function findDeniedMatches(text, denyList = BUNDLE_DENY_LIST) {
  const hits = [];
  for (const marker of denyList) {
    if (text.includes(marker)) hits.push(marker);
  }
  return hits;
}

export function scanDistForSecrets(distDir, denyList = BUNDLE_DENY_LIST) {
  if (!fs.existsSync(distDir)) {
    return { ok: false, error: `dist not found: ${distDir}`, hits: [] };
  }

  const assetsDir = path.join(distDir, 'assets');
  const files = fs.existsSync(assetsDir)
    ? fs
        .readdirSync(assetsDir)
        .filter((f) => f.endsWith('.js'))
        .map((f) => path.join(assetsDir, f))
    : [];

  const hits = [];
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    for (const marker of findDeniedMatches(text, denyList)) {
      hits.push({ file: path.relative(root, file), marker });
    }
  }

  return { ok: hits.length === 0, hits, filesScanned: files.length };
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const distDir = path.resolve(root, process.argv[2] || 'dist');
  const result = scanDistForSecrets(distDir);
  if (!result.ok && result.error) {
    console.error(`FAIL  ${result.error}`);
    process.exit(1);
  }
  if (!result.ok) {
    console.error(
      `FAIL  Found ${result.hits.length} sensitive marker(s) in dist JS:`
    );
    for (const hit of result.hits) {
      console.error(`  - ${hit.marker} in ${hit.file}`);
    }
    process.exit(1);
  }
  console.log(
    `PASS  No deny-list markers in ${result.filesScanned} dist JS file(s)`
  );
}
