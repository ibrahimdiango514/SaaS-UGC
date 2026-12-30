/**
 * Registre des outils de l'agent Business Grow.
 *
 * Chaque outil déclare :
 *  - un SCHÉMA de données fermé (`champs`), validé champ par champ ;
 *  - sa SENSIBILITÉ (argent / client / envoi / interne) ;
 *  - une CATÉGORIE de module métier existante, jamais une nouvelle table.
 *
 * Aucun outil n'écrit directement : `preparerAction` produit une proposition,
 * le journal la conserve, et l'écriture n'a lieu qu'après validation (ou
 * automatiquement si — et seulement si — `deciderAutonomie` l'autorise).
 *
 * Aucun outil n'appelle un service externe : pas de WhatsApp, pas de Meta,
 * pas de Google. Les messages sont préparés en texte, à copier par l'utilisateur.
 */

import { deciderAutonomie, type DecisionAutonomie, type SensibiliteAction, type ReglageAutonomie } from './niveaux';

export type TypeChamp = 'texte' | 'nombre' | 'date' | 'identifiant' | 'liste' | 'objet';

export interface ChampSchema {
  nom: string;
  type: TypeChamp;
  obligatoire?: boolean;
  /** Longueur maximale pour un texte, ou valeur maximale pour un nombre. */
  max?: number;
  /** Valeur minimale pour un nombre (défaut 0). */
  min?: number;
  /** Autoriser une valeur négative (ajustement de stock signé). */
  signe?: boolean;
  /** Valeurs autorisées, quand le champ est fermé. */
  valeurs?: readonly string[];
  /**
   * Sous-schémas d'une liste d'objets (lignes d'un devis/facture). Les clés
   * hors de cette liste sont refusées, comme au niveau supérieur.
   */
  sousChamps?: readonly ChampSchema[];
}

export type NomOutil =
  | 'creer_facture'
  | 'modifier_facture'
  | 'creer_devis'
  | 'modifier_devis'
  | 'planifier_relance'
  | 'creer_tache'
  | 'modifier_tache'
  | 'ajouter_contact'
  | 'modifier_contact'
  | 'enregistrer_interaction'
  | 'planifier_rendez_vous'
  | 'creer_opportunite'
  | 'enregistrer_mouvement_stock'
  | 'ouvrir_litige'
  | 'enregistrer_paiement'
  | 'creer_enregistrement_module'
  | 'modifier_enregistrement_module'
  | 'preparer_message';

export interface Outil {
  nom: NomOutil;
  label: string;
  description: string;
  sensibilite: SensibiliteAction;
  /**
   * Catégorie `bg_module_*` réellement utilisée par les écrans métier.
   * Vide pour les outils génériques : la catégorie est alors choisie dans
   * `champs[categorie].valeurs` (liste blanche fermée, parité vérifiée
   * avec l'Edge — voir CATEGORIES_ECRIVABLES).
   */
  categorie: string;
  /** La catégorie est fournie par l'appelant dans les limites de la liste blanche. */
  categorieDynamique?: boolean;
  champs: readonly ChampSchema[];
  /** L'outil peut-il être annulé après exécution ? */
  annulable: boolean;
}

/**
 * Catégories réelles, lues dans `records/useRecords.ts`. Aucune catégorie
 * inventée : si une catégorie manque ici, l'outil ne doit pas exister.
 */
const CATEGORIES = {
  factures: 'bg_module_sales_invoices',
  devis: 'bg_module_sales_quotes',
  relances: 'bg_module_receivable_reminders',
  taches: 'bg_module_crm_tasks',
  contacts: 'bg_module_crm_contacts',
  interactions: 'bg_module_crm_activities',
  opportunites: 'bg_module_crm_opportunities',
  rendezVous: 'bg2_appointments',
  mouvementsStock: 'bg_module_stock_movements',
  litiges: 'bg_module_receivable_disputes',
  paiements: 'bg_module_receivable_payments',
} as const;

/** Sous-schama des lignes d'un document de vente (devis/facture). */
const SOUS_CHAMPS_LIGNE: readonly ChampSchema[] = [
  { nom: 'productId', type: 'identifiant', max: 64 },
  { nom: 'description', type: 'texte', max: 300 },
  { nom: 'quantity', type: 'nombre', min: 0.01, max: 1_000_000 },
  { nom: 'unitPrice', type: 'nombre', min: 0, max: 1_000_000_000 },
  { nom: 'discountPct', type: 'nombre', min: 0, max: 100 },
  { nom: 'taxPct', type: 'nombre', min: 0, max: 100 },
];

/** Outils génériques (Lot 8) : accès dynamique à tout module inscriptible. */
export const CATEGORIES_ECRIVABLES: readonly string[] = [
  'bg_module_sales_invoices', 'bg_module_sales_quotes',
  'bg_module_receivable_reminders', 'bg_module_crm_tasks', 'bg_module_crm_contacts',
  'bg_module_crm_activities', 'bg_module_crm_opportunities', 'bg_module_crm_segments',
  'bg_module_catalog_products', 'bg_module_catalog_movements', 'bg_module_stock_movements',
  'bg_module_suppliers', 'bg_module_purchase_orders', 'bg_module_goods_receipts',
  'bg_module_sales_orders', 'bg_module_receivables', 'bg_module_receivable_payments',
  'bg_module_cash_expenses', 'bg_module_payment_promises', 'bg_module_marketing_campaigns',
  'bg_module_automation_runs', 'bg_module_storefront_requests', 'bg_module_receivable_disputes',
  'bg2_tour_visits', 'bg2_appointments', 'bg2_referrals', 'bg2_incoming_requests',
  'bg2_production_days', 'bg2_cash_closings', 'bg2_proofs', 'bg2_vehicle_logs',
  'bg2_payment_schedules', 'bg2_social_posts', 'bg2_message_templates',
  'bg2_document_events', 'bg2_competitors', 'bg2_competitor_signals',
  'bg2_competitor_reference', 'bg2_compliance_profile', 'bg2_compliance_obligations',
  'bg2_compliance_actions',
];

const OUTILS_GENERIQUES: readonly Outil[] = [
  {
    nom: 'creer_enregistrement_module',
    label: 'Créer un enregistrement dans un module',
    description: 'Crée une fiche dans le module choisi (CRM, ventes, stock, tournée, conformité…), dans les champs du modèle de cet écran. La catégorie doit appartenir à la liste blanche des modules inscriptibles.',
    sensibilite: 'client',
    categorie: '',
    categorieDynamique: true,
    annulable: true,
    champs: [
      { nom: 'categorie', type: 'texte', obligatoire: true, valeurs: CATEGORIES_ECRIVABLES },
      { nom: 'donnees', type: 'objet', obligatoire: true },
    ],
  },
  {
    nom: 'modifier_enregistrement_module',
    label: 'Modifier un enregistrement dans un module',
    description: 'Met à jour une fiche existante d’un module : les champs fournis sont fusionnés avec la fiche courante, les autres sont conservés.',
    sensibilite: 'client',
    categorie: '',
    categorieDynamique: true,
    annulable: false,
    champs: [
      { nom: 'categorie', type: 'texte', obligatoire: true, valeurs: CATEGORIES_ECRIVABLES },
      { nom: 'enregistrementId', type: 'identifiant', obligatoire: true, max: 64 },
      { nom: 'donnees', type: 'objet', obligatoire: true },
    ],
  },
];


const OUTILS_SPECIFIQUES: readonly Outil[] = [
  {
    nom: 'creer_facture',
    label: 'Créer une facture',
    description: 'Prépare une facture rattachée à un contact existant.',
    sensibilite: 'argent',
    categorie: CATEGORIES.factures,
    annulable: true,
    champs: [
      { nom: 'contactId', type: 'identifiant', obligatoire: true, max: 64 },
      { nom: 'lignes', type: 'liste', obligatoire: true, sousChamps: SOUS_CHAMPS_LIGNE },
      { nom: 'devise', type: 'texte', max: 8 },
      { nom: 'echeance', type: 'date' },
      { nom: 'notes', type: 'texte', max: 2000 },
    ],
  },
  {
    nom: 'modifier_facture',
    label: 'Modifier une facture',
    description: 'Prépare une modification d’une facture existante.',
    sensibilite: 'argent',
    categorie: CATEGORIES.factures,
    annulable: true,
    champs: [
      { nom: 'factureId', type: 'identifiant', obligatoire: true, max: 64 },
      { nom: 'montant', type: 'nombre', max: 1_000_000_000 },
      { nom: 'echeance', type: 'date' },
    ],
  },
  {
    nom: 'creer_devis',
    label: 'Créer un devis',
    description: 'Prépare un devis rattaché à un contact existant.',
    sensibilite: 'argent',
    categorie: CATEGORIES.devis,
    annulable: true,
    champs: [
      { nom: 'contactId', type: 'identifiant', obligatoire: true, max: 64 },
      { nom: 'lignes', type: 'liste', obligatoire: true, sousChamps: SOUS_CHAMPS_LIGNE },
      { nom: 'devise', type: 'texte', max: 8 },
      { nom: 'validite', type: 'date' },
      { nom: 'notes', type: 'texte', max: 2000 },
    ],
  },
  {
    nom: 'modifier_devis',
    label: 'Modifier un devis',
    description: 'Met à jour un devis existant (statut brouillon/envoyé, validité, notes). Jamais un devis converti ou expiré.',
    sensibilite: 'argent',
    categorie: CATEGORIES.devis,
    // Annulation interdite : « annuler » supprimerait le devis lui-même.
    annulable: false,
    champs: [
      { nom: 'devisId', type: 'identifiant', obligatoire: true, max: 64 },
      { nom: 'statut', type: 'texte', valeurs: ['brouillon', 'envoye'] },
      { nom: 'validite', type: 'date' },
      { nom: 'notes', type: 'texte', max: 2000 },
    ],
  },
  {
    nom: 'planifier_relance',
    label: 'Planifier une relance',
    description: 'Prépare une relance à une date donnée, avec un ton choisi.',
    sensibilite: 'client',
    categorie: CATEGORIES.relances,
    annulable: true,
    champs: [
      { nom: 'creanceId', type: 'identifiant', obligatoire: true, max: 64 },
      { nom: 'date', type: 'date', obligatoire: true },
      { nom: 'ton', type: 'texte', max: 30, valeurs: ['courtois', 'neutre', 'ferme'] },
    ],
  },
  {
    nom: 'creer_tache',
    label: 'Créer une tâche',
    description: 'Prépare une tâche interne avec une échéance.',
    sensibilite: 'interne',
    categorie: CATEGORIES.taches,
    annulable: true,
    champs: [
      { nom: 'titre', type: 'texte', obligatoire: true, max: 160 },
      { nom: 'echeance', type: 'date' },
      { nom: 'contactId', type: 'identifiant', max: 64 },
    ],
  },
  {
    nom: 'modifier_tache',
    label: 'Modifier une tâche',
    description: 'Met à jour une tâche existante : statut (à faire/terminée/annulée), priorité, échéance, résultat.',
    sensibilite: 'interne',
    categorie: CATEGORIES.taches,
    annulable: false,
    champs: [
      { nom: 'tacheId', type: 'identifiant', obligatoire: true, max: 64 },
      { nom: 'statut', type: 'texte', valeurs: ['a_faire', 'termine', 'annule'] },
      { nom: 'priorite', type: 'texte', valeurs: ['faible', 'normale', 'elevee', 'urgente'] },
      { nom: 'echeance', type: 'date' },
      { nom: 'resultat', type: 'texte', max: 1000 },
    ],
  },
  {
    nom: 'ajouter_contact',
    label: 'Ajouter un contact',
    description: 'Prépare la création d’une fiche contact.',
    sensibilite: 'client',
    categorie: CATEGORIES.contacts,
    annulable: true,
    champs: [
      { nom: 'nom', type: 'texte', obligatoire: true, max: 120 },
      { nom: 'entreprise', type: 'texte', max: 160 },
      { nom: 'email', type: 'texte', max: 200 },
      { nom: 'telephone', type: 'texte', max: 40 },
    ],
  },
  {
    nom: 'modifier_contact',
    label: 'Modifier un contact',
    description: 'Met à jour une fiche contact existante (coordonnées, type, statut, prochaine action).',
    sensibilite: 'client',
    categorie: CATEGORIES.contacts,
    annulable: false,
    champs: [
      { nom: 'contactId', type: 'identifiant', obligatoire: true, max: 64 },
      { nom: 'nom', type: 'texte', max: 120 },
      { nom: 'entreprise', type: 'texte', max: 160 },
      { nom: 'email', type: 'texte', max: 200 },
      { nom: 'telephone', type: 'texte', max: 40 },
      { nom: 'type', type: 'texte', valeurs: ['prospect', 'client', 'partenaire', 'fournisseur', 'autre'] },
      { nom: 'statut', type: 'texte', valeurs: ['actif', 'inactif', 'archive'] },
      { nom: 'notes', type: 'texte', max: 2000 },
      { nom: 'prochaineAction', type: 'texte', max: 240 },
      { nom: 'dateProchaineAction', type: 'date' },
    ],
  },
  {
    nom: 'enregistrer_interaction',
    label: 'Enregistrer une interaction',
    description: 'Consigne un échange réel avec un contact (appel, e-mail, réunion, visite, note…) dans l’historique CRM.',
    sensibilite: 'client',
    categorie: CATEGORIES.interactions,
    annulable: true,
    champs: [
      { nom: 'contactId', type: 'identifiant', obligatoire: true, max: 64 },
      { nom: 'type', type: 'texte', valeurs: ['appel', 'email', 'reunion', 'note', 'message', 'visite', 'autre'] },
      { nom: 'resume', type: 'texte', obligatoire: true, max: 1000 },
      { nom: 'date', type: 'date' },
    ],
  },
  {
    nom: 'planifier_rendez_vous',
    label: 'Planifier un rendez-vous',
    description: 'Crée un rendez-vous avec un contact (date, heure et motif).',
    sensibilite: 'client',
    categorie: CATEGORIES.rendezVous,
    annulable: true,
    champs: [
      { nom: 'contactId', type: 'identifiant', max: 64 },
      { nom: 'nom', type: 'texte', max: 120 },
      { nom: 'date', type: 'date', obligatoire: true },
      { nom: 'heure', type: 'texte', max: 5 },
      { nom: 'motif', type: 'texte', max: 240 },
    ],
  },
  {
    nom: 'creer_opportunite',
    label: 'Créer une opportunité',
    description: 'Ouvre une opportunité commerciale rattachée à un contact, avec montant et clôture prévue.',
    sensibilite: 'client',
    categorie: CATEGORIES.opportunites,
    annulable: true,
    champs: [
      { nom: 'titre', type: 'texte', obligatoire: true, max: 200 },
      { nom: 'contactId', type: 'identifiant', max: 64 },
      { nom: 'montant', type: 'nombre', max: 1_000_000_000 },
      { nom: 'devise', type: 'texte', max: 8 },
      { nom: 'dateCloturePrevue', type: 'date' },
      { nom: 'produit', type: 'texte', max: 200 },
      { nom: 'notes', type: 'texte', max: 1000 },
    ],
  },
  {
    nom: 'enregistrer_mouvement_stock',
    label: 'Enregistrer un mouvement de stock',
    description: 'Consigne une entrée, une sortie ou un ajustement de stock sur un produit suivi. Une sortie supérieure au stock disponible est refusée.',
    sensibilite: 'interne',
    categorie: CATEGORIES.mouvementsStock,
    annulable: true,
    champs: [
      { nom: 'produitId', type: 'identifiant', obligatoire: true, max: 64 },
      { nom: 'type', type: 'texte', obligatoire: true, valeurs: ['entree', 'sortie', 'ajustement'] },
      { nom: 'quantite', type: 'nombre', obligatoire: true, signe: true, max: 1_000_000 },
      { nom: 'motif', type: 'texte', max: 300 },
      { nom: 'reference', type: 'texte', max: 120 },
      { nom: 'date', type: 'date' },
    ],
  },
  {
    nom: 'ouvrir_litige',
    label: 'Ouvrir un dossier de litige',
    description: 'Prépare un dossier de litige sur une créance existante.',
    sensibilite: 'argent',
    categorie: CATEGORIES.litiges,
    annulable: true,
    champs: [
      { nom: 'creanceId', type: 'identifiant', obligatoire: true, max: 64 },
      { nom: 'motif', type: 'texte', obligatoire: true, max: 300 },
      { nom: 'montant', type: 'nombre', max: 1_000_000_000 },
      { nom: 'echeance', type: 'date' },
    ],
  },
  {
    nom: 'enregistrer_paiement',
    label: 'Enregistrer un paiement',
    description: 'Prépare l’enregistrement d’un paiement reçu.',
    sensibilite: 'argent',
    categorie: CATEGORIES.paiements,
    annulable: true,
    champs: [
      { nom: 'creanceId', type: 'identifiant', obligatoire: true, max: 64 },
      { nom: 'montant', type: 'nombre', obligatoire: true, max: 1_000_000_000 },
      { nom: 'date', type: 'date', obligatoire: true },
      { nom: 'moyen', type: 'texte', max: 30, valeurs: ['especes', 'mobile_money', 'virement', 'carte', 'cheque', 'autre'] },
      { nom: 'reference', type: 'texte', max: 120 },
      { nom: 'note', type: 'texte', max: 500 },
    ],
  },
  {
    nom: 'preparer_message',
    label: 'Préparer un message',
    description: 'Rédige un message à copier. Aucun envoi automatique n’existe.',
    sensibilite: 'envoi',
    categorie: CATEGORIES.relances,
    annulable: false,
    champs: [
      { nom: 'contactId', type: 'identifiant', max: 64 },
      { nom: 'objet', type: 'texte', obligatoire: true, max: 160 },
      { nom: 'corps', type: 'texte', obligatoire: true, max: 4000 },
    ],
  },
];

/** Registre complet : outils spécifiques métier + outils génériques de modules. */
export const OUTILS: readonly Outil[] = [...OUTILS_SPECIFIQUES, ...OUTILS_GENERIQUES];

const PAR_NOM = new Map(OUTILS.map((outil) => [outil.nom, outil]));

export function outil(nom: NomOutil): Outil {
  const trouve = PAR_NOM.get(nom);
  if (!trouve) throw new Error(`Outil inconnu : ${nom}`);
  return trouve;
}

export interface ResultatValidation {
  valide: boolean;
  /** Champs rejetés, avec la raison lisible. */
  erreurs: Array<{ champ: string; raison: string }>;
  /** Données nettoyées (texte découpé, nombres bornés). Jamais utilisé si invalide. */
  donnees: Record<string, unknown>;
}

const FORMAT_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Valide une liste d'objets (lignes de document) : taille bornée, clés
 * limitées au sous-schama déclaré, valeurs primitives nettoyées. Retourne
 * `null` (avec erreurs) si la forme est invalide.
 */
function validerListe(
  champ: ChampSchema,
  valeur: unknown,
  erreurs: ResultatValidation['erreurs'],
): Record<string, unknown>[] | null {
  if (!Array.isArray(valeur) || valeur.length === 0 || valeur.length > 20) {
    erreurs.push({ champ: champ.nom, raison: 'Liste attendue : de 1 à 20 éléments.' });
    return null;
  }
  const sousChamps = champ.sousChamps ?? [];
  const declares = new Set(sousChamps.map((sous) => sous.nom));
  const resultat: Record<string, unknown>[] = [];
  valeur.forEach((entree, index) => {
    if (!entree || typeof entree !== 'object' || Array.isArray(entree)) {
      erreurs.push({ champ: `${champ.nom}[${index}]`, raison: 'Élément attendu : un objet.' });
      return;
    }
    const brut = entree as Record<string, unknown>;
    const propre: Record<string, unknown> = {};
    for (const cle of Object.keys(brut)) {
      if (!declares.has(cle)) {
        erreurs.push({ champ: `${champ.nom}[${index}].${cle}`, raison: 'Champ non prévu par le schéma.' });
      }
    }
    for (const sous of sousChamps) {
      const v = brut[sous.nom];
      if (v === undefined || v === null || v === '') continue;
      if (sous.type === 'nombre') {
        if (typeof v !== 'number' || !Number.isFinite(v)) {
          erreurs.push({ champ: `${champ.nom}[${index}].${sous.nom}`, raison: 'Un nombre fini est attendu.' });
          continue;
        }
        if (v < (sous.min ?? 0)) {
          erreurs.push({ champ: `${champ.nom}[${index}].${sous.nom}`, raison: `Valeur inférieure au minimum autorisé (${sous.min ?? 0}).` });
          continue;
        }
        if (sous.max !== undefined && v > sous.max) {
          erreurs.push({ champ: `${champ.nom}[${index}].${sous.nom}`, raison: `Valeur supérieure au maximum autorisé (${sous.max}).` });
          continue;
        }
        propre[sous.nom] = v;
      } else if (typeof v === 'string') {
        const texte = v.trim();
        if (sous.max !== undefined && texte.length > sous.max) {
          erreurs.push({ champ: `${champ.nom}[${index}].${sous.nom}`, raison: `Texte trop long (maximum ${sous.max} caractères).` });
          continue;
        }
        if (texte) propre[sous.nom] = texte;
      } else {
        erreurs.push({ champ: `${champ.nom}[${index}].${sous.nom}`, raison: 'Un texte est attendu.' });
      }
    }
    resultat.push(propre);
  });
  return erreurs.length ? null : resultat;
}

const CLES_INTERDITES = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Valide un objet de données libres borné (outils génériques de modules) :
 * profondeur, taille et clés dangereuses contrôlées ; les valeurs sont
 * recopiées nettoyées. L'exécution revérifie en plus la catégorie et charge
 * la fiche courante avant toute fusion.
 */
function validerObjet(
  champ: ChampSchema,
  valeur: unknown,
  erreurs: ResultatValidation['erreurs'],
): Record<string, unknown> | null {
  if (!valeur || typeof valeur !== 'object' || Array.isArray(valeur)) {
    erreurs.push({ champ: champ.nom, raison: 'Un objet de données est attendu.' });
    return null;
  }
  let budget = 8000;
  const nettoyer = (v: unknown, profondeur: number, chemin: string): unknown => {
    if (profondeur > 4) throw new Error('trop profond');
    if (typeof v === 'string') {
      budget -= v.length;
      if (budget < 0) throw new Error('trop gros');
      return v.trim().slice(0, 2000);
    }
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) throw new Error('nombre invalide');
      budget -= 24;
      return v;
    }
    if (typeof v === 'boolean' || v === null) return v;
    if (Array.isArray(v)) {
      if (v.length > 60) throw new Error('liste trop longue');
      return v.map((entree, i) => nettoyer(entree, profondeur + 1, `${chemin}[${i}]`));
    }
    if (typeof v === 'object') {
      const entree = v as Record<string, unknown>;
      const cles = Object.keys(entree);
      if (cles.length > 40) throw new Error('trop de champs');
      for (const cle of cles) {
        if (CLES_INTERDITES.has(cle)) throw new Error(`clé interdite : ${cle}`);
      }
      const sortie: Record<string, unknown> = {};
      for (const cle of cles) sortie[cle] = nettoyer(entree[cle], profondeur + 1, `${chemin}.${cle}`);
      return sortie;
    }
    throw new Error('valeur non admise');
  };
  try {
    return nettoyer(valeur, 0, champ.nom) as Record<string, unknown>;
  } catch (cause) {
    erreurs.push({ champ: champ.nom, raison: `Données invalides (${cause instanceof Error ? cause.message : 'erreur'}).` });
    return null;
  }
}

/**
 * Vérifie qu'une date ISO existe réellement.
 *
 * `Date.parse('2026-02-31T00:00:00Z')` ne renvoie pas `NaN` : JavaScript
 * REPORTE au 3 mars. Sans ce contrôle, une échéance impossible serait acceptée
 * et deviendrait silencieusement une autre date. On compare donc l'aller-retour.
 */
export function dateReelle(valeur: string): boolean {
  if (!FORMAT_DATE.test(valeur)) return false;
  const temps = Date.parse(`${valeur}T00:00:00Z`);
  if (Number.isNaN(temps)) return false;
  return new Date(temps).toISOString().slice(0, 10) === valeur;
}

/**
 * Valide des arguments contre le schéma de l'outil.
 *
 * Stricte par construction : un champ NON déclaré est refusé. C'est ce qui
 * empêche un contenu externe de glisser un champ arbitraire (par exemple
 * `"statut": "payee"`) dans une écriture.
 */
export function validerArguments(nom: NomOutil, args: unknown): ResultatValidation {
  const definition = outil(nom);
  const erreurs: ResultatValidation['erreurs'] = [];
  const donnees: Record<string, unknown> = {};

  if (args === null || typeof args !== 'object' || Array.isArray(args)) {
    return { valide: false, erreurs: [{ champ: '*', raison: 'Les arguments doivent être un objet.' }], donnees: {} };
  }

  const brut = args as Record<string, unknown>;
  const declares = new Set(definition.champs.map((champ) => champ.nom));

  for (const cle of Object.keys(brut)) {
    if (!declares.has(cle)) {
      erreurs.push({ champ: cle, raison: 'Champ non prévu par le schéma de cet outil.' });
    }
  }

  for (const champ of definition.champs) {
    const valeur = brut[champ.nom];

    if (valeur === undefined || valeur === null || valeur === '') {
      if (champ.obligatoire) erreurs.push({ champ: champ.nom, raison: 'Champ obligatoire manquant.' });
      continue;
    }

    if (champ.type === 'nombre') {
      if (typeof valeur !== 'number' || !Number.isFinite(valeur)) {
        erreurs.push({ champ: champ.nom, raison: 'Un nombre fini est attendu.' });
        continue;
      }
      const borneMin = champ.min ?? 0;
      if (valeur < borneMin && !(champ.signe && valeur < 0)) {
        erreurs.push({ champ: champ.nom, raison: `Valeur inférieure au minimum autorisé (${borneMin}).` });
        continue;
      }
      if (valeur < 0 && !champ.signe) {
        erreurs.push({ champ: champ.nom, raison: 'Une valeur négative n’est pas acceptée.' });
        continue;
      }
      if (champ.max !== undefined && valeur > champ.max) {
        erreurs.push({ champ: champ.nom, raison: `Valeur supérieure au maximum autorisé (${champ.max}).` });
        continue;
      }
      donnees[champ.nom] = valeur;
      continue;
    }

    if (champ.type === 'objet') {
      const nettoye = validerObjet(champ, valeur, erreurs);
      if (nettoye !== null) donnees[champ.nom] = nettoye;
      continue;
    }

    if (champ.type === 'liste') {
      const nettoye = validerListe(champ, valeur, erreurs);
      if (nettoye !== null) donnees[champ.nom] = nettoye;
      continue;
    }

    if (typeof valeur !== 'string') {
      erreurs.push({ champ: champ.nom, raison: 'Un texte est attendu.' });
      continue;
    }

    const texte = valeur.trim();

    if (champ.type === 'date') {
      if (!dateReelle(texte)) {
        erreurs.push({ champ: champ.nom, raison: 'Date attendue au format AAAA-MM-JJ.' });
        continue;
      }
      donnees[champ.nom] = texte;
      continue;
    }

    if (champ.max !== undefined && texte.length > champ.max) {
      erreurs.push({ champ: champ.nom, raison: `Texte trop long (maximum ${champ.max} caractères).` });
      continue;
    }

    if (champ.valeurs && !champ.valeurs.includes(texte)) {
      erreurs.push({ champ: champ.nom, raison: `Valeur hors liste autorisée (${champ.valeurs.join(', ')}).` });
      continue;
    }

    donnees[champ.nom] = texte;
  }

  return { valide: erreurs.length === 0, erreurs, donnees };
}

export interface PropositionAction {
  outil: NomOutil;
  label: string;
  donnees: Record<string, unknown>;
  sensibilite: SensibiliteAction;
  categorie: string;
  decision: DecisionAutonomie;
  /** Résumé lisible présenté à l'utilisateur avant validation. */
  resume: string;
}

/**
 * Prépare une action : validation du schéma PUIS décision d'autonomie.
 *
 * Une proposition n'écrit rien. Même quand l'autonomie autorise l'exécution,
 * l'appelant doit journaliser avant d'écrire (voir `journal.ts`).
 */
export function preparerAction(
  nom: NomOutil,
  args: unknown,
  reglages: Partial<Record<NomOutil, ReglageAutonomie>> = {},
): { ok: true; proposition: PropositionAction } | { ok: false; erreurs: ResultatValidation['erreurs'] } {
  const validation = validerArguments(nom, args);
  if (!validation.valide) return { ok: false, erreurs: validation.erreurs };

  const definition = outil(nom);
  const decision = deciderAutonomie(definition.sensibilite, reglages[nom]);

  return {
    ok: true,
    proposition: {
      outil: nom,
      label: definition.label,
      donnees: validation.donnees,
      sensibilite: definition.sensibilite,
      categorie: definition.categorie,
      decision,
      resume: `${definition.label} — ${resumeDonnees(validation.donnees)}`,
    },
  };
}

function resumeDonnees(donnees: Record<string, unknown>): string {
  const morceaux = Object.entries(donnees)
    .map(([cle, valeur]) => `${cle} : ${String(valeur)}`)
    .join(' · ');
  return morceaux || 'aucune donnée';
}
