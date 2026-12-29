import { describe, expect, it } from 'vitest';
import { composerScriptVideo } from '../src/business/agent/moteurLocal';
import { libelleStatutDemandeStudio, mediaDepuisDemande } from '../src/businessgrow/AgentIA';
import type { StudioContentRequest } from '../src/studio/runtime/contentRequests';

describe('Script vidéo proposé depuis le brief', () => {
  it('assemble accroche, angle et appel à l’action dans l’ordre', () => {
    const script = composerScriptVideo({
      product: 'Huile d’argan',
      hook: '« Huile d’argan » : ce que nos clients achètent le plus',
      angle: 'Montrer pourquoi ce produit est le plus vendu, sans promesse chiffrée.',
      cta: 'Découvrir le produit',
      summary: 'Boutique Démo met en avant « Huile d’argan ».',
    });
    expect(script).toContain('1. Accroche — « Huile d’argan »');
    expect(script).toContain('2. Démonstration — Montrer pourquoi');
    expect(script).toContain('4. Appel à l’action — Découvrir le produit');
    expect(script.indexOf('1. Accroche')).toBeLessThan(script.indexOf('4. Appel'));
  });

  it('ne fabrique aucun chiffre quand le brief est pauvre', () => {
    const script = composerScriptVideo({ product: 'Savon artisanal' });
    expect(script).toContain('« Savon artisanal » : à quoi ça sert vraiment');
    expect(script).not.toMatch(/\d+\s*%|\d+\s*€|\d+\s*clients satisfaits/i);
  });

  it('gère un brief vide sans planter', () => {
    const script = composerScriptVideo({});
    expect(script).toContain('Script proposé');
    expect(script).toContain('votre produit');
  });
});

describe('Statuts des demandes Studio', () => {
  it('libellés honnêtes pour chaque statut serveur', () => {
    expect(libelleStatutDemandeStudio('submitted')).toBe('Envoyée à Studio');
    expect(libelleStatutDemandeStudio('accepted')).toBe('Acceptée par Studio');
    expect(libelleStatutDemandeStudio('in_progress')).toBe('Génération en cours dans Studio');
    expect(libelleStatutDemandeStudio('completed')).toBe('Vidéo terminée dans Studio');
    expect(libelleStatutDemandeStudio('cancelled')).toBe('Annulée');
  });
});

describe('Récupération du média produit', () => {
  const demande = (partiel: Partial<StudioContentRequest>): StudioContentRequest => ({
    id: 'r1', user_id: 'u', workspace_id: 'w', source: 'business_grow',
    brief: {}, status: 'completed', linked_job_id: null, linked_file_ids: [],
    note: null, created_at: '2026-12-20T10:00:00Z', updated_at: '2026-12-20T10:00:00Z',
    ...partiel,
  });

  it('extrait l’URL réelle du premier fichier produit', () => {
    const media = mediaDepuisDemande(demande({
      linked_file_ids: ['f1'],
      linked_outputs: [{ id: 'f1', name: 'riz-ugc.mp4', url: 'https://studio.exemple.test/riz-ugc.mp4' }],
    }));
    expect(media.url).toBe('https://studio.exemple.test/riz-ugc.mp4');
    expect(media.nom).toBe('riz-ugc.mp4');
  });

  it('sans URL exploitable, aucune URL n’est inventée', () => {
    const media = mediaDepuisDemande(demande({
      linked_file_ids: ['fichier-abc'],
      linked_outputs: [{ id: 'fichier-abc', name: 'video.mp4' }],
    }));
    expect(media.url).toBe('');
    expect(media.nom).toBe('fichier Studio fichier-abc');
  });

  it('demande sans fichier : média vide', () => {
    const media = mediaDepuisDemande(demande({}));
    expect(media).toEqual({ url: '', nom: '' });
  });
});
