/**
 * Parité de l'inventaire des plateformes sociales :
 * - le catalogue frontend (`src/connect/social-platforms.ts`, source de la
 *   section A) et la liste serveur (`logic.ts`) déclarent EXACTEMENT les
 *   mêmes slugs officiels Zernio v2 ;
 * - les plateformes marquées non connectables côté UI (Reddit bloqué,
 *   Snapchat en bêta fermée) sont exactement celles que le serveur refuse ;
 * - le garde « média requis » est cohérent entre l'inventaire et le
 *   constructeur de post serveur.
 *
 * Sources officielles vérifiées le 29 décembre 2026 : guide « Connecting
 * accounts » (tableau des valeurs `platform`) et page /platforms.
 * Aucun appel réseau.
 */
import { describe, expect, it } from 'vitest';
import {
  SOCIAL_CATEGORY_LIBELLES, SOCIAL_FAMILLE_LIBELLES, SOCIAL_PLATFORMS, plateformeParSlug, plateformesConnectables,
} from '../src/connect/social-platforms';
import {
  ZERNIO_PLATFORMS_INDISPONIBLES, ZERNIO_PLATFORM_SLUGS, construireCorpsPost,
  isZernioPlatformConnectable,
} from '../supabase/functions/sorahnex-connect/logic';

describe('inventaire des plateformes sociales (A · Découvrir)', () => {
  it('slugs uniques, complets et identiques entre UI et serveur', () => {
    const slugsUi = SOCIAL_PLATFORMS.map((p) => p.slug);
    expect(new Set(slugsUi).size).toBe(slugsUi.length);
    expect([...slugsUi].sort()).toEqual([...ZERNIO_PLATFORM_SLUGS].sort());
    // 12 sociaux (dont 2 indisponibles) + 4 canaux de discussion = 16.
    expect(SOCIAL_PLATFORMS).toHaveLength(16);
  });

  it('les non-connectables UI sont exactement les refus serveur', () => {
    const nonConnectablesUi = SOCIAL_PLATFORMS.filter((p) => !p.connectable).map((p) => p.slug).sort();
    expect(nonConnectablesUi).toEqual([...ZERNIO_PLATFORMS_INDISPONIBLES].sort());
    expect(nonConnectablesUi).toEqual(['reddit', 'snapchat']);
    for (const p of SOCIAL_PLATFORMS) {
      expect(isZernioPlatformConnectable(p.slug), p.slug).toBe(p.connectable);
    }
    expect(plateformesConnectables()).toHaveLength(14);
  });

  it('chaque plateforme est présentable honnêtement (nom, accroche, catégorie)', () => {
    for (const p of SOCIAL_PLATFORMS) {
      expect(p.nom.length, p.slug).toBeGreaterThan(0);
      expect(p.accroche.length, p.slug).toBeGreaterThanOrEqual(10);
      expect(SOCIAL_CATEGORY_LIBELLES[p.categorie], p.slug).toBeTruthy();
      if (!p.connectable) expect(p.restriction, p.slug).toBeTruthy();
    }
  });

  it('média requis : parité inventaire ↔ construireCorpsPost serveur', () => {
    for (const p of SOCIAL_PLATFORMS) {
      if (!p.connectable) continue;
      const sansMedia = () => construireCorpsPost({
        content: 'Test', destinations: [{ platform: p.slug, accountId: 'acc_1' }], mode: 'now',
      });
      if (p.mediaRequis) {
        expect(sansMedia, p.slug).toThrow(/exige une image ou une vidéo/);
      } else {
        expect(sansMedia, p.slug).not.toThrow();
      }
    }
  });

  it('familles (Phase 4) : messagerie = canaux, publication = YouTube + Google Business', () => {
    for (const p of SOCIAL_PLATFORMS) {
      expect(SOCIAL_FAMILLE_LIBELLES[p.famille], p.slug).toBeTruthy();
      if (p.famille === 'messagerie') expect(p.publication, p.slug).toBe('canal');
      else if (p.connectable) expect(p.publication, p.slug).toBe('complete');
    }
    expect(SOCIAL_PLATFORMS.filter((p) => p.famille === 'messagerie')).toHaveLength(4);
    expect(SOCIAL_PLATFORMS.filter((p) => p.famille === 'plateforme-publication').map((p) => p.slug).sort())
      .toEqual(['googlebusiness', 'youtube']);
    expect(SOCIAL_PLATFORMS.filter((p) => p.famille === 'reseau-social')).toHaveLength(10);
  });

  it('opérations documentées : renseignées pour les connectables, vides pour les indisponibles', () => {
    for (const p of SOCIAL_PLATFORMS) {
      if (p.connectable) expect(p.operations.length, p.slug).toBeGreaterThan(0);
      else expect(p.operations, p.slug).toEqual([]);
    }
  });

  it('LinkedIn prend en charge les commentaires (mentionAuthor officiel)', () => {
    expect(plateformeParSlug('linkedin')?.commentaires).toBe(true);
  });
});
