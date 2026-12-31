// Réépingle les trois chargeurs GitHub (business-grow, vyora-ai,
// sorahnex-connect) sur un commit donné — typiquement le commit de `main`
// issu de la fusion de la PR.
//
// Usage : PIN_COMMIT=<sha40 de main> node scripts/repin-artifacts.mjs
//
// Contexte : les chargeurs déployés lisent leur bundle à un commit précis du
// dépôt (vérifié en taille + SHA-256). Si la PR est fusionnée en SQUASH, le
// commit de branche épinglé n'est plus un ancêtre de `main` : le dépôt
// contient alors un bundle identique (même arbre) sous un nouveau SHA.
// Ce script régénère les chargeurs épinglés sur le commit de `main`, à
// committer sur `main`, puis les chargeurs doivent être redéployés
// (voir docs/deployment-artefacts-edge.md). Si la PR est fusionnée en merge
// commit classique, l'ancêtre est préservé et ce script n'est pas nécessaire.
//
// business-grow : le bundle est régénéré depuis les sources (déterministe)
// et réécrit ; vyora-ai / sorahnex-connect : le bundle committé fait foi.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { renderGithubLoader, verifierChargeur } from './edge-github-loader.mjs';
import {
  artifact as artifactBusinessGrow,
  renderGithubLoader as renderBusinessGrow,
  BUNDLE as BUNDLE_BG,
  LOADER as LOADER_BG,
} from './build-business-grow-artifact.mjs';

const commit = (process.env.PIN_COMMIT || '').trim().toLowerCase();
if (!/^[0-9a-f]{40}$/.test(commit)) {
  console.error('PIN_COMMIT=<sha40> requis (le commit de main à épingler).');
  process.exit(1);
}

// vyora-ai + sorahnex-connect : bundles commités.
for (const fonction of ['vyora-ai', 'sorahnex-connect']) {
  const path = `supabase/functions/${fonction}.edge.js`;
  const source = readFileSync(path, 'utf8');
  const sha256 = createHash('sha256').update(source, 'utf8').digest('hex');
  const loader = renderGithubLoader({
    fonction,
    path,
    sha256,
    chars: source.length,
    commit,
    chargeur: '__edgePostgres',
  });
  const problemes = verifierChargeur(loader);
  if (problemes.length) throw new Error(`${fonction} chargeur non conforme : ${problemes.join(', ')}`);
  const dest = `supabase/functions/${fonction}/loader.ts`;
  writeFileSync(dest, loader);
  console.log(`épinglé ${dest} -> ${commit.slice(0, 12)} (bundle ${source.length} car., sha ${sha256.slice(0, 12)}…)`);
}

// business-grow : bundle régénéré depuis les sources, chargeur épinglé.
const built = artifactBusinessGrow();
writeFileSync(BUNDLE_BG, built.source);
const loaderBg = renderBusinessGrow(built, commit);
writeFileSync(LOADER_BG, loaderBg);
console.log(`épinglé ${LOADER_BG} -> ${commit.slice(0, 12)} (bundle ${built.chars} car., sha ${built.sha256.slice(0, 12)}…)`);

console.log('\nProchaines étapes : commiter ces fichiers sur main, redéployer les trois chargeurs, puis vérifier (voir docs/deployment-artefacts-edge.md).');
