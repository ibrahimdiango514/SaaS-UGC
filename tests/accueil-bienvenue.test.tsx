// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

import {
  BIBLIOTHEQUE_BIENVENUE, appliquerContexte, choisirMessage, momentDeLaJournee,
  type ContexteBienvenue,
} from '../src/components/accueil/messages-bienvenue';
import { MessageBienvenue } from '../src/components/accueil/MessageBienvenue';

/**
 * Message de bienvenue — bibliothèque PROVISOIRE : le propriétaire valide les
 * textes avant intégration publique. Ces tests vérifient le comportement, pas
 * la formulation définitive.
 */
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const bibliotheque = read('../src/components/accueil/messages-bienvenue.ts');
const composant = read('../src/components/accueil/MessageBienvenue.tsx');

const contexte = (over: Partial<ContexteBienvenue> = {}): ContexteBienvenue => ({
  prenom: 'Awa', espace: 'hub', moment: 'matin', ...over,
});

vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({ profile: { display_name: 'Awa Traoré' } }),
}));

beforeEach(() => { window.sessionStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('bibliothèque des messages — statut et honnêteté', () => {
  it('chaque texte est marqué PROVISOIRE', () => {
    expect(BIBLIOTHEQUE_BIENVENUE.length).toBeGreaterThan(3);
    for (const message of BIBLIOTHEQUE_BIENVENUE) expect(message.statut).toBe('PROVISOIRE');
    expect(bibliotheque).toContain('PROVISOIRE');
  });

  it('aucun chiffre inventé, aucun prix, aucune promesse de résultat', () => {
    for (const message of BIBLIOTHEQUE_BIENVENUE) {
      expect(message.texte).not.toMatch(/\d/);
      expect(message.texte).not.toMatch(/€|\$|FCFA|USD|EUR|abonnement|prix/i);
      expect(message.texte).not.toMatch(/garanti|doubl|augment|explos|\+\s?\d/i);
      expect(message.texte).not.toMatch(/supabase|netlify|muapi/i);
    }
  });
});

describe('combinaison — sans répétition immédiate', () => {
  it('ne ressort jamais le message qui vient d’être affiché', () => {
    const premier = choisirMessage(contexte(), null, () => 0)!;
    for (const tirage of [0, 0.3, 0.7, 0.99]) {
      const suivant = choisirMessage(contexte(), premier.id, () => tirage)!;
      expect(suivant.id).not.toBe(premier.id);
    }
  });

  it('reste dans les messages compatibles avec l’espace', () => {
    for (const espace of ['hub', 'studio', 'business'] as const) {
      const message = choisirMessage(contexte({ espace }), null, () => 0.5)!;
      expect(message.espaces).toContain(espace);
    }
  });
});

describe('adaptation au contexte — sans invention', () => {
  it('utilise le prénom quand il existe, et le retire proprement sinon', () => {
    expect(appliquerContexte('Bonjour{prenom}. Vos espaces sont prêts.', contexte())).toBe('Bonjour Awa. Vos espaces sont prêts.');
    expect(appliquerContexte('Bonjour{prenom}. Vos espaces sont prêts.', contexte({ prenom: null }))).toBe('Bonjour. Vos espaces sont prêts.');
  });

  it('déduit le moment de la journée d’une heure réelle seulement', () => {
    expect(momentDeLaJournee(new Date('2026-11-30T08:00:00'))).toBe('matin');
    expect(momentDeLaJournee(new Date('2026-11-30T14:00:00'))).toBe('apres-midi');
    expect(momentDeLaJournee(new Date('2026-11-30T21:00:00'))).toBe('soir');
  });

  it('n’invente pas de prénom quand le profil n’en donne aucun', () => {
    const message = choisirMessage(contexte({ prenom: null }), null, () => 0)!;
    const texte = appliquerContexte(message.texte, contexte({ prenom: null }));
    expect(texte).not.toMatch(/Bonjour\s+[A-ZÉÈ]/);
  });
});

describe('affichage — une fois par session, sans popup', () => {
  it('affiche un message au premier rendu, puis plus rien dans la même session', () => {
    const { unmount } = render(<MessageBienvenue espace="hub" />);
    expect(screen.getByTestId('message-bienvenue')).toBeTruthy();
    unmount();
    render(<MessageBienvenue espace="hub" />);
    expect(screen.queryByTestId('message-bienvenue')).toBeNull();
  });

  it('n’utilise ni fenêtre modale, ni portail, ni superposition', () => {
    expect(composant).not.toMatch(/createPortal|role="dialog"|aria-modal|fixed inset-0|z-\[?9\d/);
    render(<MessageBienvenue espace="hub" />);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(screen.getByTestId('message-bienvenue').getAttribute('role')).toBe('status');
  });

  it('ne s’impose pas au-dessus du contenu : c’est un bandeau dans la page', () => {
    render(<MessageBienvenue espace="hub" />);
    const bandeau = screen.getByTestId('message-bienvenue');
    expect(bandeau.className).not.toContain('fixed');
    expect(bandeau.className).not.toContain('absolute');
  });
});
