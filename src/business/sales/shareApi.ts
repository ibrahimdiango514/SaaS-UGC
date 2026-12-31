/**
 * Partage sécurisé de documents commerciaux (devis/factures).
 *
 * Le partage « sécurisé » repose sur la migration
 * `20261229090000_business_grow_document_shares.sql` (table + RPC dans le
 * schéma `saas_business`) : le jeton est généré et haché côté serveur, la page
 * publique ne reçoit que l'instantané du document, et chaque consultation est
 * enregistrée par le serveur — le statut « consulté » est alors réel.
 *
 * Tant que la migration n'est pas appliquée (autorisation explicite requise),
 * ces fonctions retournent `null` et l'interface bascule explicitement sur
 * l'ancien lien fragment (stateless) en le disant : aucun statut « consulté »
 * n'est jamais fabriqué à partir d'un lien fragment.
 */
import { rpc } from '../../lib/api';
import type { DocumentPartageable } from './document';

export interface PartageCree {
  shareId: string;
  token: string;
}

export interface StatistiquesPartage {
  id: string;
  documentKind: 'devis' | 'facture' | 'commande';
  documentId: string;
  documentNumber: string;
  vues: number;
  premierApercuLe: string;
  dernierApercuLe: string;
  reponse: 'accepte' | 'refuse' | '';
  reponduLe: string;
  creeLe: string;
}

export interface OuverturePartage {
  snapshot: DocumentPartageable;
  reponse: 'accepte' | 'refuse' | '';
  vueEnregistree: boolean;
}

function erreurAbsente(cause: unknown): boolean {
  const message = cause instanceof Error ? cause.message : String(cause ?? '');
  return /does not exist|PGRST202|42883|42P01/i.test(message);
}

/** Lien public d'un partage sécurisé (jeton dans le fragment, jamais journalisé). */
export function lienPartageSecurise(token: string, base = ''): string {
  const racine = base || (typeof window !== 'undefined' ? window.location.origin : '');
  return `${racine}/partage/document#s=${encodeURIComponent(token)}`;
}

/** Extrait un jeton de partage sécurisé du fragment (`#s=…`), `null` sinon. */
export function jetonDepuisFragment(fragment: string): string | null {
  const brut = (fragment ?? '').trim().replace(/^#/, '');
  if (!brut.startsWith('s=')) return null;
  const token = decodeURIComponent(brut.slice(2)).trim();
  return /^[A-Za-z0-9_-]{16,200}$/.test(token) ? token : null;
}

/**
 * Crée un partage sécurisé. Retourne `null` seulement si la migration n'est
 * pas encore appliquée ; toute autre erreur est propagée à l'appelant.
 */
export async function creerPartageSecurise(args: {
  workspaceId: string;
  documentKind: 'devis' | 'facture' | 'commande';
  documentId: string;
  documentNumber: string;
  snapshot: DocumentPartageable;
  expireJours?: number | null;
}): Promise<PartageCree | null> {
  try {
    const resultat = await rpc<{ share_id?: string; id?: string; token?: string }>('bg_document_share_create', {
      p_workspace_id: args.workspaceId,
      p_kind: args.documentKind,
      p_document_ref: args.documentId,
      p_document_number: args.documentNumber,
      p_snapshot: args.snapshot,
      p_expires_days: args.expireJours ?? null,
    });
    if (!resultat?.token) return null;
    return { shareId: String(resultat.share_id ?? resultat.id ?? ''), token: String(resultat.token) };
  } catch (cause) {
    if (erreurAbsente(cause)) return null;
    throw cause;
  }
}

/** Statistiques réelles des partages du workspace. `null` si migration absente. */
export async function listerPartagesSecurises(workspaceId: string): Promise<StatistiquesPartage[] | null> {
  try {
    const lignes = await rpc<Array<Record<string, unknown>> | { shares?: Array<Record<string, unknown>> }>(
      'bg_document_share_list', { p_workspace_id: workspaceId },
    );
    const brutes = Array.isArray(lignes) ? lignes : (lignes?.shares ?? []);
    return brutes.map((l) => ({
      id: String(l.id ?? ''),
      documentKind: (['devis', 'facture', 'commande'].includes(String(l.kind)) ? String(l.kind) : 'facture') as StatistiquesPartage['documentKind'],
      documentId: String(l.document_ref ?? l.documentId ?? ''),
      documentNumber: String(l.document_number ?? l.documentNumber ?? ''),
      vues: typeof l.views === 'number' ? l.views : (typeof l.vues === 'number' ? l.vues : 0),
      premierApercuLe: String(l.first_viewed_at ?? l.premierApercuLe ?? ''),
      dernierApercuLe: String(l.last_viewed_at ?? l.dernierApercuLe ?? ''),
      reponse: (['accepte', 'refuse'].includes(String(l.response ?? l.reponse)) ? String(l.response ?? l.reponse) : '') as StatistiquesPartage['reponse'],
      reponduLe: String(l.responded_at ?? l.reponduLe ?? ''),
      creeLe: String(l.created_at ?? l.creeLe ?? ''),
    }));
  } catch (cause) {
    if (erreurAbsente(cause)) return null;
    throw cause;
  }
}

/**
 * Page publique : ouvre le partage par jeton et enregistre la consultation
 * côté serveur. Retourne `null` si le jeton est inconnu/expiré ou si la
 * migration n'est pas appliquée.
 */
export async function ouvrirPartagePublic(token: string): Promise<OuverturePartage | null> {
  try {
    const resultat = await rpc<{ snapshot?: DocumentPartageable; response?: string; reponse?: string }>(
      'bg_document_share_open', { p_token: token },
    );
    if (!resultat?.snapshot) return null;
    const rep = String(resultat.response ?? resultat.reponse ?? '');
    return {
      snapshot: resultat.snapshot,
      reponse: (rep === 'accepte' || rep === 'refuse') ? rep : '',
      vueEnregistree: true,
    };
  } catch (cause) {
    if (erreurAbsente(cause) || /share_not_found|share_expired/.test(cause instanceof Error ? cause.message : '')) return null;
    throw cause;
  }
}

/**
 * Révoque un partage sécurisé : le lien cesse immédiatement de fonctionner.
 * Retourne `null` si la migration n'est pas appliquée, `false` si le partage
 * est introuvable dans ce workspace, `true` si révoqué.
 */
export async function revoquerPartageSecurise(workspaceId: string, shareId: string): Promise<boolean | null> {
  try {
    const resultat = await rpc<{ revoked?: boolean }>('bg_document_share_revoke', {
      p_workspace_id: workspaceId,
      p_share_id: shareId,
    });
    return Boolean(resultat?.revoked);
  } catch (cause) {
    if (erreurAbsente(cause)) return null;
    if (/share_not_found/.test(cause instanceof Error ? cause.message : '')) return false;
    throw cause;
  }
}

/** Page publique : le client accepte ou refuse un devis partagé. */
export async function repondrePartagePublic(token: string, reponse: 'accepte' | 'refuse'): Promise<boolean> {
  try {
    const resultat = await rpc<{ ok?: boolean; response?: string; reponse?: string }>(
      'bg_document_share_respond', { p_token: token, p_response: reponse },
    );
    return Boolean(resultat?.ok) || String(resultat?.response ?? resultat?.reponse ?? '') === reponse;
  } catch (cause) {
    if (erreurAbsente(cause)) return false;
    throw cause;
  }
}
