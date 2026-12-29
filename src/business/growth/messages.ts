/**
 * Bibliothèque de modèles de messages commerciaux — logique pure.
 *
 * Onze scénarios du parcours client, chacun adapté à trois canaux
 * (WhatsApp, SMS, e-mail). Les textes de base sont des propositions
 * professionnelles éditables : l'utilisateur peut enregistrer sa propre
 * version (persistée dans `bg2_message_templates`), qui prime alors sur le
 * modèle de base pour le même scénario et le même canal.
 *
 * Honnêteté d'usage : ce module ne « envoie » rien. Il produit un texte à
 * copier ou à ouvrir dans l'application choisie par l'utilisateur ; aucun
 * statut d'envoi n'existe ici.
 */

export type CanalMessage = 'whatsapp' | 'sms' | 'email';
export type ScenarioMessage =
  | 'premier_contact'
  | 'presentation_offre'
  | 'relance_commerciale'
  | 'relance_apres_devis'
  | 'confirmation_commande'
  | 'confirmation_paiement'
  | 'livraison'
  | 'fidelisation'
  | 'reactivation'
  | 'objections'
  | 'recouvrement';

export const CANAUX_MESSAGE: readonly { value: CanalMessage; label: string }[] = [
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'sms', label: 'SMS' },
  { value: 'email', label: 'E-mail' },
];

export const SCENARIOS_MESSAGE: readonly { value: ScenarioMessage; label: string; description: string }[] = [
  { value: 'premier_contact', label: 'Premier contact', description: 'Première prise de contact, présentation courte et ouverture de la conversation.' },
  { value: 'presentation_offre', label: 'Présentation d’une offre', description: 'Présenter un produit ou un service adapté au besoin du client.' },
  { value: 'relance_commerciale', label: 'Relance commerciale', description: 'Relancer un prospect ou un client après une première discussion.' },
  { value: 'relance_apres_devis', label: 'Relance après devis', description: 'Suivre un devis envoyé : rappeler l’offre et lever les hésitations.' },
  { value: 'confirmation_commande', label: 'Confirmation de commande', description: 'Confirmer la commande passée et les prochaines étapes.' },
  { value: 'confirmation_paiement', label: 'Confirmation de paiement', description: 'Accuser réception d’un paiement, en précisant le montant et le reste éventuel.' },
  { value: 'livraison', label: 'Livraison', description: 'Annoncer l’expédition ou la mise à disposition, avec la date.' },
  { value: 'fidelisation', label: 'Fidélisation', description: 'Remercier un client fidèle et lui proposer un avantage.' },
  { value: 'reactivation', label: 'Réactivation client inactif', description: 'Reprendre contact avec un client sans nouvelles depuis longtemps.' },
  { value: 'objections', label: 'Gestion des objections', description: 'Répondre aux objections fréquentes (prix, délai, confiance) sans pression.' },
  { value: 'recouvrement', label: 'Recouvrement', description: 'Relancer un impayé avec fermeté mesurée et proposition de solution.' },
];

export interface ModeleBase {
  scenario: ScenarioMessage;
  canal: CanalMessage;
  objet?: string;
  texte: string;
}

/** Modèle personnalisé enregistré par l'utilisateur (prioritaire sur la base). */
export interface ModelePersonnalise {
  id: string;
  scenario: ScenarioMessage;
  canal: CanalMessage;
  nom: string;
  objet: string;
  texte: string;
  updatedAt: string;
}

export interface ModeleResolu {
  scenario: ScenarioMessage;
  canal: CanalMessage;
  objet: string;
  texte: string;
  source: 'base' | 'personnalise';
  /** Nom du modèle personnalisé gagnant, `null` pour un modèle de base. */
  nom: string | null;
}

const base = (scenario: ScenarioMessage, canal: CanalMessage, texte: string, objet?: string): ModeleBase =>
  ({ scenario, canal, texte, ...(objet ? { objet } : {}) });

/**
 * Textes de base. Variables reconnues :
 * {{client}} {{entreprise}} {{produit}} {{montant}} {{date}} {{echeance}}
 * {{numero}} {{lien}} — voir `remplirModele`.
 */
export const MODELES_DE_BASE: readonly ModeleBase[] = [
  /* ------------------------------------------------ premier contact */
  base('premier_contact', 'whatsapp',
    `Bonjour {{client}}, je me présente : je travaille chez {{entreprise}}.\nNous aidons nos clients avec {{produit}}, et je pensais que cela pourrait vous intéresser.\nSeriez-vous disponible pour un court échange cette semaine ? Je peux vous expliquer en quelques minutes, sans engagement.`),
  base('premier_contact', 'sms',
    `Bonjour {{client}}, {{entreprise}} : nous proposons {{produit}}. Un court échange pour vous présenter ? Merci de répondre OUI ou de nous appeler.`),
  base('premier_contact', 'email',
    `Bonjour {{client}},\n\nJe me présente : je travaille au sein de {{entreprise}}. Nous accompagnons nos clients sur {{produit}}, et je souhaitais échanger avec vous à ce sujet.\n\nSeriez-vous disponible pour un court appel cette semaine ? Je vous exposerai l’essentiel en quelques minutes, sans aucun engagement.\n\nAu plaisir de vous lire,`,
    'Première prise de contact — {{entreprise}}'),

  /* ------------------------------------------------ présentation d’offre */
  base('presentation_offre', 'whatsapp',
    `Bonjour {{client}}, comme convenu, voici notre offre : {{produit}} à {{montant}}.\nC’est adapté à ce que vous m’avez décrit : qualité suivie, livraison possible dès {{date}}.\nJe peux vous envoyer le détail complet (devis) si vous le souhaitez — dites-moi simplement « oui ».`),
  base('presentation_offre', 'sms',
    `Bonjour {{client}}, {{entreprise}} vous propose {{produit}} à {{montant}} (dispo dès le {{date}}). Je vous envoie le détail ? Répondez OUI.`),
  base('presentation_offre', 'email',
    `Bonjour {{client}},\n\nSuite à notre échange, voici notre proposition :\n\n• Produit / service : {{produit}}\n• Tarif : {{montant}}\n• Disponibilité : à partir du {{date}}\n\n{{lien}}\n\nSi cette offre vous convient, je vous prépare un devis détaillé. N’hésitez pas à me poser vos questions.\n\nBien cordialement,`,
    'Votre offre {{produit}} — {{entreprise}}'),

  /* ------------------------------------------------ relance commerciale */
  base('relance_commerciale', 'whatsapp',
    `Bonjour {{client}}, je me permets de revenir vers vous au sujet de {{produit}} dont nous avions parlé.\nJe reste à votre disposition pour répondre à vos questions ou convenir d’un rendez-vous. Une réponse rapide nous aiderait à vous réserver le stock.\nMerci et bonne journée !`),
  base('relance_commerciale', 'sms',
    `Bonjour {{client}}, {{entreprise}} revient vers vous pour {{produit}}. Une question ? Un rendez-vous ? Répondez à ce SMS, merci.`),
  base('relance_commerciale', 'email',
    `Bonjour {{client}},\n\nJe reviens vers vous au sujet de {{produit}} dont nous avions discuté récemment.\n\nJe reste bien entendu à votre disposition pour tout complément d’information, une démonstration ou un rendez-vous à votre convenance.\n\nJe vous remercie pour votre retour.\n\nCordialement,`,
    'Suivi — votre demande {{produit}}'),

  /* ------------------------------------------------ relance après devis */
  base('relance_apres_devis', 'whatsapp',
    `Bonjour {{client}}, avez-vous pu consulter notre devis {{numero}} ({{montant}}) ?\nIl est valable jusqu’au {{echeance}}. Si un point mérite d’être ajusté, dites-le-moi : je peux l’adapter à votre budget.\nVoici le lien pour le relire : {{lien}}`),
  base('relance_apres_devis', 'sms',
    `Bonjour {{client}}, devis {{numero}} de {{montant}} (valide jusqu’au {{echeance}}). Une question, un ajustement ? {{entreprise}} vous répond ici.`),
  base('relance_apres_devis', 'email',
    `Bonjour {{client}},\n\nJe me permets de revenir vers vous concernant notre devis {{numero}} d’un montant de {{montant}}, valable jusqu’au {{echeance}}.\n\nVous pouvez le consulter ici : {{lien}}\n\nSi vous souhaitez ajuster une quantité, un délai ou un point du devis, écrivez-moi : je vous renvoie une version corrigée sans frais.\n\nMerci pour votre confiance,\n`,
    'Votre devis {{numero}} — {{montant}}'),

  /* ------------------------------------------------ confirmation commande */
  base('confirmation_commande', 'whatsapp',
    `Merci {{client}} ! Votre commande est bien confirmée 🎉\n• Articles : {{produit}}\n• Montant : {{montant}}\n• Prochaine étape : préparation, livraison prévue le {{date}}.\nJe vous tiens au courant dès l’expédition.`),
  base('confirmation_commande', 'sms',
    `Merci {{client}} ! Commande confirmée chez {{entreprise}} : {{produit}}, {{montant}}. Livraison prévue le {{date}}.`),
  base('confirmation_commande', 'email',
    `Bonjour {{client}},\n\nVotre commande est bien confirmée, merci pour votre confiance.\n\n• Articles : {{produit}}\n• Montant : {{montant}}\n• Livraison prévue : le {{date}}\n\nNous vous préviendrons dès l’expédition. Pour toute question, répondez simplement à cet e-mail.\n\nBien cordialement,\n{{entreprise}}`,
    'Confirmation de commande — {{montant}}'),

  /* ------------------------------------------------ confirmation paiement */
  base('confirmation_paiement', 'whatsapp',
    `Merci {{client}}, votre paiement de {{montant}} est bien reçu ✅\nIl concerne : {{produit}}.\n{{entreprise}} vous remercie pour votre confiance.`),
  base('confirmation_paiement', 'sms',
    `Merci {{client}} : paiement de {{montant}} bien reçu chez {{entreprise}} ({{produit}}).`),
  base('confirmation_paiement', 'email',
    `Bonjour {{client}},\n\nNous accusons réception de votre paiement de {{montant}} concernant {{produit}}.\n\nMerci pour votre confiance — n’hésitez pas à revenir vers nous pour toute question.\n\nCordialement,\n{{entreprise}}`,
    'Paiement de {{montant}} bien reçu — merci'),

  /* ------------------------------------------------ livraison */
  base('livraison', 'whatsapp',
    `Bonne nouvelle {{client}} ! Votre commande {{produit}} est en route 🚚\nLivraison prévue le {{date}}.\nPensez à préparer l’accueil de la livraison. Merci !`),
  base('livraison', 'sms',
    `{{client}}, votre commande {{produit}} part aujourd’hui. Livraison prévue le {{date}}. {{entreprise}}`),
  base('livraison', 'email',
    `Bonjour {{client}},\n\nVotre commande ({{produit}}) a été expédiée et sera livrée le {{date}}.\n\nMerci de prévoir quelqu’un sur place pour la réception. En cas d’empêchement, prévenez-nous : nous ajusterons la livraison.\n\nBien cordialement,\n{{entreprise}}`,
    'Votre commande {{produit}} arrive le {{date}}'),

  /* ------------------------------------------------ fidélisation */
  base('fidelisation', 'whatsapp',
    `Bonjour {{client}}, toute l’équipe {{entreprise}} vous remercie pour votre fidélité 🙏\nEn vous remerciant, nous vous réservons une attention particulière sur votre prochain achat de {{produit}}.\nDites-moi simplement ce qu’il vous faut, je m’occupe du reste.`),
  base('fidelisation', 'sms',
    `Merci {{client}} pour votre fidélité chez {{entreprise}} ! Une attention vous attend sur {{produit}} : écrivez-nous.`),
  base('fidelisation', 'email',
    `Bonjour {{client}},\n\nToute l’équipe {{entreprise}} vous remercie pour votre fidélité et la confiance que vous nous accordez.\n\nÀ l’occasion de votre prochain achat ({{produit}}), nous serons heureux de vous proposer un avantage dédié. Dites-nous simplement ce dont vous avez besoin.\n\nAvec toute notre reconnaissance,`,
    'Merci pour votre fidélité'),

  /* ------------------------------------------------ réactivation */
  base('reactivation', 'whatsapp',
    `Bonjour {{client}}, cela fait un moment que nous n’avons pas eu de vos nouvelles chez {{entreprise}}.\nJ’espère que tout va bien de votre côté. Si {{produit}} peut encore vous être utile, je peux vous proposer une offre adaptée — sans engagement.\nAu plaisir de vous relire !`),
  base('reactivation', 'sms',
    `Bonjour {{client}}, {{entreprise}} pense à vous : toujours besoin de {{produit}} ? Répondez-nous, on s’adapte à votre budget.`),
  base('reactivation', 'email',
    `Bonjour {{client}},\n\nCela fait quelque temps que nous n’avons pas eu le plaisir d’échanger. J’espère que votre activité se porte bien.\n\nSi {{produit}} peut encore vous être utile, je peux vous proposer une offre ajustée à vos besoins actuels — sans engagement.\n\nAu plaisir de vous relire,\n{{entreprise}}`,
    'Des nouvelles de {{entreprise}}'),

  /* ------------------------------------------------ objections */
  base('objections', 'whatsapp',
    `Je comprends tout à fait votre hésitation, {{client}} — c’est une décision importante.\nSur le prix ({{montant}}) : ce tarif inclut le suivi et la garantie, ce qui évite bien des coûts cachés ensuite.\nSouhaitez-vous que je vous détaille ce qui est inclus, point par point ?`),
  base('objections', 'sms',
    `{{client}}, je comprends votre hésitation sur {{montant}}. Le suivi est inclus. Voulez-vous le détail point par point ? {{entreprise}}`),
  base('objections', 'email',
    `Bonjour {{client}},\n\nMerci pour votre franchise concernant vos réserves — elles sont légitimes.\n\nPour le tarif de {{montant}}, voici ce qui est inclus : {{produit}}, le suivi complet et la garantie. C’est ce qui fait la différence avec une offre moins chère mais sans accompagnement.\n\nSi le délai ou un autre point vous préoccupe, dites-le-moi : nous trouverons une solution adaptée.\n\nBien cordialement,`,
    'Vos questions sur {{produit}} — en toute transparence'),

  /* ------------------------------------------------ recouvrement */
  base('recouvrement', 'whatsapp',
    `Bonjour {{client}}, nous vous contactons au sujet de la facture {{numero}} ({{montant}}), échue le {{echeance}}.\nNous n’avons pas encore reçu votre règlement. Pourriez-vous nous indiquer la date de paiement prévue ?\nSi une difficulté passagère existe, parlons-en : un échéancier peut être trouvé.\nMerci de votre retour. — {{entreprise}}`),
  base('recouvrement', 'sms',
    `Bonjour {{client}}, facture {{numero}} ({{montant}}) échue le {{echeance}} chez {{entreprise}}. Pouvez-vous nous indiquer la date de règlement prévue ? Merci.`),
  base('recouvrement', 'email',
    `Bonjour {{client}},\n\nNous nous permettons de vous relancer au sujet de la facture {{numero}} d’un montant de {{montant}}, échue le {{echeance}}.\n\nÀ ce jour, nous n’avons pas réceptionné votre règlement. Merci de nous indiquer la date à laquelle vous prévoyez de procéder au paiement.\n\nSi vous rencontrez une difficulté momentanée, nous sommes ouverts à la discussion pour trouver ensemble une solution (par exemple un paiement échelonné).\n\nDans l’attente de votre retour, je vous remercie.\n\nCordialement,\n{{entreprise}}`,
    'Relance — facture {{numero}} ({{montant}}) échue le {{echeance}}'),
];

const MOTIF_VARIABLE = /\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}/g;

/** Variables présentes dans un texte (sans doublons, ordre d'apparition). */
export function variablesDuTexte(texte: string): string[] {
  const vues = new Set<string>();
  const resultat: string[] = [];
  for (const m of texte.matchAll(MOTIF_VARIABLE)) {
    const nom = m[1] ?? '';
    if (!vues.has(nom)) { vues.add(nom); resultat.push(nom); }
  }
  return resultat;
}

/**
 * Remplit les variables `{{nom}}`. Une variable absente de `variables` est
 * signalée dans `manquantes` et laissée visible (`{{nom}}`) : jamais de
 * valeur inventée ni de trou silencieux dans le message copié.
 */
export function remplirModele(texte: string, variables: Record<string, string>): { texte: string; manquantes: string[] } {
  const manquantes: string[] = [];
  const rempli = texte.replace(MOTIF_VARIABLE, (brut, nom: string) => {
    const valeur = variables[nom];
    if (valeur === undefined || valeur.trim() === '') {
      manquantes.push(nom);
      return brut;
    }
    return valeur.trim();
  });
  return { texte: rempli, manquantes: [...new Set(manquantes)] };
}

/**
 * Résout le modèle applicable : le personnalisé le plus récent du même
 * scénario + canal prime ; sinon le modèle de base. `null` si aucun des deux
 * n'existe (ne devrait pas arriver avec la bibliothèque ci-dessus).
 */
export function resoudreModele(
  scenario: ScenarioMessage,
  canal: CanalMessage,
  personnalises: readonly ModelePersonnalise[],
): ModeleResolu | null {
  const candidats = personnalises
    .filter((p) => p.scenario === scenario && p.canal === canal)
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  const perso = candidats[0];
  if (perso) {
    return {
      scenario, canal, objet: perso.objet, texte: perso.texte,
      source: 'personnalise', nom: perso.nom,
    };
  }
  const modeleBase = MODELES_DE_BASE.find((m) => m.scenario === scenario && m.canal === canal);
  if (!modeleBase) return null;
  return {
    scenario, canal, objet: modeleBase.objet ?? '', texte: modeleBase.texte,
    source: 'base', nom: null,
  };
}

/** Nom lisible d'une variable pour l'interface (« à renseigner »). */
export const LIBELLES_VARIABLES: Record<string, string> = {
  client: 'Nom du client',
  entreprise: 'Nom de votre entreprise',
  produit: 'Produit / service',
  montant: 'Montant (avec devise)',
  date: 'Date',
  echeance: 'Date d’échéance',
  numero: 'Numéro du document',
  lien: 'Lien du document',
};

export function libelleVariable(nom: string): string {
  return LIBELLES_VARIABLES[nom] ?? nom;
}
