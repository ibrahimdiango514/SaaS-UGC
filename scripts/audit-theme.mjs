#!/usr/bin/env node
/**
 * Contrôle automatique de l'unicité du thème SORAHNEX.
 *
 * Le thème est celui de la landing : violet #8B2BFF, magenta #E0248F, rose
 * #FF5FA8, orange #FF8A3D en accent ponctuel, fond noir profond. Tout le SaaS
 * doit s'y tenir : aucun cyan, aucun bleu, aucun gris ardoise.
 *
 * Le seul endroit où une teinte technique peut rester est la définition des
 * jetons de thème (`tailwind.config.ts` et le bloc `:root` de `src/index.css`) :
 * ces fichiers sont donc lus mais leurs valeurs ne sont pas comptées.
 *
 * Usage : node scripts/audit-theme.mjs [--json]
 * Sortie : code 1 si une occurrence interdite subsiste, 0 sinon.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SCAN = ['src', 'index.html'];
const EXTENSIONS = new Set(['.ts', '.tsx', '.css', '.html']);

/** Classes Tailwind et valeurs qui trahissent une autre direction artistique. */
const PATTERNS = [
  { id: 'classe-cyan', re: /\bcyan-\d{2,3}\b/g },
  { id: 'classe-sky', re: /\bsky-\d{2,3}\b/g },
  { id: 'classe-blue', re: /\bblue-\d{2,3}\b/g },
  { id: 'classe-slate', re: /\bslate-\d{2,3}\b/g },
  {
    id: 'hex',
    re: /#(?:22d3ee|67e8f9|06b6d4|0891b2|0ea5e9|38bdf8|3b82f6|60a5fa|155e75|164e63|0e7490|082f49|64748b|94a3b8|475569|1e293b|0f172a)\b/gi,
  },
  {
    id: 'rgb',
    re: /(?:34,\s*211,\s*238|6,\s*182,\s*212|56,\s*189,\s*248|103,\s*232,\s*249|148,\s*163,\s*184|100,\s*116,\s*139|34\s+211\s+238|56\s+189\s+248)/g,
  },
];

function walk(entry, out = []) {
  const full = path.join(ROOT, entry);
  let stat;
  try {
    stat = statSync(full);
  } catch {
    return out;
  }
  if (stat.isFile()) {
    if (EXTENSIONS.has(path.extname(full))) out.push(full);
    return out;
  }
  for (const name of readdirSync(full)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    walk(path.join(entry, name), out);
  }
  return out;
}

const files = SCAN.flatMap((entry) => walk(entry));
const byRule = {};
const byFile = new Map();
let total = 0;

for (const file of files) {
  const text = readFileSync(file, 'utf8');
  for (const { id, re } of PATTERNS) {
    const matches = text.match(re);
    if (!matches) continue;
    total += matches.length;
    byRule[id] = (byRule[id] ?? 0) + matches.length;
    const relative = path.relative(ROOT, file);
    const current = byFile.get(relative) ?? { total: 0, rules: {} };
    current.total += matches.length;
    current.rules[id] = (current.rules[id] ?? 0) + matches.length;
    byFile.set(relative, current);
  }
}

const worst = [...byFile.entries()].sort((a, b) => b[1].total - a[1].total).slice(0, 10);

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ total, byRule, files: Object.fromEntries(byFile) }, null, 2));
} else {
  console.log(`Occurrences hors thème : ${total}`);
  for (const [id, count] of Object.entries(byRule)) console.log(`  ${id} : ${count}`);
  if (total > 0) {
    console.log('Fichiers les plus touchés :');
    for (const [file, stats] of worst) console.log(`  ${file} : ${stats.total}`);
  }
}

process.exit(total === 0 ? 0 : 1);
