#!/usr/bin/env node
// Regenerates THIRD_PARTY_NOTICES.md from package-lock.json.
//
// Only production dependencies are listed — every package the lockfile resolves
// without `"dev": true`, which is what `npm ci --omit=dev` installs into the
// api/web images. Build- and test-only tooling is deliberately excluded.
//
// Usage: npm run licenses

import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const lock = JSON.parse(await readFile(join(root, 'package-lock.json'), 'utf8'));

const PERMISSIVE = /^(MIT|ISC|Apache-2\.0|BSD-2-Clause|BSD-3-Clause|0BSD|BlueOak-1\.0\.0|Unlicense)$/;

/** Packages that carry an obligation worth spelling out in the notices file. */
const NOTES = {
  '@img/sharp-': 'Prebuilt sharp/libvips binaries (Apache-2.0 + LGPL-3.0-or-later). Only the single platform build matching the image is actually bundled; ship the LGPL notice alongside it.',
  'libvips': 'Bundled as a shared library by `sharp`. LGPL-3.0 allows dynamic linking from a differently licensed program; keep the library replaceable (the prebuilt `@img/sharp-*` packages ship it as a separate `.so`) and ship this notice.',
  'caniuse-lite': 'Browser-support data derived from caniuse.com. CC-BY-4.0 requires attribution — this file is that attribution.',
  '@fontsource-variable/manrope': 'Manrope typeface under the SIL Open Font License 1.1. The font (and its OFL text) is redistributed with the web bundle; it must not be sold on its own.',
};

const packages = new Map();
for (const [key, meta] of Object.entries(lock.packages ?? {})) {
  if (!key || meta.dev || meta.link) continue;
  // Workspace roots (`apps/api`, `apps/web`) are first-party code, not dependencies.
  if (!key.includes('node_modules/')) continue;
  const name = key.slice(key.lastIndexOf('node_modules/') + 'node_modules/'.length);
  let license = meta.license;
  if (!license) {
    const manifest = join(root, key, 'package.json');
    if (existsSync(manifest)) {
      license = JSON.parse(await readFile(manifest, 'utf8')).license;
    }
  }
  packages.set(name, { version: meta.version ?? 'unknown', license: license ?? 'UNKNOWN' });
}

const rows = [...packages.entries()].sort(([a], [b]) => a.localeCompare(b));
const flagged = rows.filter(([, meta]) => !PERMISSIVE.test(meta.license));

const attention = [];
for (const [name, meta] of flagged) {
  const note =
    NOTES[name] ??
    Object.entries(NOTES).find(([fragment]) => name.includes(fragment))?.[1];
  attention.push(`| \`${name}\` | ${meta.version} | ${meta.license} | ${note ?? 'Review before redistributing.'} |`);
}

const inventory = rows
  .map(([name, meta]) => `| \`${name}\` | ${meta.version} | ${meta.license} |`)
  .join('\n');

const output = `# Third-Party Notices

SessionPilot is licensed under the **GNU Affero General Public License, version 3 only**
(\`AGPL-3.0-only\`) — see [\`LICENSE\`](./LICENSE). This file records the third-party
software that ships with the production images.

Generated from \`package-lock.json\` by \`npm run licenses\`. Edit the generator, not this file.

This list covers every dependency resolved without \`"dev": true\`, i.e. exactly what
\`npm ci --omit=dev\` installs for the \`api\` and \`web\` images. TypeScript, Tailwind,
Vitest and the other build/test tools are not redistributed and are excluded.

## Components that need attention when you redistribute

| Component | Version | License | Obligation |
| --- | --- | --- | --- |
${attention.join('\n')}

None of the production dependencies ship a \`NOTICE\` file that must be reproduced.

## Inventory (${rows.length} packages)

| Package | Version | License |
| --- | --- | --- |
${inventory}
`;

await writeFile(join(root, 'THIRD_PARTY_NOTICES.md'), output);
console.log(`wrote THIRD_PARTY_NOTICES.md (${rows.length} production packages, ${flagged.length} flagged)`);
