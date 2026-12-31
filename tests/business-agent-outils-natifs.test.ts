import { describe, expect, it, vi } from 'vitest';
import {
  CATEGORIES_LISIBLES,
  OUTILS_LECTURE_MODELE,
  OUTILS_MODELE,
  completerAvecLecturesOutils,
  executerLectureOutil,
  propositionDepuisAppelOutil,
  type DependancesBoucleOutils,
} from '../supabase/functions/business-grow/intelligence';
import type { AiToolCall } from '../supabase/functions/_shared/ai-core/types';

const appel = (name: string, args: Record<string, unknown>, id = 'call-1'): AiToolCall => ({ id, name, arguments: args });

function dependances(overrides: Partial<DependancesBoucleOutils> = {}): DependancesBoucleOutils {
  return {
    appeler: vi.fn(async () => ({ content: 'Réponse finale.', inputTokens: 5, outputTokens: 7 })),
    lireEnregistrements: vi.fn(async () => ([{ id: 'r1', data: { number: 'FAC-2026-0001' } }])),
    rechercherContact: vi.fn(async () => ([{ id: 'c1', data: { firstName: 'Aïcha', lastName: 'Diarra' } }])),
    ...overrides,
  };
}

describe('Catalogue d’outils natifs', () => {
  it('expose les lectures et les propositions avec des schémas valides', () => {
    const noms = OUTILS_MODELE.map((o) => o.name);
    expect(noms).toContain('lire_enregistrements');
    expect(noms).toContain('rechercher_contact');
    expect(noms).toContain('propose_business_action');
    expect(noms).toContain('handoff_ugc_brief');
    for (const outil of OUTILS_MODELE) {
      expect(outil.description.length).toBeGreaterThan(20);
      expect(outil.parameters.type).toBe('object');
    }
    const lecture = OUTILS_MODELE.find((o) => o.name === 'lire_enregistrements');
    const props = lecture?.parameters.properties as Record<string, { enum?: string[] }>;
    expect(props.categorie.enum).toEqual(CATEGORIES_LISIBLES);
  });

  it('les catégories lisibles sont toutes des catégories de modules réelles', () => {
    expect(CATEGORIES_LISIBLES).toContain('bg_module_crm_contacts');
    expect(CATEGORIES_LISIBLES).toContain('bg_module_sales_invoices');
    expect(CATEGORIES_LISIBLES).not.toContain('bg_module_secrets');
    expect(CATEGORIES_LISIBLES).not.toContain('ai_providers');
    expect(OUTILS_LECTURE_MODELE.has('lire_enregistrements')).toBe(true);
    expect(OUTILS_LECTURE_MODELE.has('propose_business_action')).toBe(false);
  });
});

describe('propositionDepuisAppelOutil', () => {
  it('convertit un appel natif avec le même risque et la même normalisation que le texte', () => {
    const proposition = propositionDepuisAppelOutil('propose_business_action', {
      outil: 'creer_devis',
      resume: 'Créer le devis pour Aïcha Diarra',
      donnees: { contactId: 'c1' },
    });
    expect(proposition).not.toBeNull();
    expect(proposition?.riskLevel).toBe('write_requires_approval');
    expect(proposition?.arguments).toMatchObject({
      outil: 'creer_devis',
      categorie: 'bg_module_sales_quotes',
      execute: false,
    });
  });

  it('rejette les outils inconnus et les lectures (non persistables comme propositions)', () => {
    expect(propositionDepuisAppelOutil('outil_inexistant', {})).toBeNull();
    expect(propositionDepuisAppelOutil('lire_enregistrements', { categorie: 'x' })).toBeNull();
  });
});

describe('executerLectureOutil', () => {
  it('refuse une catégorie hors liste blanche sans lire', async () => {
    const deps = dependances();
    const contenu = await executerLectureOutil(appel('lire_enregistrements', { categorie: 'ai_providers' }), deps);
    expect(contenu).toContain('Catégorie non lisible');
    expect(deps.lireEnregistrements).not.toHaveBeenCalled();
  });

  it('borne la limite et retourne les enregistrements réels', async () => {
    const deps = dependances();
    const contenu = await executerLectureOutil(appel('lire_enregistrements', { categorie: 'bg_module_crm_contacts', limite: 500 }), deps);
    expect(deps.lireEnregistrements).toHaveBeenCalledWith('bg_module_crm_contacts', 50);
    expect(contenu).toContain('FAC-2026-0001');
  });

  it('recherche de contact : requête trop courte rejetée proprement', async () => {
    const deps = dependances();
    const contenu = await executerLectureOutil(appel('rechercher_contact', { requete: 'A' }), deps);
    expect(contenu).toContain('trop courte');
    expect(deps.rechercherContact).not.toHaveBeenCalled();
  });
});

describe('Boucle modèle ⇄ lectures', () => {
  const historique = [{ role: 'user' as const, content: 'Qui est mon client Aïcha ?' }];

  it('exécute la lecture, remet le résultat au modèle, puis conclut', async () => {
    const appeler = vi.fn()
      .mockResolvedValueOnce({
        content: '', inputTokens: 3, outputTokens: 2,
        toolCalls: [appel('rechercher_contact', { requete: 'Aïcha' })],
      })
      .mockResolvedValueOnce({ content: 'Aïcha Diarra est votre cliente.', inputTokens: 4, outputTokens: 6 });
    const deps = dependances({ appeler });
    const resultat = await completerAvecLecturesOutils(historique, deps);

    expect(resultat.reponse.content).toBe('Aïcha Diarra est votre cliente.');
    expect(resultat.lectures).toEqual([expect.objectContaining({ nom: 'rechercher_contact', ok: true })]);
    expect(appeler).toHaveBeenCalledTimes(2);
    const deuxiemeAppelMessages = appeler.mock.calls[1][0];
    const messageOutil = deuxiemeAppelMessages.find((m: { role: string }) => m.role === 'tool');
    expect(messageOutil?.content).toContain('Diarra');
    expect(deuxiemeAppelMessages.some((m: { role: string; toolCalls?: unknown[] }) => m.role === 'assistant' && m.toolCalls?.length === 1)).toBe(true);
  });

  it('une lecture qui échoue devient un résultat d’erreur, jamais une exception', async () => {
    const appeler = vi.fn()
      .mockResolvedValueOnce({
        content: '', inputTokens: 1, outputTokens: 1,
        toolCalls: [appel('lire_enregistrements', { categorie: 'bg_module_sales_invoices' })],
      })
      .mockResolvedValueOnce({ content: 'Données indisponibles.', inputTokens: 1, outputTokens: 2 });
    const deps = dependances({
      appeler,
      lireEnregistrements: vi.fn(async () => { throw new Error('base injoignable'); }),
    });
    const resultat = await completerAvecLecturesOutils(historique, deps);
    expect(resultat.lectures[0].ok).toBe(false);
    expect(resultat.reponse.content).toBe('Données indisponibles.');
  });

  it('des propositions seules n’entraînent aucun second appel et sont collectées', async () => {
    const appeler = vi.fn(async () => ({
      content: 'Je vous propose de créer ce devis.',
      inputTokens: 2, outputTokens: 3,
      toolCalls: [appel('propose_business_action', { outil: 'creer_devis', resume: 'Créer le devis', donnees: {} })],
    }));
    const deps = dependances({ appeler });
    const resultat = await completerAvecLecturesOutils(historique, deps);
    expect(appeler).toHaveBeenCalledTimes(1);
    expect(resultat.propositions).toHaveLength(1);
    expect(resultat.propositions[0].toolName).toBe('propose_business_action');
    expect(resultat.lectures).toHaveLength(0);
  });

  it('borne les tours : le modèle qui relit toujours finit par s’arrêter', async () => {
    const appeler = vi.fn(async () => ({
      content: '', inputTokens: 1, outputTokens: 1,
      toolCalls: [appel('lire_enregistrements', { categorie: 'bg_module_crm_contacts' })],
    }));
    const deps = dependances({ appeler, maxTours: 2 });
    const resultat = await completerAvecLecturesOutils(historique, deps);
    expect(appeler).toHaveBeenCalledTimes(3); // initial + 2 tours de lecture
    expect(resultat.tours).toBe(2);
    expect(resultat.lectures.length).toBeGreaterThan(0);
  });
});

describe('Couverture de lecture de l’agent (Lot 4)', () => {
  it('toutes les catégories métier réelles des modules sont lisibles, scopées', () => {
    const attendues = [
      'bg_module_crm_activities', 'bg_module_crm_segments', 'bg_module_suppliers',
      'bg_module_purchase_orders', 'bg_module_goods_receipts', 'bg_module_payment_promises',
      'bg_module_marketing_campaigns', 'bg_module_automation_runs', 'bg_module_storefront_requests',
      'bg2_tour_visits', 'bg2_appointments', 'bg2_referrals', 'bg2_incoming_requests',
      'bg2_production_days', 'bg2_cash_closings', 'bg2_proofs', 'bg2_vehicle_logs',
      'bg2_payment_schedules', 'bg2_social_posts', 'bg2_message_templates', 'bg2_document_events',
      'bg2_competitors', 'bg2_competitor_signals', 'bg2_competitor_reference',
      'bg2_compliance_profile', 'bg2_compliance_obligations', 'bg2_compliance_actions',
    ];
    for (const categorie of attendues) {
      expect(CATEGORIES_LISIBLES, categorie).toContain(categorie);
    }
  });

  it('les catégories sensibles ou méta restent hors de portée du modèle', () => {
    expect(CATEGORIES_LISIBLES).not.toContain('bg_module_storefront_settings');
    expect(CATEGORIES_LISIBLES).not.toContain('bg2_document_shares');
    expect(CATEGORIES_LISIBLES).not.toContain('bg_module_agent_journal');
    expect(CATEGORIES_LISIBLES).not.toContain('bg_module_automation_rules');
  });
});

describe('Journal durable des étapes (Lot 5)', () => {
  it('chaque lecture réussie est journalisée comme étape de tâche', async () => {
    const journaliserEtape = vi.fn(async () => undefined);
    const appeler = vi.fn()
      .mockResolvedValueOnce({
        content: '', inputTokens: 3, outputTokens: 2,
        toolCalls: [{ id: 'c1', name: 'lire_enregistrements', arguments: { categorie: 'bg2_tour_visits', limite: 5 } }],
      })
      .mockResolvedValueOnce({ content: 'Visite lue.', inputTokens: 4, outputTokens: 5 });
    const resultat = await completerAvecLecturesOutils(
      [{ role: 'user', content: 'Mes tournées ?' }],
      dependances({ appeler, journaliserEtape }),
    );
    expect(resultat.reponse.content).toBe('Visite lue.');
    expect(journaliserEtape).toHaveBeenCalledTimes(1);
    expect(journaliserEtape).toHaveBeenCalledWith({
      outil: 'lire_enregistrements', categorie: 'bg2_tour_visits', ok: true,
    });
  });

  it('une lecture en échec est journalisée en erreur, sans bloquer la réponse', async () => {
    const journaliserEtape = vi.fn(async () => undefined);
    const appeler = vi.fn()
      .mockResolvedValueOnce({
        content: '', inputTokens: 3, outputTokens: 2,
        toolCalls: [{ id: 'c1', name: 'lire_enregistrements', arguments: { categorie: 'bg_module_sales_invoices', limite: 5 } }],
      })
      .mockResolvedValueOnce({ content: 'Je n’ai pas pu lire les factures.', inputTokens: 4, outputTokens: 5 });
    const resultat = await completerAvecLecturesOutils(
      [{ role: 'user', content: 'Mes factures ?' }],
      dependances({
        appeler,
        journaliserEtape,
        lireEnregistrements: vi.fn(async () => { throw new Error('délai dépassé'); }),
      }),
    );
    expect(resultat.reponse.content).toContain('pas pu lire');
    expect(journaliserEtape).toHaveBeenCalledWith(expect.objectContaining({
      outil: 'lire_enregistrements', categorie: 'bg_module_sales_invoices', ok: false,
    }));
  });

  it('un échec du journal lui-même ne casse jamais la boucle', async () => {
    const appeler = vi.fn()
      .mockResolvedValueOnce({
        content: '', inputTokens: 3, outputTokens: 2,
        toolCalls: [{ id: 'c1', name: 'rechercher_contact', arguments: { requete: 'Aïcha' } }],
      })
      .mockResolvedValueOnce({ content: 'Trouvée.', inputTokens: 4, outputTokens: 5 });
    const resultat = await completerAvecLecturesOutils(
      [{ role: 'user', content: 'Qui est Aïcha ?' }],
      dependances({
        appeler,
        journaliserEtape: vi.fn(async () => { throw new Error('journal indisponible'); }),
      }),
    );
    expect(resultat.reponse.content).toBe('Trouvée.');
  });
});
