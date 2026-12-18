export class AppError extends Error {
  code: string;
  constructor(message: string, code = 'UNKNOWN_ERROR') {
    super(message);
    this.name = 'AppError';
    this.code = code;
  }
}

const DB_MESSAGES: Array<[RegExp, string]> = [
  [/quota_exceeded:script/i, 'Limite mensuelle de scripts atteinte pour votre formule.'],
  [/quota_exceeded:prompt/i, 'Limite mensuelle de prompts atteinte pour votre formule.'],
  [/quota_exceeded:video/i, 'Limite mensuelle de vidéos atteinte pour votre formule.'],
  [/quota_exceeded/i, 'Limite d’utilisation mensuelle atteinte.'],
  [/project_limit_reached/i, 'Nombre maximum de projets atteint pour votre formule. Archivez un projet ou changez de formule.'],
  [/insufficient_credits/i, 'Crédits insuffisants. Rechargez votre solde depuis l’abonnement.'],
  [/account_not_active/i, 'Votre compte est suspendu. Contactez l’administration.'],
  [/not_authenticated/i, 'Session expirée, veuillez vous reconnecter.'],
  [/service_unavailable/i, 'Ce service de génération n’est pas disponible actuellement.'],
  [/saspay_order_requires_verified_payment/i, 'Une commande SasPay ne peut pas être validée à la main : elle n’est réglée que par un paiement vérifié auprès de SasPay.'],
  [/saspay_order_requires_payment_service|saspay_provider_name_reserved/i, 'Les paiements SasPay ne peuvent être créés que par le service de paiement.'],
  [/refund_reason_required/i, 'Indiquez le motif du remboursement (5 à 500 caractères).'],
  [/refund_amount_out_of_bounds/i, 'Le montant à rembourser dépasse ce qui peut être rendu pour cette commande.'],
  [/refund_credits_already_consumed/i, 'Une partie des crédits a déjà été utilisée : seul un remboursement partiel, à confirmer, est possible.'],
  [/refund_period_already_consumed/i, 'Une partie de la période a déjà été consommée : seul un remboursement partiel, à confirmer, est possible.'],
  [/refund_wallet_has_reserved_credits/i, 'Des générations sont en cours sur ce compte. Attendez leur fin avant de rembourser.'],
  [/refund_nothing_recoverable/i, 'Il ne reste rien à reprendre sur cette commande : aucun remboursement n’est possible.'],
  [/refund_wallet_missing/i, 'Le solde de crédits de ce compte est introuvable : remboursement impossible depuis la console.'],
  [/refund_subscription_missing/i, 'L’abonnement lié à ce paiement est introuvable : remboursement impossible depuis la console.'],
  [/refund_requires_paid_order/i, 'Seul un paiement confirmé peut être remboursé.'],
  [/refund_subscription_plan_changed/i, 'L’abonnement est passé à une autre formule depuis ce paiement : la période payée ici est terminée, il ne reste rien à reprendre.'],
  [/subscription_conflict_is_final/i, 'Ce paiement a été encaissé sans pouvoir être appliqué : il ne peut qu’être remboursé intégralement.'],
  [/business_other_plan_payment_in_progress/i, 'Un paiement est déjà en cours pour une autre formule. Terminez-le ou attendez son expiration avant d’en choisir une autre.'],
  [/refund_settlement_requires_reference/i, 'Indiquez la référence du versement (3 à 120 caractères).'],
  [/refund_already_settled/i, 'Le versement de ce remboursement est déjà attesté, avec une autre référence.'],
  [/refund_not_recorded/i, 'Enregistrez d’abord le remboursement avant d’attester le versement.'],
  [/refund_is_immutable|refund_requires_refund_service|refund_requires_credit_recovery/i, 'Un remboursement enregistré ne peut plus être modifié.'],
  [/already_refunded/i, 'Cette commande est déjà remboursée.'],
  [/anomaly_requires_decision/i, 'Cette alerte ne se classe pas : tranchez la commande dans « Paiements sans réponse » (rattacher le paiement, ou attester qu’aucun encaissement n’existe).'],
  [/review_note_required/i, 'Décrivez ce que vous avez vérifié chez SasPay (10 à 500 caractères).'],
  [/payment_not_under_review/i, 'Cette commande n’est pas (ou plus) en rapprochement manuel.'],
  [/payment_under_review/i, 'Un paiement de ce compte est en cours de vérification : aucun autre paiement ne peut être lancé tant qu’il n’est pas confirmé ou annulé.'],
  [/payment_attempt_in_progress/i, 'Un paiement est déjà en cours d’envoi pour ce compte. Patientez quelques secondes.'],
  [/anomaly_note_required/i, 'Décrivez ce qui a été fait (5 à 500 caractères) avant de classer l’anomalie.'],
  [/anomaly_not_found/i, 'Cette anomalie est introuvable ou déjà classée.'],
  [/payment_order_not_found/i, 'Commande introuvable.'],
  [/paid_order_is_terminal|recharge_order_identity_is_immutable|payment_order_identity_is_immutable|provider_reference_is_immutable/i, 'Cette commande ne peut plus être modifiée.'],
  [/pricing_policy_invalid/i, 'Politique de prix invalide : provision et arrondi doivent être des montants entiers, l’arrondi d’au moins 1 unité.'],
  [/tariff_source_required/i, 'Indiquez d’où vient ce tarif (documentation SasPay ou document du propriétaire) et sa référence, en 5 caractères au moins.'],
  [/tariff_note_required/i, 'Indiquez pourquoi cette ligne est close (5 caractères au moins).'],
  [/tariff_already_closed/i, 'Cette ligne de barème est déjà close.'],
  [/tariff_not_found/i, 'Ligne de barème introuvable.'],
  [/tariff_invalid/i, 'Ligne de barème invalide : vérifiez la devise, les bornes de montant et le taux. Un tarif nul doit être confirmé explicitement.'],
  [/fee_schedule_is_append_only/i, 'Une ligne de barème ne se modifie pas : fermez-la, puis ajoutez la nouvelle.'],
  [/pricing_currency_not_configured/i, 'Aucune provision n’est configurée pour cette devise.'],
  [/pricing_not_convergent/i, 'Le barème rend ce prix incalculable (frais supérieurs ou égaux au montant). Vérifiez les lignes de ce pays.'],
  [/pricing_invalid_base/i, 'Montant invalide.'],
  [/invalid_product/i, 'Produit inconnu.'],
  [/forbidden/i, 'Vous n’avez pas les droits nécessaires pour cette action.'],
  [/job_not_cancellable/i, 'Cette génération ne peut plus être annulée.'],
  [/cannot_remove_last_admin/i, 'Impossible de retirer le dernier administrateur de la plateforme.'],
  [/plan_not_found/i, 'Formule introuvable.'],
  [/Recharge pricing is not configured/i, 'La tarification des recharges n’est pas configurée pour ce pays.'],
  [/Recharge amount outside configured limits/i, 'Le montant saisi est hors des limites autorisées.'],
  [/Code promotionnel invalide/i, 'Code promotionnel invalide.'],
  [/Code promotionnel expiré/i, 'Ce code promotionnel a expiré.'],
  [/déjà utilisé au maximum/i, 'Vous avez déjà utilisé ce code promotionnel.'],
  [/duplicate key value violates unique constraint/i, 'Cette entrée existe déjà.'],
  [/violates row-level security/i, 'Action refusée par les règles de sécurité.'],
  [/invalid input syntax/i, 'Une valeur saisie est invalide.'],
  [/source_too_large/i, 'La vidéo source dépasse la taille maximale acceptée par ce modèle (50 Mo).'],
  [/source_too_long/i, 'La vidéo source atteint ou dépasse la durée maximale acceptée par ce modèle (15 secondes).'],
  [/source_duration_unknown/i, 'La durée de la vidéo source est inconnue : ce modèle ne peut pas vérifier la limite autorisée.'],
  [/source_format_unsupported/i, 'Ce modèle accepte uniquement une vidéo source MP4 ou MOV.'],
  [/source_has_extensions/i, 'Cette vidéo source possède des prolongements. Elle ne peut pas être supprimée définitivement : archivez-la pour conserver ses prolongements.'],
  [/source_extension_in_progress/i, 'Un prolongement de cette vidéo est en cours. Attendez sa fin avant de la supprimer.'],
  [/already_archived/i, 'Cette vidéo est déjà archivée.'],
  [/invalid_extension_seconds/i, 'Durée ajoutée hors des bornes autorisées par ce modèle.'],
  [/request_id_unavailable/i, 'Ce modèle Seedance 2.0 exige une vidéo issue d’une génération Seedance 2.0 sauvegardée.'],
  [/PARAMETER_INVALID|parameter_invalid/i, 'Combinaison de paramètres non prise en charge par ce modèle.'],
  [/RATE_LIMITED|rate_limited/i, 'Trop de demandes de devis. Patientez quelques secondes avant de réessayer.'],
  [/invalid_idempotency_key/i, 'Identifiant d’opération invalide. Relancez la génération.'],
  [/MUAPI_NOT_CONFIGURED/i, 'La génération vidéo est indisponible pour le moment. Réessayez plus tard.'],
  [/MODEL_UNAVAILABLE/i, 'Ce modèle vidéo n’est plus disponible. Choisissez-en un autre.'],
  [/MODEL_NOT_FOUND/i, 'Modèle vidéo introuvable.'],
  [/IMAGE_MISSING/i, 'Ce modèle exige une image de référence (produit ou avatar).'],
  [/SCRIPT_MISSING/i, 'Générez ou saisissez un script avant de lancer la vidéo.'],
  [/MUAPI_SUBMIT_ERROR/i, 'La génération n’a pas pu être lancée. Vérifiez les paramètres et réessayez.'],
  [/MUAPI_NO_REQUEST_ID/i, 'La génération n’a pas pu être confirmée. Vos crédits ont été restitués.'],
  [/timeout/i, 'Le service vidéo n’a pas répondu à temps. Vos crédits ont été restitués.'],
  [/AI_NOT_CONFIGURED/i, 'L’assistance IA est indisponible pour le moment. Saisissez votre script ou votre prompt manuellement.'],
  [/AI_PROVIDERS_NOT_CONFIGURED/i, 'Aucun service IA n’est disponible pour le moment. Aucune réponse n’est simulée.'],
  [/BG_INSUFFICIENT_CREDITS|bg_insufficient_credits/i, 'Crédits SORAHNEX Grow épuisés. Vos crédits Studio UGC ne sont jamais utilisés dans SORAHNEX Grow.'],
  [/BG_INSUFFICIENT_QUOTA|bg_insufficient_quota/i, 'Quota SORAHNEX Grow atteint pour cette période. Vos crédits Studio UGC restent totalement séparés.'],
  [/NO_VERIFIED_PROVIDER/i, 'Aucun service IA n’est disponible pour cette demande. Réessayez plus tard.'],
  [/PROVIDER_NOT_CONFIGURED/i, 'Ce service IA est indisponible pour le moment.'],
  [/PROVIDER_SPEND_DISABLED/i, 'Les générations vidéo payantes sont temporairement suspendues par l’administration. Aucun crédit n’a été débité.'],
  [/PROVIDER_SPEND_CAP_EXCEEDED/i, 'Le budget fournisseur disponible ne couvre pas cette génération. Aucun crédit n’a été débité.'],
  [/PROVIDER_SPEND_UNAVAILABLE/i, 'La vérification du budget fournisseur est momentanément indisponible. Aucun appel payant n’a été lancé.'],
  [/PROVIDER_SPEND_ALREADY_RESERVED/i, 'Une vérification de budget est déjà en cours pour cette génération. Actualisez le suivi.'],
  [/PROVIDER_ADAPTER_NOT_IMPLEMENTED/i, 'Cette fonctionnalité n’est pas encore disponible.'],
  [/business_memory_consent_required/i, 'La mémoire métier est désactivée pour cette entreprise. Activez le consentement avant d’enregistrer des souvenirs.'],
  [/AI_EMPTY_RESPONSE/i, 'Le service IA n’a renvoyé aucun contenu exploitable. Aucun texte n’est simulé ; réessayez ou saisissez votre texte manuellement.'],
  [/AI_PROVIDER_ERROR/i, 'Le service IA a rencontré une erreur. Aucun texte n’est simulé ; réessayez plus tard.'],
  [/AI_INTERNAL_ERROR/i, 'Une erreur inattendue est survenue côté IA. Aucun texte n’est simulé.'],
];

export function humanizeError(raw: string | undefined | null, fallback = 'Une erreur est survenue. Réessayez.'): string {
  if (!raw) return fallback;
  for (const [pattern, message] of DB_MESSAGES) if (pattern.test(raw)) return message;
  if (/Failed to send a request to the Edge Function|FunctionsFetchError/i.test(raw)) {
    return 'Impossible de joindre un service SORAHNEX (réseau ou CORS). Vérifiez votre connexion puis réessayez.';
  }
  if (/fetch failed|network|Failed to fetch|NetworkError/i.test(raw)) return 'Connexion impossible. Vérifiez votre réseau puis réessayez.';
  return raw.length > 260 ? `${raw.slice(0, 260)}…` : raw;
}

/** Messages clairs pour les codes moteur dont le message par défaut est générique. */
const RUNTIME_CODE_MESSAGES: Record<string, string> = {
  SOURCE_NOT_VIDEO: 'L’extension demande une vidéo comme source.',
  SOURCE_TOO_LARGE: 'La vidéo source dépasse la taille maximale acceptée par ce modèle (50 Mo).',
  SOURCE_TOO_LONG: 'La vidéo source atteint ou dépasse la durée maximale acceptée par ce modèle (15 secondes).',
  SOURCE_DURATION_UNKNOWN: 'La durée de la vidéo source est inconnue : ce modèle ne peut pas vérifier la limite autorisée.',
  SOURCE_FORMAT_UNSUPPORTED: 'Ce modèle accepte uniquement une vidéo source MP4 ou MOV.',
  INVALID_EXTENSION_SECONDS: 'Durée ajoutée hors des bornes autorisées par ce modèle.',
  SOURCE_HAS_EXTENSIONS: 'Cette vidéo source possède des prolongements. Elle ne peut pas être supprimée définitivement : archivez-la pour conserver ses prolongements.',
  SOURCE_EXTENSION_IN_PROGRESS: 'Un prolongement de cette vidéo est en cours. Attendez sa fin avant de la supprimer.',
  ALREADY_ARCHIVED: 'Cette vidéo est déjà archivée.',
  PROMPT_REQUIRED: 'Ce modèle demande une instruction pour prolonger la vidéo.',
  QUOTE_EXPIRED: 'Le devis a expiré. Recalculez-en un nouveau.',
  PARAMETER_INVALID: 'Combinaison de paramètres non prise en charge par ce modèle.',
  RATE_LIMITED: 'Trop de demandes de devis. Patientez quelques secondes avant de réessayer.',
  INVALID_REQUEST: 'La demande est incomplète.',
};

export function asAppError(error: unknown, fallback?: string): AppError {
  if (error instanceof AppError) {
    const mapped = RUNTIME_CODE_MESSAGES[error.code];
    return mapped && mapped !== error.message ? new AppError(mapped, error.code) : error;
  }
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  return new AppError(humanizeError(message, fallback), 'UNKNOWN_ERROR');
}
