/**
 * SORAHNEX Connect — modèle de données côté interface.
 *
 * Phase 0 : l'état des connexions (métadonnées **non sensibles** uniquement)
 * est persisté dans les catégories `bg2_connect_*` de `module_records`, via le
 * même chemin prouvé que les 18 fonctions (Edge `business-grow`, RPC scopés,
 * isolation par workspace). **Aucun secret** ne transite par ces catégories :
 * les clés et jetons sont destinés au coffre serveur (Vault, migration
 * préparée mais non appliquée) et lus uniquement par la fonction Edge
 * `sorahnex-connect`.
 */

export const CONNECT_CATEGORIES = {
  connections: 'bg2_connect_connections',
  runs: 'bg2_connect_runs',
} as const;

/**
 * Miroir local des publications sociales (écrit par l'Edge `sorahnex-connect`
 * via `bg_create_scoped_module_record`, `dedupe_key = 'zernio:<postId>'`).
 * Business Grow peut ainsi retrouver publications et résultats pour le
 * pilotage sans dépendre du service de publication à chaque lecture.
 */
export const SOCIAL_CATEGORIES = {
  posts: 'bg2_social_posts',
} as const;

/**
 * Neutralise le nom du fournisseur technique des réseaux sociaux dans tout
 * texte destiné à l’interface (ancien libellé persisté, erreur ou message
 * renvoyé par un service). Le fournisseur reste un détail d’infrastructure :
 * l’utilisateur ne voit que « réseaux sociaux » ou le réseau concerné.
 */
export function texteClientSansNomFournisseur(valeur: unknown): string {
  if (typeof valeur !== 'string') return '';
  return valeur
    .replace(/\(\s*Zernio\s*\)/gi, '')
    .replace(/\bAPI\s+Zernio\b/gi, 'service des réseaux sociaux')
    .replace(/profil\s+Zernio/gi, 'espace réseaux sociaux')
    .replace(/chez\s+Zernio/gi, 'dans les réseaux sociaux')
    .replace(/par\s+Zernio/gi, 'par le service des réseaux sociaux')
    .replace(/^\s*Zernio\b/gim, 'Les réseaux sociaux')
    .replace(/\bZernio\b/gi, 'les réseaux sociaux')
    .replace(/\s+/g, ' ')
    .trim();
}

export type ConnectorConnectionStatus = 'connected' | 'test_ok' | 'error' | 'disconnected' | 'configured';

export const CONNECTION_STATUS_LIBELLES: Record<ConnectorConnectionStatus, string> = {
  connected: 'Connectée',
  test_ok: 'Testée',
  // Configuration enregistrée localement mais service non actif (ex. webhook
  // sortant config_only) : jamais « Connectée » tant que rien n'est établi.
  configured: 'Configurée',
  error: 'En erreur',
  disconnected: 'Déconnectée',
};

export interface ConnectorConnectionData {
  provider: string;
  /** Libellé choisi par l'entreprise (ex. nom de la boutique). */
  label: string;
  status: ConnectorConnectionStatus;
  /** Identité renvoyée par le fournisseur (ex. username du bot, nom de boutique). */
  externalLabel?: string;
  lastSyncAt?: string;
  lastError?: string;
  /** Métadonnées non sensibles (pays Jumia, événements webhook…). */
  metadata?: Record<string, string>;
  createdAt: string;
}

export interface ConnectorConnection {
  id: string;
  data: ConnectorConnectionData;
}

export type ConnectRunAction = 'test' | 'connect' | 'disconnect' | 'sync' | 'config';

export interface ConnectRunData {
  provider: string;
  connectionLabel: string;
  action: ConnectRunAction;
  ok: boolean;
  detail: string;
  at: string;
}

export interface ConnectRun {
  id: string;
  data: ConnectRunData;
}

function str(v: unknown, max = 300): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

function statutValide(v: unknown): ConnectorConnectionStatus {
  return v === 'connected' || v === 'error' || v === 'disconnected' || v === 'configured' ? v : 'test_ok';
}

export function connectionFromRecord(data: Record<string, unknown>): ConnectorConnectionData {
  const metaRaw = (data.metadata ?? {}) as Record<string, unknown>;
  const metadata: Record<string, string> = {};
  for (const [k, v] of Object.entries(metaRaw)) {
    if (typeof v === 'string') metadata[k] = v.slice(0, 200);
  }
  return {
    provider: str(data.provider, 40),
    label: str(data.label, 120),
    status: statutValide(data.status),
    externalLabel: str(data.externalLabel, 200) || undefined,
    lastSyncAt: str(data.lastSyncAt, 40) || undefined,
    lastError: str(data.lastError, 300) || undefined,
    metadata: Object.keys(metadata).length ? metadata : undefined,
    createdAt: str(data.createdAt, 40),
  };
}

export function connectionToData(c: Omit<ConnectorConnectionData, 'createdAt'>, createdAt: string): Record<string, unknown> {
  return {
    provider: c.provider,
    label: c.label,
    status: c.status,
    externalLabel: c.externalLabel ?? '',
    lastSyncAt: c.lastSyncAt ?? '',
    lastError: c.lastError ?? '',
    metadata: c.metadata ?? {},
    createdAt,
  };
}

export function runFromRecord(data: Record<string, unknown>): ConnectRunData {
  const actions: ConnectRunAction[] = ['test', 'connect', 'disconnect', 'sync', 'config'];
  const action = str(data.action, 20) as ConnectRunAction;
  return {
    provider: str(data.provider, 40),
    connectionLabel: str(data.connectionLabel, 120),
    action: actions.includes(action) ? action : 'connect',
    ok: data.ok === true,
    detail: str(data.detail, 300),
    at: str(data.at, 40),
  };
}

export function runToData(r: ConnectRunData): Record<string, unknown> {
  return { provider: r.provider, connectionLabel: r.connectionLabel, action: r.action, ok: r.ok, detail: r.detail, at: r.at };
}

/** Nom lisible d'une action de journalisation. */
export const RUN_ACTION_LIBELLES: Record<ConnectRunAction, string> = {
  test: 'Test de connexion',
  connect: 'Connexion',
  disconnect: 'Déconnexion',
  sync: 'Synchronisation',
  config: 'Configuration',
};
