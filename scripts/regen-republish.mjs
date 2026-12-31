// Réécrit la migration de republication de vyora-ai-providers seul.
// (vyora-ai a quitté le mécanisme de tranches le 2026-12-29.)
import { writeFileSync } from 'node:fs';
import { buildBundle, renderSeedSql, republishGroup } from './build-edge-loader.mjs';

const groupe = republishGroup('vyora-ai-providers');
if (groupe.join(',') !== 'vyora-ai-providers') {
  throw new Error(`groupe inattendu : ${groupe.join(', ')}`);
}
const entete = `-- Republie l'artefact de vyora-ai-providers SANS réécrire les migrations
-- déjà appliquées (20261124110000, 20261124110100).
--
-- Pourquoi : une migration appliquée est immuable. La publication d'origine
-- porte l'ancien bundle ; le chargeur déployé attend des tranches à jour
-- (empreinte SHA-256 vérifiée). Réécrire la migration d'origine corrigerait
-- le dépôt mais laisserait la base sur l'ancien contenu.
--
-- vyora-ai est **retiré de cette republication** depuis le 2026-12-29 :
-- il est livré par un chargeur GitHub épinglé (bundle
-- supabase/functions/vyora-ai.edge.js lu à un commit précis), et ses
-- anciennes tranches en base restent inutilisées (réversibilité).
-- vyora-provider-health et vyora-mcp ne sont pas touchés.
--
-- Généré par scripts/regen-republish.mjs (primitives de
-- scripts/build-edge-loader.mjs) : ne pas éditer à la main.
`;
const slug = 'vyora-ai-providers';
const sql = entete + '\n' + renderSeedSql(slug, buildBundle(process.cwd(), slug));
const dest = 'supabase/migrations/20261127120000_vyora_ai_providers_artifacts_republish.sql';
writeFileSync(dest, sql);
console.log(`écrit ${dest} (${sql.length} octets)`);
