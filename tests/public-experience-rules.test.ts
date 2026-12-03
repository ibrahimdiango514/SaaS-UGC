import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const login = read('../src/pages/Login.tsx');
const signup = read('../src/pages/Signup.tsx');
const chooser = read('../src/pages/Home.tsx');
const cartes = read('../src/components/spaces/CartesEspaces.tsx');

const publicSources = `${login}\n${signup}`.toLocaleLowerCase('fr');

describe('parcours public SORAHNEX', () => {
  it('ne révèle aucun nom technique dans la connexion ou l’inscription', () => {
    for (const term of ['supabase', 'netlify', 'muapi', 'freellm', 'groq', 'gemini', 'stripe']) {
      expect(publicSources).not.toContain(term);
    }
  });

  it('conserve une inscription sur un seul écran', () => {
    expect(signup).not.toContain('AuthSteps');
    expect(signup).not.toContain('goNext');
    expect(signup).not.toContain('Étape ');
  });

  it('présente exactement Studio et Grow sur le sélecteur', () => {
    expect(chooser).toContain('Choisissez votre espace');
    // Les deux espaces viennent d'une définition partagée : un titre, une phrase.
    expect(cartes).toContain("titre: 'Studio'");
    expect(cartes).toContain("titre: 'Grow'");
    expect(cartes).not.toContain("titre: 'Agent");
    expect(chooser).toContain('<CarteEspace');
  });
});
