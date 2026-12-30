// Écrit le bundle business-grow courant sans chargeur (étape 1 du pin GitHub).
import { writeFileSync } from 'node:fs';
import { artifact, BUNDLE } from './build-business-grow-artifact.mjs';
const built = artifact();
writeFileSync(BUNDLE, built.source);
console.log(`bundle écrit : ${BUNDLE} (${built.chars} caractères, sha256 ${built.sha256})`);
