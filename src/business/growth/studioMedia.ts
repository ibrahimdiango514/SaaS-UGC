/**
 * Récupération des médias des créations Studio terminées — logique pure.
 *
 * Partie lecture seule de l'exploitation Business Grow → Studio : ce module
 * n'appelle rien, ne débite rien et ne modifie rien. Il ne fait que lire les
 * demandes de contenu issues de Grow et en extrait les médias rattachés à une
 * tâche Studio terminée. Studio reste la source de vérité du média : les
 * URLs de consultation passent par le stockage signé (même chemin sécurisé
 * que Studio), jamais par un accès direct à sa clé Storage.
 */
import { normalizeUgcHandoffBrief } from '../../contracts/business-grow';
import type { StudioContentRequest } from '../../studio/runtime/contentRequests';

export type StudioMediaKind = 'video' | 'image' | 'audio' | 'file';

export interface StudioMediaItem {
  /** Identifiant de la demande de contenu source. */
  requestId: string;
  /** Date de création de la demande (ISO, telle que renvoyée par la base). */
  createdAt: string;
  /** Titre court honnête : produit du brief, puis résumé, puis « Création Studio ». */
  title: string;
  kind: StudioMediaKind;
  mime: string;
  /** Clé de stockage privée (Storage Studio). Jamais rendue telle quelle. */
  path: string;
  /** Statut de la tâche Studio liée ('succeeded', …). */
  linkedJobStatus: string | null;
  /** Note (optionnelle) portée par la demande. */
  note: string | null;
}

/** Média rattaché à une campagne : métadonnées lisibles, sans contenu média. */
export interface StudioMediaAttachment {
  source: 'studio';
  requestId: string;
  kind: StudioMediaKind;
  mime: string;
  label: string;
}

export function mediaKindOf(mime: string): StudioMediaKind {
  const value = typeof mime === 'string' ? mime.toLowerCase() : '';
  if (value.startsWith('video/')) return 'video';
  if (value.startsWith('image/')) return 'image';
  if (value.startsWith('audio/')) return 'audio';
  return 'file';
}

function outputPath(item: unknown): string | null {
  if (!item || typeof item !== 'object') return null;
  const path = (item as { path?: unknown }).path;
  if (typeof path !== 'string') return null;
  const clean = path.trim();
  return clean.length > 0 ? clean : null;
}

function outputMime(item: unknown): string {
  if (!item || typeof item !== 'object') return '';
  const mime = (item as { mime?: unknown }).mime;
  return typeof mime === 'string' ? mime.trim() : '';
}

function outputKind(item: unknown): string {
  if (!item || typeof item !== 'object') return '';
  const kind = (item as { kind?: unknown }).kind;
  return typeof kind === 'string' ? kind : '';
}

/**
 * Titre honnête d'une demande : produit du brief si le brief en porte un,
 * sinon résumé, sinon « Création Studio ». Aucun intitulé inventé.
 */
export function briefTitle(request: StudioContentRequest): string {
  const brief = normalizeUgcHandoffBrief(request.brief);
  if (brief) {
    const title = brief.product || brief.hook || brief.angle || brief.summary;
    const clean = typeof title === 'string' ? title.trim() : '';
    if (clean) return clean.slice(0, 120);
  }
  if (typeof request.brief?.summary === 'string' && request.brief.summary.trim()) {
    return request.brief.summary.trim().slice(0, 120);
  }
  return 'Création Studio';
}

/**
 * Extrait les médias des demandes terminées issues de Grow.
 *
 * Garde-fous : seules les demandes `source = 'business_grow'` et
 * `status = 'completed'` sont gardées ; seuls les sorties `kind = 'file'`
 * avec une clé de stockage saine sont conservées ; le texte (kind = 'text')
 * n'est pas un média et n'est pas inclus. Tri par date de création descendante.
 */
export function studioMediaFromRequests(requests: readonly StudioContentRequest[]): StudioMediaItem[] {
  const items: StudioMediaItem[] = [];
  for (const request of requests) {
    if (!request || request.source !== 'business_grow' || request.status !== 'completed') continue;
    const title = briefTitle(request);
    const outputs = Array.isArray(request.linked_outputs) ? request.linked_outputs : [];
    for (const output of outputs) {
      if (outputKind(output) !== 'file') continue;
      const path = outputPath(output);
      if (!path) continue;
      const mime = outputMime(output);
      items.push({
        requestId: request.id,
        createdAt: request.created_at,
        title,
        kind: mediaKindOf(mime),
        mime,
        path,
        linkedJobStatus: typeof request.linked_job_status === 'string' ? request.linked_job_status : null,
        note: typeof request.note === 'string' ? request.note : null,
      });
    }
  }
  return items.sort((a, b) => (Date.parse(b.createdAt) - Date.parse(a.createdAt)) || 0);
}

/**
 * Recommandation honnête pour créer une campagne autour d'un média :
 * nom, objectif et message sont dérivés du titre et du type de média, sans
 * promesse de résultat ni chiffre inventé.
 */
export function suggestedCampaignForMedia(item: StudioMediaItem): { name: string; objective: string; message: string } {
  const kindLabel: Record<StudioMediaKind, string> = {
    video: 'vidéo', image: 'image', audio: 'audio', file: 'média',
  };
  const kind = kindLabel[item.kind];
  const label = `« ${item.title} »`;
  return {
    name: `Création Studio : ${item.title}`.slice(0, 120),
    objective: `Annoncer notre création ${kind} ${label}`,
    message: `Bonjour {{contact}}, voici notre création ${kind} ${label}. ${item.note ? `${item.note} ` : ''}— {{entreprise}}`,
  };
}

/** Attachment réutilisable : jamais le média lui-même, seulement ses métadonnées. */
export function toStudioMediaAttachment(item: StudioMediaItem): StudioMediaAttachment {
  return {
    source: 'studio',
    requestId: item.requestId,
    kind: item.kind,
    mime: item.mime,
    label: item.title,
  };
}

/* -------------------------------------------------------------------------- */
/* Compatibilité média × canal                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Compatibilité média × canal, conservant ce que le workflow peut porter :
 * SMS n'accepte que du texte ; WhatsApp porte les médias classiques
 * (image, vidéo, audio) ; l'e-mail accepte toute pièce jointe. On ne suppose
 * pas : tout est tiré de la liste, jamais du type du média seul.
 */
export type StudioMediaChannel = 'whatsapp' | 'email' | 'sms';

export const CHANNEL_MEDIA_KINDS: Record<StudioMediaChannel, readonly StudioMediaKind[]> = {
  whatsapp: ['image', 'video', 'audio'],
  email: ['image', 'video', 'audio', 'file'],
  sms: [],
};

export function mediaKindCompatibleWithChannel(kind: StudioMediaKind, channel: StudioMediaChannel): boolean {
  return CHANNEL_MEDIA_KINDS[channel].includes(kind);
}

export function filterMediaByChannel<T extends { kind: StudioMediaKind }>(items: readonly T[], channel: StudioMediaChannel): T[] {
  return items.filter((item) => mediaKindCompatibleWithChannel(item.kind, channel));
}

/** Alias lisible pour les écrans : commente le canal qui interdit le média. */
export function channelMediaNote(channel: StudioMediaChannel): string {
  if (channel === 'sms') return 'SMS n’accepte que du texte : aucun média Studio peut être rattaché.';
  return 'Le média reste hébergé par Studio — il est référencé, jamais copié. L’attachement reste manuel dans l’outil d’envoi.';
}
