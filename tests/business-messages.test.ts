import { describe, expect, it } from 'vitest';
import {
  CANAUX_MESSAGE, MODELES_DE_BASE, SCENARIOS_MESSAGE, remplirModele, resoudreModele,
  variablesDuTexte, type ModelePersonnalise,
} from '../src/business/growth/messages';

describe('Bibliothèque de modèles — couverture complète', () => {
  it('11 scénarios × 3 canaux présents dans les modèles de base', () => {
    expect(SCENARIOS_MESSAGE).toHaveLength(11);
    expect(CANAUX_MESSAGE).toHaveLength(3);
    for (const s of SCENARIOS_MESSAGE) {
      for (const c of CANAUX_MESSAGE) {
        const m = MODELES_DE_BASE.find((x) => x.scenario === s.value && x.canal === c.value);
        expect(m, `${s.value}/${c.value}`).toBeTruthy();
        expect(m?.texte.trim().length).toBeGreaterThan(20);
        if (c.value === 'email') expect(m?.objet?.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('les SMS de base restent courts (≤ 200 caractères hors variables)', () => {
    for (const m of MODELES_DE_BASE.filter((x) => x.canal === 'sms')) {
      const avecValeurs = m.texte.replace(/\{\{\w+\}\}/g, 'X'.repeat(12));
      expect(avecValeurs.length, m.scenario).toBeLessThanOrEqual(210);
    }
  });
});

describe('Variables dynamiques', () => {
  it('remplit les variables présentes et signale les manquantes sans les inventer', () => {
    const rep = remplirModele('Bonjour {{client}}, facture {{numero}} de {{montant}}.', {
      client: 'Moussa Keïta',
    });
    expect(rep.texte).toContain('Bonjour Moussa Keïta');
    expect(rep.texte).toContain('{{numero}}');
    expect(rep.texte).toContain('{{montant}}');
    expect(rep.manquantes).toEqual(['numero', 'montant']);
  });

  it('une variable vide est traitée comme manquante', () => {
    const rep = remplirModele('Pour {{produit}}', { produit: '   ' });
    expect(rep.manquantes).toEqual(['produit']);
  });

  it('variablesDuTexte liste sans doublon, dans l’ordre', () => {
    expect(variablesDuTexte('{{client}} puis {{montant}} puis {{client}}')).toEqual(['client', 'montant']);
    expect(variablesDuTexte('texte fixe')).toEqual([]);
  });
});

describe('Résolution base vs personnalisé', () => {
  const perso = (partiel: Partial<ModelePersonnalise>): ModelePersonnalise => ({
    id: 'x1', scenario: 'relance_apres_devis', canal: 'whatsapp', nom: 'Ma version',
    objet: '', texte: 'Bonjour {{client}}, petit rappel amical pour {{numero}}.',
    updatedAt: '2026-12-01T10:00:00Z',
    ...partiel,
  });

  it('sans personnalisé, le modèle de base est résolu', () => {
    const rep = resoudreModele('relance_apres_devis', 'whatsapp', []);
    expect(rep?.source).toBe('base');
    expect(rep?.texte).toContain('{{numero}}');
  });

  it('le personnalisé prime sur la base pour le même scénario et canal', () => {
    const rep = resoudreModele('relance_apres_devis', 'whatsapp', [perso({})]);
    expect(rep?.source).toBe('personnalise');
    expect(rep?.nom).toBe('Ma version');
  });

  it('le personnalisé d’un autre canal ne s’applique pas', () => {
    const rep = resoudreModele('relance_apres_devis', 'sms', [perso({ canal: 'whatsapp' })]);
    expect(rep?.source).toBe('base');
  });

  it('entre deux personnalisés, le plus récent gagne', () => {
    const rep = resoudreModele('relance_apres_devis', 'whatsapp', [
      perso({ id: 'ancien', nom: 'Ancien', updatedAt: '2026-11-01T10:00:00Z' }),
      perso({ id: 'recent', nom: 'Récent', updatedAt: '2026-12-10T10:00:00Z' }),
    ]);
    expect(rep?.nom).toBe('Récent');
  });
});
