import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = readFileSync(new URL('../src/pages/LandingPublic.tsx', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');

describe('landing publique SORAHNEX', () => {
  it('utilise le titre et le CTA validés', () => {
    expect(source).toContain('Vos vidéos publicitaires.');
    expect(source).toContain('Votre croissance.');
    expect(source).toContain('Un seul endroit.');
    expect(source).toContain("Créer ma première vidéo");
  });

  it('ne charge plus la landing immersive', () => {
    expect(app).toContain("./pages/LandingPublic");
    expect(app).not.toContain("./pages/LandingImmersive");
  });

  it.each([
    'Supabase', 'Netlify', 'MuAPI', 'FreeLLM', 'Groq', 'Gemini', 'Stripe',
    'abonnement', 'tarif', 'prix', 'USD', 'FCFA', 'react-three-fiber', 'WebGL',
  ])('n’expose pas le terme interdit %s', (term) => {
    expect(source.toLocaleLowerCase('fr')).not.toContain(term.toLocaleLowerCase('fr'));
  });

  it('affiche la réassurance et la protection des données', () => {
    expect(source).toContain('Devis affiché avant chaque génération, aucun coût surprise');
    expect(source).toContain('Vos données sont protégées et accessibles uniquement par vous.');
  });
});
