/**
 * Administration du registre universel : traduction des motifs serveur et de
 * l'action attendue par ligne.
 *
 * Rien n'est déduit d'un prix absent : un modèle sans tarif catalogue reste
 * « prix non publié », un modèle sans devis reste « lancer le devis ».
 */

export type AdminActionKey = 'devis' | 'real_test' | 'activate' | 'price_unpublished' | 'coming_soon';

export interface AdminModelState {
  cost_usd?: number | string | null;
  quoted_amount_usd?: number | string | null;
  tested?: boolean | null;
  coming_soon?: boolean | null;
  action_key?: string | null;
  action_label?: string | null;
  blockers?: unknown;
}

export const ACTION_TEXT: Record<AdminActionKey, { label: string; button: string; help: string }> = {
  devis: {
    label: 'Prix non vérifié',
    button: 'Lancer le devis',
    help: 'Le prix catalogue du fournisseur n’a pas été vérifié par un devis : lancez d’abord le devis.',
  },
  real_test: {
    label: 'Devis vérifié',
    button: 'Lancer le test réel',
    help: 'Le devis est enregistré : un test réel réussi est requis avant toute activation.',
  },
  activate: {
    label: 'Test réel réussi',
    button: 'Activer',
    help: 'Devis vérifié et test réel réussi : l’activation est une décision d’administrateur, modèle par modèle.',
  },
  price_unpublished: {
    label: 'Prix non publié',
    button: 'Prix non publié par le fournisseur',
    help: 'Aucun prix n’est renvoyé par le fournisseur : aucun devis n’est possible, rien n’est estimé à sa place.',
  },
  coming_soon: {
    label: 'Annoncé bientôt',
    button: 'Annoncé « bientôt disponible »',
    help: 'Le fournisseur annonce le modèle sans le rendre disponible : aucune action avant sa mise en service.',
  },
};

const num = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
  return null;
};

/** État d'action d'une ligne : le serveur fait foi, l'affichage ne l'invente pas. */
export function actionKeyOf(model: AdminModelState): AdminActionKey {
  const fromServer = model.action_key;
  if (fromServer && fromServer in ACTION_TEXT) return fromServer as AdminActionKey;
  if (model.coming_soon === true) return 'coming_soon';
  if (num(model.cost_usd) === null) return 'price_unpublished';
  if (num(model.quoted_amount_usd) !== null && model.tested === true) return 'activate';
  if (num(model.quoted_amount_usd) !== null) return 'real_test';
  return 'devis';
}

export interface BlockerExplanation { code: string; title: string; todo: string }

const BLOCKERS: Record<string, { title: string; todo: string }> = {
  REAL_TEST_PENDING: {
    title: 'Test réel jamais exécuté',
    todo: 'Lancer un test réel après un devis vérifié.',
  },
  CONSTRAINT_REVIEW_REQUIRED: {
    title: 'Contraintes d’entrée non revues',
    todo: 'Revoir les contraintes du schéma (valeurs minimales, maximales, formats).',
  },
  RESPONSE_CONTRACT_UNSUPPORTED: {
    title: 'Réponse du fournisseur non raccordable',
    todo: 'Écrire l’adaptateur de lecture de la réponse.',
  },
  OUTPUT_FORMAT_UNSUPPORTED: {
    title: 'Format de sortie non pris en charge',
    todo: 'Ajouter la prise en charge du format renvoyé.',
  },
  ENDPOINT_CONFLICT: {
    title: 'Endpoint de fiche incohérent',
    todo: 'Vérifier l’endpoint déclaré contre le catalogue du fournisseur.',
  },
  UPLOAD_FORMAT_UNSUPPORTED: {
    title: 'Format de fichier d’entrée non pris en charge',
    todo: 'Ajouter le format à la liste des imports autorisés.',
  },
  SCHEMA_UNSUPPORTED: {
    title: 'Schéma d’entrée non exploitable',
    todo: 'Qualifier le schéma ou exclure le modèle du Studio.',
  },
  OPENAPI_OPERATION_UNCONFIRMED: {
    title: 'Opération OpenAPI non confirmée',
    todo: 'Confirmer l’opération dans la spécification du fournisseur.',
  },
};

/** Motifs lisibles, avec ce qu'il faut faire. Un code inconnu est affiché tel quel. */
export function explainBlockers(blockers: unknown): BlockerExplanation[] {
  if (!Array.isArray(blockers)) return [];
  return blockers
    .filter((code): code is string => typeof code === 'string' && code.length > 0)
    .map((code) => {
      const known = BLOCKERS[code];
      return known
        ? { code, title: known.title, todo: known.todo }
        : { code, title: code, todo: 'Motif non documenté : à qualifier avant activation.' };
    });
}

/** « non publié » plutôt qu'un vide ambigu dans le tableau. */
export function priceLabel(value: unknown): string {
  const amount = num(value);
  return amount === null ? 'non publié' : `${amount.toFixed(4)} USD`;
}

export function quoteLabel(value: unknown): string {
  const amount = num(value);
  return amount === null ? 'aucun devis' : `${amount.toFixed(4)} USD`;
}
