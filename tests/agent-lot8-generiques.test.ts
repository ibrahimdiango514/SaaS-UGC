/**
 * Lot 8 — agent généraliste : outils génériques de modules + Studio dynamique.
 *
 * Preuves verrouillées ici :
 * - le socle valide les objets de données bornés (profondeur, clés
 *   dangereuses) et la liste blanche des catégories inscriptibles ;
 * - l'exécution écrit RÉELLEMENT (création scopée, modification par fusion
 *   après relecture) et refuse hors liste blanche sans rien écrire ;
 * - l'Edge normalise les propositions génériques (catégorie dynamique,
 *   données aplaties et bornées) et expose la découverte Studio comme
 *   lecture : sans dépendance Studio, erreur explicite — jamais de
 *   catalogue ni de prix inventés ;
 * - parité des listes blanches socle ↔ Edge.
 */
import { describe, expect, it } from 'vitest';
import type { BusinessModuleRecord } from '../src/business/api';
import { executerPropositionOutil, type ApiExecutionMetier } from '../src/business/agent/execution';
import { CATEGORIES_ECRIVABLES, validerArguments } from '../src/business/agent/socle/outils';
import {
  CATEGORIES_ECRIVABLES_EDGE,
  OUTILS_LECTURE_MODELE,
  OUTILS_MODELE,
  executerLectureOutil,
  normalizeToolProposalArguments,
  type DependancesBoucleOutils,
} from '../supabase/functions/business-grow/intelligence.ts';

const TODAY = '2026-12-29';

class FauxApi implements ApiExecutionMetier {
  base = new Map<string, BusinessModuleRecord[]>();
  compteur = 0;

  semer(category: string, data: Record<string, unknown>, id?: string): BusinessModuleRecord {
    const record: BusinessModuleRecord = {
      id: id ?? `rec-${++this.compteur}`,
      category,
      data,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    };
    const liste = this.base.get(category) ?? [];
    liste.push(record);
    this.base.set(category, liste);
    return record;
  }

  async listModuleRecords(category: string) {
    return { records: [...(this.base.get(category) ?? [])] };
  }

  async createModuleRecord(category: string, data: Record<string, unknown>) {
    return { recordId: this.semer(category, data).id };
  }

  async updateModuleRecord(category: string, recordId: string, data: Record<string, unknown>) {
    const liste = this.base.get(category) ?? [];
    const index = liste.findIndex((r) => r.id === recordId);
    if (index < 0) throw new Error('introuvable');
    liste[index] = { ...liste[index], data };
    return true;
  }

  tous(category: string): BusinessModuleRecord[] {
    return this.base.get(category) ?? [];
  }
}

describe('Socle — validation des outils génériques de modules', () => {
  it('accepte une création dans un module de la liste blanche', () => {
    const resultat = validerArguments('creer_enregistrement_module', {
      categorie: 'bg2_appointments',
      donnees: { nom: 'Visite client', date: '2026-12-30' },
    });
    expect(resultat.valide).toBe(true);
  });

  it('refuse une catégorie hors liste blanche', () => {
    const resultat = validerArguments('creer_enregistrement_module', {
      categorie: 'bg_module_agent_journal',
      donnees: { statut: 'piège' },
    });
    expect(resultat.valide).toBe(false);
    expect(resultat.erreurs.some((e) => e.champ === 'categorie')).toBe(true);
  });

  it('refuse les clés dangereuses et les objets trop profonds', () => {
    const proto = validerArguments('creer_enregistrement_module', {
      categorie: 'bg2_appointments',
      donnees: JSON.parse('{"__proto__":{"x":1}}'),
    });
    expect(proto.valide).toBe(false);
    const profond = validerArguments('creer_enregistrement_module', {
      categorie: 'bg2_appointments',
      donnees: { a: { b: { c: { d: { e: { f: 1 } } } } } },
    });
    expect(profond.valide).toBe(false);
  });

  it('exige un enregistrementId pour la modification', () => {
    const resultat = validerArguments('modifier_enregistrement_module', {
      categorie: 'bg2_appointments',
      donnees: { nom: 'Nouveau nom' },
    });
    expect(resultat.valide).toBe(false);
    expect(resultat.erreurs.some((e) => e.champ === 'enregistrementId')).toBe(true);
  });
});

describe('Exécution réelle des outils génériques', () => {
  it('crée l’enregistrement dans le module choisi', async () => {
    const api = new FauxApi();
    const resultat = await executerPropositionOutil(
      'creer_enregistrement_module',
      { categorie: 'bg2_tour_visits', donnees: { lieu: 'Marché central', statut: 'planifiee' } },
      'ws-1', { api, today: TODAY, dedupeKey: 'msg-1' },
    );
    expect(resultat.recordId).toBeTruthy();
    expect(resultat.categorie).toBe('bg2_tour_visits');
    expect(api.tous('bg2_tour_visits')).toHaveLength(1);
    expect(api.tous('bg2_tour_visits')[0].data).toMatchObject({ lieu: 'Marché central' });
  });

  it('refuse hors liste blanche sans rien écrire', async () => {
    const api = new FauxApi();
    await expect(executerPropositionOutil(
      'creer_enregistrement_module',
      { categorie: 'table_inventee', donnees: { x: 1 } },
      'ws-1', { api, today: TODAY, dedupeKey: 'msg-1' },
    )).rejects.toThrow(/non inscriptible/);
    expect(api.tous('table_inventee')).toHaveLength(0);
  });

  it('modifie par fusion avec la fiche courante relue', async () => {
    const api = new FauxApi();
    const seme = api.semer('bg2_appointments', { nom: 'Ancien nom', lieu: 'Bureau', statut: 'planifie' });
    const resultat = await executerPropositionOutil(
      'modifier_enregistrement_module',
      { categorie: 'bg2_appointments', enregistrementId: seme.id, donnees: { nom: 'Nouveau nom' } },
      'ws-1', { api, today: TODAY, dedupeKey: 'msg-1' },
    );
    expect(resultat.operation).toBe('modification');
    expect(api.tous('bg2_appointments')[0].data).toMatchObject({ nom: 'Nouveau nom', lieu: 'Bureau', statut: 'planifie' });
  });

  it('refuse de modifier un enregistrement introuvable', async () => {
    const api = new FauxApi();
    await expect(executerPropositionOutil(
      'modifier_enregistrement_module',
      { categorie: 'bg2_appointments', enregistrementId: 'inexistant', donnees: { nom: 'X' } },
      'ws-1', { api, today: TODAY, dedupeKey: 'msg-1' },
    )).rejects.toThrow(/introuvable/);
  });
});

describe('Edge — normalisation des propositions génériques', () => {
  it('aplatit les données, pose la catégorie dynamique et borne les clés', () => {
    const argumentsNormalises = normalizeToolProposalArguments('propose_business_action', {
      outil: 'creer_enregistrement_module',
      resume: 'Créer un rendez-vous chez le client.',
      donnees: {
        categorie: 'bg2_appointments',
        donnees: { nom: 'Visite', piege: JSON.parse('{"__proto__":1}') },
      },
    }, '');
    expect(argumentsNormalises.categorie).toBe('bg2_appointments');
    expect(argumentsNormalises.donnees).toMatchObject({ nom: 'Visite' });
    expect(JSON.stringify(argumentsNormalises.donnees)).not.toContain('__proto__');
    expect(argumentsNormalises.execute).toBe(false);
  });

  it('refuse une catégorie inventée côté Edge (liste blanche re-vérifiée)', () => {
    const argumentsNormalises = normalizeToolProposalArguments('propose_business_action', {
      outil: 'modifier_enregistrement_module',
      resume: 'Modifier.',
      donnees: { categorie: 'invente', enregistrementId: 'abc', donnees: { nom: 'X' } },
    }, '');
    expect(argumentsNormalises.categorie).toBe('');
    expect(argumentsNormalises.donnees).toMatchObject({ enregistrementId: 'abc', nom: 'X' });
  });

  it('la liste blanche Edge est identique à celle du socle', () => {
    expect([...CATEGORIES_ECRIVABLES_EDGE].sort()).toEqual([...CATEGORIES_ECRIVABLES].sort());
  });
});

describe('Edge — découverte Studio dynamique (lectures)', () => {
  const dependancesMinimales = (): DependancesBoucleOutils => ({
    appeler: async () => ({ content: '', toolCalls: [], inputTokens: 0, outputTokens: 0 }),
    lireEnregistrements: async () => [],
    rechercherContact: async () => [],
  });

  it('déclare decouvrir_studio et devis_studio comme outils de lecture', () => {
    const noms = OUTILS_MODELE.map((o) => o.name);
    expect(noms).toContain('decouvrir_studio');
    expect(noms).toContain('devis_studio');
    expect(OUTILS_LECTURE_MODELE.has('decouvrir_studio')).toBe(true);
    expect(OUTILS_LECTURE_MODELE.has('devis_studio')).toBe(true);
  });

  it('sans dépendance Studio, répond une indisponibilité explicite (rien d’inventé)', async () => {
    const contenu = await executerLectureOutil(
      { id: '1', name: 'decouvrir_studio', arguments: { categorie: 'video' } },
      dependancesMinimales(),
    );
    expect(contenu).toContain('erreur');
    expect(contenu).toContain('catalogue Studio');
  });

  it('avec dépendance, remet les modèles réels et la consigne operational', async () => {
    const dependances = dependancesMinimales();
    dependances.decouvrirStudio = async (requete) => ({
      total: 1,
      modeles: [{ model_id: 'm1', display_name: 'Vidéo X', operational: true, blockers: [] }],
      recu: requete,
    });
    const contenu = await executerLectureOutil(
      { id: '1', name: 'decouvrir_studio', arguments: { categorie: 'video', limite: 5 } },
      dependances,
    );
    expect(contenu).toContain('Vidéo X');
    expect(contenu).toContain('operational=true');
    expect(contenu).toContain('m1');
  });

  it('devis_studio sans modele_id est refusé avant tout appel', async () => {
    let appele = false;
    const dependances = dependancesMinimales();
    dependances.devisStudio = async () => { appele = true; return {}; };
    const contenu = await executerLectureOutil(
      { id: '1', name: 'devis_studio', arguments: {} },
      dependances,
    );
    expect(contenu).toContain('erreur');
    expect(appele).toBe(false);
  });

  it('devis_studio transmet le modèle et les paramètres bornés', async () => {
    const dependances = dependancesMinimales();
    let recu: { modeleId: string; parametres: Record<string, unknown> } | null = null;
    dependances.devisStudio = async (requete) => {
      recu = requete;
      return { quote_id: 'q1', credits: 42, expires_at: '2026-12-29T10:00:00Z' };
    };
    const contenu = await executerLectureOutil(
      { id: '1', name: 'devis_studio', arguments: { modele_id: 'm1', parametres: { prompt: 'Un chat', duree: 5 } } },
      dependances,
    );
    expect(contenu).toContain('q1');
    expect(contenu).toContain('42');
    expect(recu).toMatchObject({ modeleId: 'm1', parametres: { prompt: 'Un chat', duree: 5 } });
  });
});
