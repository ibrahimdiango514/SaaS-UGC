import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Garde-fous des lots 2 à 5 de la refonte publique.
 *
 * Le contenu vérifié ici est celui qui engage le propriétaire : structure de la
 * landing, écran unique d'inscription/connexion, emplacements de visuels, et
 * absence de toute donnée inventée (chiffres, prix, témoignages, résultats).
 */
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const landing = read('../src/pages/LandingPublic.tsx');
const login = read('../src/pages/Login.tsx');
const signup = read('../src/pages/Signup.tsx');
const shell = read('../src/components/AuthShell.tsx');
const stage = read('../src/components/auth/AuthStage.tsx');
const home = read('../src/pages/Home.tsx');

describe('landing — cinq blocs, dans l’ordre', () => {
  it('hero, « Le vrai problème », démonstration, réassurance, CTA répété', () => {
    // Le balisage seul (commentaires d'en-tête exclus) pour juger de l'ordre.
    const balisage = landing.slice(landing.indexOf('export default function LandingPublic'));
    const hero = balisage.indexOf('Visuel d’ambiance');
    const probleme = balisage.indexOf('Le vrai problème');
    const demo = balisage.indexOf('Démonstration');
    const reassurance = balisage.indexOf('Réassurance');
    const finalCta = balisage.indexOf('Passez de l’idée à l’action');
    expect(hero).toBeGreaterThan(-1);
    expect(hero).toBeLessThan(probleme);
    expect(probleme).toBeLessThan(demo);
    expect(demo).toBeLessThan(reassurance);
    expect(reassurance).toBeLessThan(finalCta);
  });

  it('le CTA est répété, jamais un bouton orphelin sans destination', () => {
    const occurrences = landing.match(/<PrimaryCta/g) ?? [];
    expect(occurrences.length).toBeGreaterThanOrEqual(4);
    expect(landing).toContain('to="/inscription"');
  });

  it('le hero porte un visuel d’ambiance décrit, avec sa mention', () => {
    // LOT A validé : le visuel du hero est livré, décrit et annoncé comme généré.
    expect(landing).toContain('/landing/visuels/equipe-tournage.webp');
    expect(landing).toContain('Illustration générée');
    expect(landing).toMatch(/alt="[^"]{40,}"/);
    // Aucune image distante : uniquement des fichiers locaux de la vitrine.
    expect(landing).not.toMatch(/<img[^>]+src="https?:/);
  });

  it('aucun chiffre inventé, aucun prix, aucun témoignage', () => {
    expect(landing).not.toMatch(/\d+\s?(?:clients|utilisateurs|vidéos|entreprises)/i);
    expect(landing).not.toMatch(/\+\s?\d+\s?%/);
    expect(landing).not.toMatch(/€|\$\s?\d|FCFA|USD|EUR/);
    const balisage = landing.slice(landing.indexOf('export default function LandingPublic'));
    expect(balisage).not.toMatch(/abonnement|par mois|\/mois/i);
    expect(landing).not.toMatch(/témoignage|avis clients|ils nous font confiance/i);
    expect(landing).not.toMatch(/supabase|netlify|muapi|three\.?js/i);
  });
});

describe('inscription et connexion — un seul écran, très simple', () => {
  it('ni étapes, ni progression multi-écrans', () => {
    for (const page of [login, signup]) {
      expect(page).not.toContain('AuthSteps');
      expect(page).not.toMatch(/Étape\s?\d/);
      expect(page).not.toMatch(/goNext|step\+\+|currentStep/);
    }
  });

  it('aucun nom technique dans les écrans d’authentification', () => {
    const sources = `${login}\n${signup}\n${shell}\n${stage}`.toLowerCase();
    for (const terme of ['supabase', 'netlify', 'muapi', 'freellm', 'groq', 'gemini', 'stripe', 'rls']) {
      expect(sources).not.toContain(terme);
    }
  });

  it('les deux écrans montrent un emplacement de visuel, sans image de remplissage', () => {
    expect(stage).toContain('data-testid="emplacement-visuel-auth"');
    expect(stage).toContain("variant === 'enter' ? 'auth-connexion' : variant === 'secure' ? 'auth-securite' : 'auth-inscription'");
    expect(stage).not.toMatch(/<img\s/);
    // La scène animée 3D n'est plus utilisée par la coquille.
    expect(stage).not.toContain('AuthScene');
    expect(shell).toContain('<AuthStage variant={variant} />');
  });
});

describe('accueil après connexion — deux espaces, pas de cartes', () => {
  it('deux sections plein écran, sans conteneur en carte', () => {
    expect(home).toContain('data-testid={`espace-${espace.id}`}');
    expect(home).toContain('lg:grid-cols-2');
    expect(home).toContain('lg:min-h-[calc(100dvh-11rem)]');
    // Aucune carte arrondie générique autour de chaque espace.
    expect(home).not.toMatch(/rounded-\[1\.8rem\]|rounded-3xl border p-5|Card/);
  });

  it('les compositions provisoires sont isolées et décoratives', () => {
    expect(home).toContain("from '../components/spaces/CompositionsProvisoires'");
    const compositions = read('../src/components/spaces/CompositionsProvisoires.tsx');
    expect(compositions).toContain('aria-hidden="true"');
    // Aucun texte porteur d'information dans les compositions.
    expect(compositions).not.toMatch(/>[A-Za-zÀ-ÿ][^<{]{2,}</);
    expect(compositions).not.toMatch(/<img\s|\.webp|\.avif|\.png/);
  });

  it('aucun chiffre ni résultat inventé sur la page d’accueil', () => {
    expect(home).not.toMatch(/\d+\s?(?:clients|ventes|vidéos|%|prospects)/i);
    expect(home).not.toMatch(/€|\$\s?\d|FCFA|USD|EUR/);
  });
});
