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

  it('ne prépare AUCUNE fiche PURE pour enregistrer_paiement — la validation de solde se fait à l’exécution', () => {
    // Lot 7 : le paiement est désormais persisté par execution.ts, APRÈS
    // `validatePayment` sur la créance réelle (solde, date, doublon). La fiche
    // pure ne peut pas le préparer sans la donnée courante.
    expect(construireFiche('enregistrer_paiement', { creanceId: 'r1', montant: 1_200, date: '2026-12-10', moyen: 'mobile_money' }, today)).toBeNull();
    expect(construireFiche('enregistrer_paiement', { creanceId: 'r1', montant: 1_200, date: '2026-12-10', moyen: 'especes' }, today)).toBeNull();
  });

  it('prépare de vraies fiches facture/devis (Lot 7) et refuse les outils sans fiche pure', () => {
    // Documents : lignes réelles normalisées par le modèle de ventes.
    const facture = construireFiche('creer_facture', {
      contactId: 'k1',
      lignes: [{ description: 'Riz 25kg', quantity: 2, unitPrice: 15000 }],
    }, today, { numero: 'FAC-2026-0042' });
    expect(facture).toMatchObject({
      categorie: 'bg_module_sales_invoices',
      data: { number: 'FAC-2026-0042', contactId: 'k1', status: 'brouillon' },
    });
    expect(facture?.data.lines).toEqual([
      expect.objectContaining({ description: 'Riz 25kg', quantity: 2, unitPrice: 15000 }),
    ]);
    // Ancienne proposition du journal (montant plat) : une ligne unique, sans rien inventer de plus.
    const legacy = construireFiche('creer_devis', { contactId: 'k1', montant: 1000 }, today);
    expect(legacy?.data.lines).toEqual([expect.objectContaining({ quantity: 1, unitPrice: 1000 })]);
    // Toujours sans fiche pure : message préparé (jamais envoyé) et mises à jour (execution.ts).
    expect(construireFiche('preparer_message', { objet: 'Bonjour', corps: 'Message' }, today)).toBeNull();
    expect(construireFiche('modifier_facture', { factureId: 'i1', montant: 1000 }, today)).toBeNull();
    expect(construireFiche('modifier_contact', { contactId: 'k1', telephone: '0600' }, today)).toBeNull();
  });

  it('chaque outil fiche figure dans le registre et les outils à créance y sont recensés (Lot 8 : +2 génériques)', () => {
    expect(OUTILS_AVEC_CREANCE).toContain('planifier_relance');
    expect(OUTILS_AVEC_CREANCE).toContain('ouvrir_litige');
    expect(OUTILS_AVEC_CREANCE).toContain('enregistrer_paiement');
    expect(OUTILS_FICHE).toContain('creer_tache');
    // Lot 7 : tous les outils d'écriture persistent une fiche réelle après
    // validation — seule la préparation de message reste sans écriture.
    expect(OUTILS_FICHE).toContain('enregistrer_paiement');
    expect(OUTILS_FICHE).toContain('creer_facture');
    expect(OUTILS_FICHE).not.toContain('preparer_message');
    expect(OUTILS_FICHE).toHaveLength(16);
  });
});
