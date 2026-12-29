/**
 * Studio → SORAHNEX Connect (réseaux sociaux Zernio).
 *
 * Les écrans Studio (MonteurCreation, VideoStudio) déposent un brouillon
 * dans `localStorage`, puis naviguent vers l'onglet « Réseaux sociaux » de
 * Connect, qui le charge dans le compositeur. Rien n'est publié depuis
 * Studio : l'utilisateur relit, choisit ses comptes et confirme dans
 * Connect — la confirmation serveur (`confirmed:true`) reste exigée par
 * l'Edge `sorahnex-connect`.
 *
 * Le média transféré est l'URL signée Storage au moment du clic : Zernio
 * copie le fichier dès la création de la publication, donc une URL valide
 * quelques minutes suffit.
 */
export interface SocialDraftHandoff {
  texte: string;
  mediaUrl?: string;
  /** 'studio' = bouton « Publier sur les réseaux » ; 'agent' = brouillon préparé par l'Agent IA (Phase 5). */
  source: 'studio' | 'agent';
  at: number;
}

export const SOCIAL_DRAFT_STORAGE_KEY = 'sorahnex.socialDraft';

export function envoyerVersReseauxSociaux(texte: string, mediaUrl?: string): void {
  try {
    const draft: SocialDraftHandoff = { texte: texte.slice(0, 5000), mediaUrl, source: 'studio', at: Date.now() };
    localStorage.setItem(SOCIAL_DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch { /* le stockage peut être indisponible : l'onglet s'ouvrira vide */ }
  window.location.assign('/app/business/connect?tab=social');
}
