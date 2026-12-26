import { describe, expect, it } from 'vitest';
import { construireFiche, OUTILS_AVEC_CREANCE, OUTILS_FICHE } from '../src/business/agent/executer';

const today = '2026-12-25';

describe('Exécution des propositions — construireFiche', () => {
  it('prépare une tâche avec l’échéance et le contact', () => {
    const fiche = construireFiche('creer_tache', { titre: 'Appeler Awa', echeance: '2026-12-01', contactId: 'k1' }, today);
    expect(fiche).toMatchObject({
      categorie: 'bg_module_crm_tasks',
      data: { title: 'Appeler Awa', dueDate: '2026-12-01', status: 'a_faire', contactId: 'k1' },
    });
  });

  it('prépare un contact en prospect sans doublon par identité', () => {
    const fiche = construireFiche('ajouter_contact', {
      nom: 'Awa Traoré', entreprise: 'Atelier', email: 'AWA@example.fr', telephone: '+223 76 00 00 00',
    }, today);
    expect(fiche).toMatchObject({
      categorie: 'bg_module_crm_contacts',
      data: { firstName: 'Awa', lastName: 'Traoré', company: 'Atelier', email: 'awa@example.fr', type: 'prospect', status: 'actif' },
    });
  });

  it('prépare une relance liée à une créance réelle', () => {
    const fiche = construireFiche('planifier_relance', { creanceId: 'r1', date: '2026-12-05', ton: 'neutre' }, today);
    expect(fiche).toMatchObject({ categorie: 'bg_module_receivable_reminders', data: { receivableId: 'r1', dueDate: '2026-12-05', status: 'a_faire' } });
  });

  it('prépare un litige ouvert le jour même', () => {
    const fiche = construireFiche('ouvrir_litige', { creanceId: 'r1', motif: 'Montant contesté', montant: 5000 }, today);
    expect(fiche).toMatchObject({ categorie: 'bg_module_receivable_disputes', data: { receivableId: 'r1', reason: 'Montant contesté', openedAt: today, status: 'ouvert' } });
  });

  it('ne prépare AUCUNE fiche pour enregistrer_paiement — un paiement validé relève de l’écran Finance', () => {
    // L’agent ne PEUT PAS écrire « paiement validé » sans validation métier :
    // l’action réelle (montant reçu, date, méthode) se fait dans Finance, après
    // `validatePayment`. Même un paiement « clair » ne passe jamais ici.
    expect(construireFiche('enregistrer_paiement', { creanceId: 'r1', montant: 1_200, date: '2026-12-10', moyen: 'mobile_money' }, today)).toBeNull();
    expect(construireFiche('enregistrer_paiement', { creanceId: 'r1', montant: 1_200, date: '2026-12-10', moyen: 'especes' }, today)).toBeNull();
  });

  it('refuse la création pour les outils sans fiche', () => {
    expect(construireFiche('preparer_message', { objet: 'Bonjour', corps: 'Message' }, today)).toBeNull();
    expect(construireFiche('creer_facture', { contactId: 'k1', montant: 1000 }, today)).toBeNull();
    expect(construireFiche('modifier_facture', { factureId: 'i1', montant: 1000 }, today)).toBeNull();
    expect(construireFiche('creer_devis', { contactId: 'k1', montant: 1000 }, today)).toBeNull();
  });

  it('chaque outil fiche figure dans le registre et les outils à créance y sont recensés', () => {
    expect(OUTILS_AVEC_CREANCE).toContain('planifier_relance');
    expect(OUTILS_AVEC_CREANCE).toContain('ouvrir_litige');
    expect(OUTILS_AVEC_CREANCE).not.toContain('enregistrer_paiement');
    expect(OUTILS_FICHE).toContain('creer_tache');
    expect(OUTILS_FICHE).not.toContain('enregistrer_paiement');
    expect(OUTILS_FICHE).toHaveLength(4);
  });
});
