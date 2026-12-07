import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const lignes = readFileSync('preuves/credits-configuration-863.sql', 'utf8')
  .split('\n')
  .filter((ligne) => ligne.trimStart().startsWith("('"));

const rows = lignes.map((ligne) => {
  const m = /^\s*\('([^']+)',\s*(\d+),\s*([0-9.]+|null),/.exec(ligne);
  if (!m) throw new Error(`ligne non reconnue : ${ligne.slice(0, 80)}`);
  return { id: m[1], credits: m[2], cout: m[3] === 'null' ? '-' : m[3] };
}).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

const empreinte = createHash('md5').update(rows.map((r) => `${r.id}:${r.credits}:${r.cout}`).join('|')).digest('hex');
console.log(`lignes ${rows.length} · empreinte ${empreinte}`);
