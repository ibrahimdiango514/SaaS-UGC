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

describe('landing — narration immersive en six temps', () => {
  it('hero, Studio, Grow, ensemble, bénéfices, FAQ, CTA final — dans l’ordre', () => {
    // Refonte immersive (2026-12-31) : l'ordre est celui de la narration
    // demandée — entrée spectaculaire, Studio, Grow, complémentarité,
    // bénéfices concrets, questions fréquentes, appel à l'action final.
    // Le balisage seul (commentaires d'en-tête exclus) sert à juger l'ordre.
    const balisage = landing.slice(landing.indexOf('export default function LandingPublic'));
    const hero = balisage.indexOf("visuelParId('hero-immersif')");
    const studio = balisage.indexOf('id="studio"');
    const grow = balisage.indexOf('id="business"');
    const ensemble = balisage.indexOf('id="ensemble"');
    const benefices = balisage.indexOf('id="benefices"');
    const faq = balisage.indexOf('id="faq"');
    const finalCta = balisage.indexOf('Passez de l’idée');
    expect(hero).toBeGreaterThan(-1);
    expect(hero).toBeLessThan(studio);
    expect(studio).toBeLessThan(grow);
    expect(grow).toBeLessThan(ensemble);
    expect(ensemble).toBeLessThan(benefices);
    expect(benefices).toBeLessThan(faq);
    expect(faq).toBeLessThan(finalCta);
  });

  it('le CTA est répété, jamais un bouton orphelin sans destination', () => {
    const occurrences = landing.match(/<PrimaryCta/g) ?? [];
    expect(occurrences.length).toBeGreaterThanOrEqual(4);
    expect(landing).toContain('to="/inscription"');
  });

  it('le hero porte un visuel d’ambiance décrit, avec sa mention', () => {
    // Refonte immersive : le visuel du hero vient du catalogue des six
    // visuels (source unique, vérifié dans landing-visuels-lot-a).
    expect(landing).toContain("visuelParId('hero-immersif')");
    expect(landing).toMatch(/alt=\{[^}]*\.alt\}/);
    // Aucune image distante : uniquement des fichiers locaux de la vitrine.
    expect(landing).not.toMatch(/<img[^>]+src="https?:/);
    expect(landing).not.toMatch(/src="https?:/);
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

describe('accueil après connexion — deux espaces, pas de listes', () => {
  const cartes = read('../src/components/spaces/CartesEspaces.tsx');

  it('les deux blocs de l’accueil viennent d’une seule définition partagée', () => {
    // Une seule source pour l'accueil connecté. La landing publique a sa
    // narration dédiée depuis la refonte immersive : elle ne consomme plus
    // ce composant, mais les visuels restent déclarés dans landingAssets.
    expect(home).toContain("from '../components/spaces/CartesEspaces'");
    expect(cartes).toContain('data-testid={`espace-${espace.id}`}');
    expect(home).toContain('lg:grid-cols-2');
    // Sur téléphone, les deux blocs s'empilent : une seule colonne avant `lg`.
    expect(home).not.toContain('md:grid-cols-2');
    // Aucune carte générique vide : chaque bloc porte son visuel et son entrée.
    expect(cartes).toContain('<img');
    expect(cartes).toContain('{espace.entree.label}');
  });

  it('aucune liste de puces dans les blocs d’espace', () => {
    for (const source of [home, cartes]) {
      expect(source).not.toMatch(/<ul[\s>]/);
      expect(source).not.toMatch(/<ol[\s>]/);
    }
    // La landing garde sa liste de réassurance dans la section bénéfices.
    expect(landing).toContain('reassurance.map');
  });

  it('un titre, une phrase courte et un seul bouton par espace', () => {
    const definition = cartes.slice(cartes.indexOf('export const ESPACES'));
    // Un titre par espace (deux entrées), une phrase, une entrée.
    expect(definition.match(/titre: '/g)?.length).toBe(2);
    expect(definition.match(/phrase: '/g)?.length).toBe(2);
    expect(definition.match(/entree: \{ to:/g)?.length).toBe(2);
    // Les phrases tiennent en une ligne de lecture.
    for (const phrase of definition.match(/phrase: '([^']+)'/g) ?? []) {
      expect(phrase.length).toBeLessThan(100);
    }
    // Aucune description longue ni avertissement d'aide dans les blocs.
    expect(definition).not.toMatch(/description:|fonctionnalité|liste des/);
  });

  it('aucun chiffre ni résultat inventé sur la page d’accueil', () => {
    expect(home).not.toMatch(/\d+\s?(?:clients|ventes|vidéos|%|prospects)/i);
    expect(home).not.toMatch(/€|\$\s?\d|FCFA|USD|EUR/);
  });
});
