/**
 * Exécution d'une proposition journalisée depuis l'écran Historique.
 *
 * L'agent prépare une entrée `proposee` (Briefing, assistant). La valider ne
 * doit PAS dérouler une fiche inventée : chaque outil produit soit une fiche
 * MÉTIER RÉELLE (tâche, contact, relance, litige), soit une acceptation
 * explicite sans écriture (message, facture, devis, paiement — l'action
 * métier se fait dans l'écran dédié).
 *
 * IMPORTANT : aucun outil financier (facture, devis, paiement) n'écrit une
 * fiche par ce module. Un paiement validé n'est écrit que par l'écran Finance,
 * après le contrôle `validatePayment` — jamais par l'agent qui prépare une
 * proposition.
 *
 * Aucun outil n'écrit par ce module : l'appelant écrit via l'API de module
 * scopée à l'entreprise. Ce fichier ne fait que construire et vérifier la charge.
 */

import { CRM_CATEGORIES, FINANCE_CATEGORIES } from '../records/useRecords';
import type { NomOutil } from './socle/outils';

/** Outils auxquels on crée une fiche métier rélle. */
export const OUTILS_FICHE: readonly NomOutil[] = [
  'creer_tache', 'ajouter_contact', 'planifier_relance', 'ouvrir_litige',
];

export const OUTILS_ACCEPTATION_SEULE: readonly NomOutil[] = [
  'creer_facture', 'modifier_facture', 'creer_devis', 'preparer_message', 'enregistrer_paiement',
];

function str(value: unknown, max = 500): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/** Outils qui doivent référencer une créance réelle du workspace. */
export const OUTILS_AVEC_CREANCE: readonly NomOutil[] = ['planifier_relance', 'ouvrir_litige'];

export interface FicheAnnotee {
  categorie: string;
  /** Champs du modèle métier ; tous les champs entiers sont normalisés. */
  data: Record<string, unknown>;
  /** Message affiché après la création. */
  message: string;
}

/**
 * Construit le payload métier d'une proposition, ou `null` pour les outils qui
 * ne produisent aucune fiche (acceptation seule).
 *
 * `donnees` est la charge validée par `preparerAction` (jamais brute).
 */
export function construireFiche(outil: NomOutil, donnees: Record<string, unknown>, today: string): FicheAnnotee | null {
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
        type: 'prospect',
        status: 'actif',
      },
      message: 'Contact créé dans le CRM.',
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
  // Paiement : jamais de fiche écrite par l'agent. « Enregistrer un paiement »
  // signifie : le paiement est reçu (en tenant compte du vrai solde de la
  // créance, de sa date, de sa méthode, après validation). Cette action relève
  // de l'écran Finance, après `validatePayment` — jamais de ce module. Le bouton
  // affiche donc « Accepter » et aucune fiche n'est écrite.
  // Outils sans fiche : message, facture, devis, paiement — l'action métier se
  // fait dans l'écran dédié (Finance pour les montants).
  return null;
}
