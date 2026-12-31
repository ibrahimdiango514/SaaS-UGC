// Génère les chargeurs GitHub épinglés de vyora-ai et sorahnex-connect.
// Usage : PIN_COMMIT=<sha40> node scripts/make-github-loaders.mjs
// business-grow est généré par scripts/build-business-grow-artifact.mjs.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { renderGithubLoader, verifierChargeur } from './edge-github-loader.mjs';

const commit = (process.env.PIN_COMMIT || '').trim().toLowerCase();
if (!/^[0-9a-f]{40}$/.test(commit)) { console.error('PIN_COMMIT=<sha40> requis'); process.exit(1); }

for (const fonction of ['vyora-ai', 'sorahnex-connect']) {
  const path = `supabase/functions/${fonction}.edge.js`;
  const source = readFileSync(path, 'utf8');
  const sha256 = createHash('sha256').update(source, 'utf8').digest('hex');
  const loader = renderGithubLoader({ fonction, path, sha256, chars: source.length, commit, chargeur: '__edgePostgres' });
  const problemes = verifierChargeur(loader);
  if (problemes.length) throw new Error(`${fonction} chargeur non conforme : ${problemes.join(', ')}`);
  const dest = `supabase/functions/${fonction}/loader.ts`;
  writeFileSync(dest, loader);
  console.log(`écrit ${dest} (${loader.length} octets, bundle ${source.length} chars, sha ${sha256.slice(0, 12)}…)`);
}
