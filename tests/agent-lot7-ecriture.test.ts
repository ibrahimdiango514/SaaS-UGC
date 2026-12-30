/**
 * Lot 7 — outils d'écriture réels de l'agent + recherche web.
 *
 * L'exécution est testée contre une API métier en mémoire qui mime les
 * catégories réelles : chaque opération doit réellement écrire (ou modifier)
 * l'enregistrement, et les garde-fous des modèles doivent refuser sans rien
 * écrire (paiement > solde, sortie de stock > disponible, contact inconnu).
 */
import { describe, expect, it } from 'vitest';
import type { BusinessModuleRecord } from '../src/business/api';
import { executerPropositionOutil, type ApiExecutionMetier } from '../src/business/agent/execution';
import { preparerAction, validerArguments } from '../src/business/agent/socle/outils';
import {
  completerAvecLecturesOutils,
  analyserResultatsRechercheWeb,
  type MessageBoucleOutils,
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
    const record = this.semer(category, data);
    return { recordId: record.id };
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

function monde() {
  const api = new FauxApi();
  const contact = api.semer('bg_module_crm_contacts', {
    firstName: 'Awa', lastName: 'Traoré', company: 'Atelier', phone: '0600',
    email: 'awa@example.fr', type: 'client', status: 'actif', source: 'saisie',
  }, 'contact-1');
  const creance = api.semer('bg_module_receivables', {
    reference: 'FAC-2026-0001', contactId: 'contact-1', initialAmount: 1000,
    status: 'en_attente', dueDate: '2026-12-01', issuedAt: '2026-11-01',
  }, 'creance-1');
  const produit = api.semer('bg_module_catalog_products', {
    name: 'Riz 25 kg', sku: 'RIZ25', kind: 'produit', active: true,
    trackStock: true, initialStock: 5, unit: 'sac', price: 15000, cost: 12000,
  }, 'prod-1');
  return { api, contact, creance, produit };
}

const opts = (api: FauxApi) => ({ api, today: TODAY });

describe('Lot 7 — exécution réelle des outils d’écriture', () => {
  it('enregistre un paiement valide et refuse un dépassement de solde sans rien écrire', async () => {
    const { api } = monde();
    const ok = await executerPropositionOutil('enregistrer_paiement', {
      creanceId: 'creance-1', montant: 400, date: '2026-12-28', moyen: 'mobile_money', reference: 'TX-1',
    }, 'ws-1', opts(api));
    expect(ok.operation).toBe('creation');
    expect(api.tous('bg_module_receivable_payments')).toHaveLength(1);
    expect(api.tous('bg_module_receivable_payments')[0].data).toMatchObject({
      receivableId: 'creance-1', amount: 400, paidAt: '2026-12-28', method: 'mobile_money', reference: 'TX-1',
    });

    await expect(executerPropositionOutil('enregistrer_paiement', {
      creanceId: 'creance-1', montant: 700, date: '2026-12-28', moyen: 'especes',
    }, 'ws-1', opts(api))).rejects.toThrow(/dépasse le solde/);
    expect(api.tous('bg_module_receivable_payments')).toHaveLength(1);

    // Doublon exact (même référence, montant, date) refusé comme dans Finance.
    await expect(executerPropositionOutil('enregistrer_paiement', {
      creanceId: 'creance-1', montant: 400, date: '2026-12-28', moyen: 'mobile_money', reference: 'TX-1',
    }, 'ws-1', opts(api))).rejects.toThrow(/doublon|identique/i);
  });

  it('enregistre un mouvement de stock et refuse une sortie supérieure au disponible', async () => {
    const { api } = monde();
    await expect(executerPropositionOutil('enregistrer_mouvement_stock', {
      produitId: 'prod-1', type: 'sortie', quantite: 10, motif: 'Vente',
    }, 'ws-1', opts(api))).rejects.toThrow(/Stock insuffisant/);
    expect(api.tous('bg_module_stock_movements')).toHaveLength(0);

    const res = await executerPropositionOutil('enregistrer_mouvement_stock', {
      produitId: 'prod-1', type: 'entree', quantite: 3, motif: 'Réception fournisseur', date: '2026-12-29',
    }, 'ws-1', opts(api));
    expect(res.operation).toBe('creation');
    expect(api.tous('bg_module_stock_movements')[0].data).toMatchObject({
      productId: 'prod-1', type: 'entree', quantity: 3, occurredAt: '2026-12-29',
    });
  });

  it('crée une facture brouillon numérotée avec des lignes réelles, et refuse un contact inconnu', async () => {
    const { api } = monde();
    const res = await executerPropositionOutil('creer_facture', {
      contactId: 'contact-1', devise: 'XOF', echeance: '2027-01-29',
      lignes: [
        { description: 'Riz 25 kg', quantity: 2, unitPrice: 15000 },
        { description: 'Livraison', quantity: 1, unitPrice: 2000 },
      ],
    }, 'ws-1', opts(api));
    expect(res.operation).toBe('creation');
    const facture = api.tous('bg_module_sales_invoices')[0];
    expect(facture.data).toMatchObject({ number: 'FAC-2026-0001', status: 'brouillon', contactId: 'contact-1' });
    expect((facture.data.lines as unknown[]).length).toBe(2);

    await expect(executerPropositionOutil('creer_devis', {
      contactId: 'contact-inconnu',
      lignes: [{ description: 'X', quantity: 1, unitPrice: 100 }],
    }, 'ws-1', opts(api))).rejects.toThrow(/Contact introuvable/);
    expect(api.tous('bg_module_sales_quotes')).toHaveLength(0);
  });

  it('modifie réellement un contact et une tâche (fusion avec la fiche courante)', async () => {
    const { api } = monde();
    const modif = await executerPropositionOutil('modifier_contact', {
      contactId: 'contact-1', telephone: '+223 70 00 00 00', type: 'client',
      prochaineAction: 'Relancer pour le devis', dateProchaineAction: '2027-01-05',
    }, 'ws-1', opts(api));
    expect(modif.operation).toBe('modification');
    expect(api.tous('bg_module_crm_contacts')[0].data).toMatchObject({
      phone: '+223 70 00 00 00', whatsapp: '+223 70 00 00 00', type: 'client',
      nextAction: 'Relancer pour le devis', nextActionAt: '2027-01-05',
      // Champs non touchés conservés.
      firstName: 'Awa', email: 'awa@example.fr',
    });

    const tache = await executerPropositionOutil('creer_tache', {
      titre: 'Appeler Awa', echeance: '2026-12-30', contactId: 'contact-1',
    }, 'ws-1', opts(api));
    const terminee = await executerPropositionOutil('modifier_tache', {
      tacheId: tache.recordId, statut: 'termine', priorite: 'elevee', resultat: 'Vente conclue',
    }, 'ws-1', opts(api));
    expect(terminee.operation).toBe('modification');
    expect(api.tous('bg_module_crm_tasks')[0].data).toMatchObject({
      status: 'termine', priority: 'elevee', outcome: 'Vente conclue', completedAt: TODAY,
    });
  });

  it('consigne une interaction CRM et planifie un rendez-vous (nom repris du contact)', async () => {
    const { api } = monde();
    await executerPropositionOutil('enregistrer_interaction', {
      contactId: 'contact-1', type: 'appel', resume: 'Awa confirme la commande de riz.', date: '2026-12-29',
    }, 'ws-1', opts(api));
    expect(api.tous('bg_module_crm_activities')[0].data).toMatchObject({
      contactId: 'contact-1', type: 'appel', summary: 'Awa confirme la commande de riz.',
    });

    await executerPropositionOutil('planifier_rendez_vous', {
      contactId: 'contact-1', date: '2027-01-06', heure: '10:30', motif: 'Signature du contrat',
    }, 'ws-1', opts(api));
    expect(api.tous('bg2_appointments')[0].data).toMatchObject({
      contactId: 'contact-1', date: '2027-01-06', heure: '10:30', statut: 'prevu',
    });
    expect(String(api.tous('bg2_appointments')[0].data.nom)).toContain('Awa');
  });
});

describe('Lot 7 — schémas des nouveaux outils', () => {
  it('valide les lignes d’un document et rejette les clés inconnues dans une ligne', () => {
    const ok = validerArguments('creer_devis', {
      contactId: 'c1',
      lignes: [{ description: 'Riz', quantity: 2, unitPrice: 15000, discountPct: 5 }],
    });
    expect(ok.valide).toBe(true);
    const ko = validerArguments('creer_devis', {
      contactId: 'c1',
      lignes: [{ description: 'Riz', quantity: 2, unitPrice: 15000, statut: 'paye' }],
    });
    expect(ko.valide).toBe(false);
    expect(ko.erreurs.some((e) => e.champ.includes('statut'))).toBe(true);
    expect(validerArguments('creer_devis', { contactId: 'c1', lignes: [] }).valide).toBe(false);
    expect(validerArguments('creer_devis', {
      contactId: 'c1', lignes: [{ description: 'X', quantity: 0, unitPrice: 1 }],
    }).valide).toBe(false);
  });

  it('prépare les nouveaux outils sans les exécuter (validation toujours requise hors interne)', () => {
    const interaction = preparerAction('enregistrer_interaction', {
      contactId: 'c1', type: 'appel', resume: 'Échange résumé',
    });
    expect(interaction.ok).toBe(true);
    if (interaction.ok) expect(interaction.proposition.decision.validationRequise).toBe(true);

    const stock = preparerAction('enregistrer_mouvement_stock', {
      produitId: 'p1', type: 'ajustement', quantite: -2, motif: 'Casse',
    });
    expect(stock.ok).toBe(true);
  });
});

describe('Lot 7 — recherche web réelle (parseur DuckDuckGo)', () => {
  const fixture = `
    <div class="result">
      <h2 class="result__title"><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.example.ml%2Fprix-riz&amp;rut=abc">Prix du <b>riz</b> au Mali &amp; tendances</a></h2>
      <a class="result__snippet" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.example.ml%2Fprix-riz">Le sac de 25&nbsp;kg se négocie entre 14&#39;000 et 16&#39;000 FCFA.</a>
    </div>
    <div class="result">
      <h2 class="result__title"><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fjournal.example%2Fmarche&amp;rut=def">Marché régional : les cours du riz</a></h2>
      <a class="result__snippet" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fjournal.example%2Fmarche">Analyse des cours sur trois pays.</a>
    </div>`;

  it('extrait titre, URL décodée et extrait nettoyé de chaque résultat', () => {
    const resultats = analyserResultatsRechercheWeb(fixture, 8);
    expect(resultats).toHaveLength(2);
    expect(resultats[0]).toMatchObject({
      titre: 'Prix du riz au Mali & tendances',
      url: 'https://www.example.ml/prix-riz',
      extrait: expect.stringContaining('14\'000'),
    });
    expect(resultats[1].url).toBe('https://journal.example/marche');
  });

  it('donne un tableau vide sur page de blocage (rien n’est fabriqué)', () => {
    expect(analyserResultatsRechercheWeb('<div class="anomaly-modal">captcha</div>', 8)).toEqual([]);
    expect(analyserResultatsRechercheWeb('', 8)).toEqual([]);
  });

  it('la boucle remet les résultats au modèle, qui peut les citer', async () => {
    const messagesVus: MessageBoucleOutils[][] = [];
    let tour = 0;
    const appeler = async (messages: MessageBoucleOutils[]) => {
      messagesVus.push(structuredClone(messages));
      tour += 1;
      if (tour === 1) {
        return {
          content: '',
          inputTokens: 10,
          outputTokens: 5,
          toolCalls: [{ id: 'appel-1', name: 'rechercher_web', arguments: { requete: 'prix du riz au Mali' } }],
        };
      }
      return { content: 'Le sac se négocie entre 14 000 et 16 000 FCFA [1].', inputTokens: 20, outputTokens: 8 };
    };
    const boucle = await completerAvecLecturesOutils(
      [{ role: 'user', content: 'Quel est le prix du riz au Mali ?' }],
      {
        appeler,
        lireEnregistrements: async () => [],
        rechercherContact: async () => [],
        rechercherWeb: async () => [{
          titre: 'Prix du riz au Mali',
          url: 'https://www.example.ml/prix-riz',
          extrait: 'Le sac de 25 kg se négocie entre 14 000 et 16 000 FCFA.',
        }],
      },
    );
    expect(boucle.reponse.content).toContain('14 000');
    expect(boucle.lectures).toEqual([expect.objectContaining({ nom: 'rechercher_web', ok: true })]);
    const secondTour = messagesVus[1] ?? [];
    const messageOutil = secondTour.find((m) => m.role === 'tool');
    expect(messageOutil?.content).toContain('https://www.example.ml/prix-riz');
    expect(messageOutil?.content).not.toContain('erreur');
  });

  it('sans fournisseur configuré, l’outil répond une erreur explicite (zéro invention)', async () => {
    let tour = 0;
    const appeler = async () => {
      tour += 1;
      if (tour === 1) {
        return {
          content: '', inputTokens: 1, outputTokens: 1,
          toolCalls: [{ id: 'a1', name: 'rechercher_web', arguments: { requete: 'actualité du jour' } }],
        };
      }
      return { content: 'Je ne peux pas consulter Internet maintenant.', inputTokens: 2, outputTokens: 2 };
    };
    const boucle = await completerAvecLecturesOutils(
      [{ role: 'user', content: 'Cherche une actualité' }],
      { appeler, lireEnregistrements: async () => [], rechercherContact: async () => [] },
    );
    expect(boucle.lectures[0]?.ok).toBe(false);
  });
});
