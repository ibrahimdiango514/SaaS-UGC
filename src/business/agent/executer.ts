/**
 * Construction des fiches métier produites par les outils d'écriture de
 * l'agent (Lot 7).
 *
 * Chaque outil validé produit une fiche MÉTIER RÉELLE dans une catégorie de
 * module existante, écrite ensuite par `execution.ts` (qui charge les données
 * nécessaires, applique les garde-fous des modèles — `validatePayment`,
 * `validateMovement`, existence des contacts/créances — puis persiste via
 * l'API scopée à l'entreprise). Aucune fiche n'est écrite ici : ce fichier ne
 * fait que construire et normaliser la charge.
 *
 * Les outils `modifier_*` et `enregistrer_paiement` ne produisent pas de
 * fiche pure : ils exigent la donnée courante (validation de solde, fusion
 * des champs). Ils sont traités directement dans `execution.ts` ;
 * `construireFiche` renvoie `null` pour eux.
 *
 * `preparer_message` reste le seul outil sans fiche : aucun envoi automatique
 * n'existe, le message est préparé et copié par l'utilisateur.
 */

import { BG2_CATEGORIES } from '../../businessgrow/model';
import { CATALOG_CATEGORIES, movementToData, type StockMovement } from '../catalog/model';
import { CRM_CATEGORIES, FINANCE_CATEGORIES } from '../records/useRecords';
import { invoiceToData, linesFrom, quoteToData, type Invoice, type Quote } from '../sales/model';
import type { NomOutil } from './socle/outils';

/** Outils dont la validation écrit réellement une fiche (création ou mise à jour). */
export const OUTILS_FICHE: readonly NomOutil[] = [
  'creer_facture', 'creer_devis', 'modifier_devis',
  'planifier_relance', 'creer_tache', 'modifier_tache',
  'ajouter_contact', 'modifier_contact', 'enregistrer_interaction',
  'planifier_rendez_vous', 'creer_opportunite', 'enregistrer_mouvement_stock',
  'ouvrir_litige', 'enregistrer_paiement',
  'creer_enregistrement_module', 'modifier_enregistrement_module',
];

/** Outils acceptés sans écriture de fiche (message préparé, jamais envoyé). */
export const OUTILS_ACCEPTATION_SEULE: readonly NomOutil[] = ['preparer_message'];

/** Outils qui doivent référencer une créance réelle du workspace. */
export const OUTILS_AVEC_CREANCE: readonly NomOutil[] = ['planifier_relance', 'ouvrir_litige', 'enregistrer_paiement'];

function str(value: unknown, max = 500): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

export interface FicheAnnotee {
  categorie: string;
  /** Champs du modèle métier ; tous les champs entiers sont normalisés. */
  data: Record<string, unknown>;
  /** Message affiché après la création. */
  message: string;
}

/** Contexte chargé par l'exécuteur asynchrone (numérotation des documents). */
export interface ContexteFiche {
  /** Numéro attribué au document créé (devis/facture), calculé sur les documents existants. */
  numero?: string;
}

/**
 * Lignes d'un document de vente depuis les données de l'outil. Compatibilité
 * ascendante : les anciennes propositions (journal) portaient un `montant`
 * plat — elles deviennent une ligne unique, jamais un montant inventé au-delà
 * de ce qui a été proposé.
 */
function lignesDocument(donnees: Record<string, unknown>) {
  const lignes = linesFrom(donnees.lignes);
  if (lignes.length) return lignes;
  const montant = num(donnees.montant);
  if (montant > 0) {
    return linesFrom([{ description: 'Prestation', quantity: 1, unitPrice: montant }]);
  }
  return lignes;
}

/**
 * Construit le payload métier d'une proposition, ou `null` pour les outils
 * traités par `execution.ts` (mises à jour, paiement validé) et pour
 * `preparer_message`.
 *
 * `donnees` est la charge validée par `preparerAction` (jamais brute).
 */
export function construireFiche(
  outil: NomOutil,
  donnees: Record<string, unknown>,
  today: string,
  contexte: ContexteFiche = {},
): FicheAnnotee | null {
  if (outil === 'creer_tache') {
    return {
      categorie: CRM_CATEGORIES.tasks,
      data: {
        title: str(donnees.titre, 160),
        type: 'suivi',
        contactId: str(donnees.contactId, 64),
        opportunityId: '',
        owner: '',
        priority: 'normale',
        dueDate: str(donnees.echeance, 10),
        status: 'a_faire',
      },
      message: 'Tâche créée dans le module Tâches.',
    };
  }
  if (outil === 'ajouter_contact') {
    const nom = str(donnees.nom, 120);
    const [firstName, ...rest] = nom.split(/\s+/);
    const typeBrut = str(donnees.type, 20);
    return {
      categorie: CRM_CATEGORIES.contacts,
      data: {
        firstName: firstName ?? '',
        lastName: rest.join(' '),
        company: str(donnees.entreprise, 160),
        phone: str(donnees.telephone, 40),
        whatsapp: str(donnees.telephone, 40),
        email: str(donnees.email, 200).toLowerCase(),
        source: 'agent',
        type: ['prospect', 'client', 'partenaire', 'fournisseur', 'autre'].includes(typeBrut) ? typeBrut : 'prospect',
        status: 'actif',
      },
      message: 'Contact créé dans le CRM.',
    };
  }
  if (outil === 'enregistrer_interaction') {
    return {
      categorie: CRM_CATEGORIES.activities,
      data: {
        contactId: str(donnees.contactId, 64),
        opportunityId: '',
        type: str(donnees.type, 40) || 'note',
        summary: str(donnees.resume, 1000),
        occurredAt: str(donnees.date, 10) || today,
        author: 'Agent IA',
      },
      message: 'Interaction enregistrée sur la fiche du contact.',
    };
  }
  if (outil === 'planifier_rendez_vous') {
    return {
      categorie: BG2_CATEGORIES.rendezVous,
      data: {
        contactId: str(donnees.contactId, 64),
        nom: str(donnees.nom, 120),
        date: str(donnees.date, 10),
        heure: str(donnees.heure, 5),
        motif: str(donnees.motif, 240),
        statut: 'prevu',
        rappeleLe: '',
        piecesJointes: [],
      },
      message: 'Rendez-vous planifié.',
    };
  }
  if (outil === 'creer_opportunite') {
    const montant = num(donnees.montant);
    return {
      categorie: CRM_CATEGORIES.opportunities,
      data: {
        title: str(donnees.titre, 200),
        contactId: str(donnees.contactId, 64),
        stage: 'nouveau',
        amount: montant > 0 ? montant : null,
        currency: str(donnees.devise, 8).toUpperCase() || 'XOF',
        probability: 10,
        expectedCloseAt: str(donnees.dateCloturePrevue, 10),
        owner: '',
        product: str(donnees.produit, 200),
        source: 'agent',
        notes: str(donnees.notes, 1000),
        nextAction: '',
        nextActionAt: '',
        lostReason: '',
      },
      message: 'Opportunité créée dans le CRM.',
    };
  }
  if (outil === 'planifier_relance') {
    return {
      categorie: FINANCE_CATEGORIES.reminders,
      data: {
        receivableId: str(donnees.creanceId, 64),
        contactId: '',
        dueDate: str(donnees.date, 10),
        channel: 'whatsapp',
        template: 'relance',
        message: '',
        status: 'a_faire',
        note: `Prévue par l’agent (ton ${str(donnees.ton, 30) || 'neutre'})`,
        outcome: '',
      },
      message: 'Relance programmée dans Finance.',
    };
  }
  if (outil === 'ouvrir_litige') {
    return {
      categorie: FINANCE_CATEGORIES.disputes,
      data: {
        receivableId: str(donnees.creanceId, 64),
        contactId: '',
        reason: str(donnees.motif, 240),
        description: '',
        openedAt: today,
        owner: '',
        status: 'ouvert',
        resolution: '',
      },
      message: 'Dossier de litige ouvert dans Finance.',
    };
  }
  if (outil === 'creer_devis') {
    const lignes = lignesDocument(donnees);
    if (!lignes.length) return null;
    const devis: Quote = {
      id: '',
      number: contexte.numero || str(donnees.reference, 40),
      contactId: str(donnees.contactId, 64),
      status: 'brouillon',
      issuedAt: today,
      expiresAt: str(donnees.validite, 10),
      terms: '',
      notes: str(donnees.notes, 2000),
      currency: str(donnees.devise, 8).toUpperCase() || 'XOF',
      lines: lignes,
      orderId: '',
      createdAt: new Date(0).toISOString(),
      updatedAt: new Date(0).toISOString(),
    };
    return {
      categorie: 'bg_module_sales_quotes',
      data: quoteToData(devis),
      message: `Devis brouillon créé${devis.number ? ` (${devis.number})` : ''} — émettez-le depuis Documents pour le rendre effectif.`,
    };
  }
  if (outil === 'creer_facture') {
    const lignes = lignesDocument(donnees);
    if (!lignes.length) return null;
    const facture: Invoice = {
      id: '',
      number: contexte.numero || str(donnees.reference, 40),
      contactId: str(donnees.contactId, 64),
      orderId: '',
      quoteId: '',
      status: 'brouillon',
      issuedAt: today,
      dueDate: str(donnees.echeance, 10),
      terms: '',
      notes: str(donnees.notes, 2000),
      currency: str(donnees.devise, 8).toUpperCase() || 'XOF',
      lines: lignes,
      receivableId: '',
      createdAt: new Date(0).toISOString(),
      updatedAt: new Date(0).toISOString(),
    };
    return {
      categorie: 'bg_module_sales_invoices',
      data: invoiceToData(facture),
      message: `Facture brouillon créée${facture.number ? ` (${facture.number})` : ''} — émettez-la depuis Documents pour créer la créance et sortir le stock.`,
    };
  }
  if (outil === 'enregistrer_mouvement_stock') {
    const typeBrut = str(donnees.type, 20);
    const type: StockMovement['type'] = typeBrut === 'sortie' || typeBrut === 'ajustement' ? typeBrut : 'entree';
    const brute = num(donnees.quantite);
    const quantity = type === 'sortie' ? -Math.abs(brute) : type === 'entree' ? Math.abs(brute) : brute;
    return {
      categorie: CATALOG_CATEGORIES.movements,
      data: movementToData({
        id: '',
        productId: str(donnees.produitId, 64),
        type,
        quantity,
        reason: str(donnees.motif, 300),
        reference: str(donnees.reference, 120),
        occurredAt: str(donnees.date, 10) || today,
        orderId: '',
        lineId: '',
        createdAt: '',
      }),
      message: 'Mouvement de stock enregistré.',
    };
  }
  // modifier_*, enregistrer_paiement : exécution par execution.ts (donnée
  // courante requise). preparer_message : aucune fiche, jamais d'envoi.
  if (outil === 'creer_enregistrement_module') {
    const categorie = str(donnees.categorie, 80);
    const donneesModule = (donnees.donnees ?? {}) as Record<string, unknown>;
    if (!categorie || typeof donneesModule !== 'object' || Array.isArray(donneesModule)) return null;
    return {
      categorie,
      data: donneesModule,
      message: 'Enregistrement créé dans le module choisi.',
    };
  }
  return null;
}
