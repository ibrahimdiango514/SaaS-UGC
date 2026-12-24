/**
 * Client du moteur unique SORAHNEX Studio (`studio-runtime`).
 *
 * Toutes les actions passent par `universalRuntime`, qui appelle l'Edge
 * Function `studio-runtime`. Le nom réseau est résolu par `edgeFunctionName`
 * (identité technique unique) : aucun nom de fonction n'est écrit ici.
 *
 * Aucune décision de droit n'est prise côté navigateur : `operational`,
 * `blockers`, `plan_allowed` et les crédits viennent du serveur.
 */
import {
  universalRuntime, uploadUniversalInput, signedStorageUrl,
  type UniversalCatalogQuoteItem, type UniversalStudioJob, type UniversalStudioModel, type UniversalStudioPage,
  type UniversalStudioPricing, type UniversalStudioQuote, type UniversalQuotas,
} from '../../lib/api';

export type {
  UniversalCatalogQuoteItem, UniversalStudioJob, UniversalStudioModel, UniversalStudioPage, UniversalStudioPricing,
  UniversalStudioQuote, UniversalQuotas,
};

/** Entrée de la bibliothèque média, telle que le serveur la renvoie. */
export interface RuntimeLibraryItem {
  id: string;
  original_name: string | null;
  display_name: string | null;
  mime_type: string;
  extension: string | null;
  size_bytes: number | null;
  kind: string;
  origin: 'upload' | 'generation' | 'extension' | 'thumbnail';
  job_id: string | null;
  parent_file_id: string | null;
  model_id: string | null;
  output_index: number | null;
  width: number | null;
  height: number | null;
  duration_s: number | null;
  created_at: string;
  extension_count?: number;
  storage_path: string;
  thumbnail_path?: string | null;
  url: string;
  thumbnail_url?: string | null;
}

/** Modèle dont la capacité de continuation est prouvée en base. */
export interface RuntimeExtensionModel {
  model_id: string;
  provider_model_id: string;
  display_name: string;
  category: string;
  extension_kind: 'continuation' | 'scene_supplementaire' | 'reprise_derniere_image';
  video_fields: string[];
  prompt_field: string | null;
  duration_field: string | null;
  request_field?: string | null;
  source_ready?: boolean;
  request_reason?: string | null;
  source_reason?: string | null;
  last_frame_fields: string[];
  credits: number | null;
  enabled: boolean;
  access_confirmed: boolean;
  min_extension_seconds?: number | null;
  max_extension_seconds?: number | null;
  source_max_bytes?: number | null;
  source_max_seconds?: number | null;
  source_mime_types?: string[] | null;
  schema?: unknown;
  observed_at: string;
}

export interface RuntimeExtensionQuote extends UniversalStudioQuote {
  extension: {
    source_file_id: string;
    extension_kind: string;
    extension_seconds: number | null;
    min_extension_seconds?: number;
    max_extension_seconds: number;
  };
}

export interface RuntimeJobState {
  job_id: string;
  status: string;
  credits: number;
  error_code: string | null;
}

export interface RuntimeOutput {
  kind: 'file' | 'text';
  path?: string;
  url?: string;
  mime?: string;
  text?: string;
  file_id?: string;
}

// `expired` est un état terminal produit par `studio_runtime_expire`
// (réservation libérée, tâche non rejouable) : sans lui, l’interface
// interrogeait indéfiniment une tâche terminée.
const TERMINAL = ['succeeded', 'failed', 'cancelled', 'canceled', 'expired'];

export function isTerminalRuntimeStatus(status: string): boolean {
  return TERMINAL.includes(status);
}

/** Une page de modèles opérables par le client connecté. */
export function loadRuntimeModels(input: {
  query?: string; category?: string; after?: string;
} = {}): Promise<UniversalStudioPage> {
  return universalRuntime<UniversalStudioPage>('models', {
    query: input.query ?? '',
    category: input.category ?? '',
    after: input.after ?? '',
  });
}

/**
 * Modèles publiés pour le sélecteur : uniquement ceux que le serveur déclare
 * opérationnels (accès, schéma, devis, validation technique, activation).
 * Aucun filtrage n'est décidé dans le navigateur.
 */
export async function listPublishedModels(): Promise<Array<{ model_id: string; category: string }>> {
  const data = await universalRuntime<{ models: Array<{ model_id: string; category: string }> }>('catalog_published');
  return data.models ?? [];
}

/**
 * Un modèle précis, résolu par son identifiant fournisseur (`provider_model_id`),
 * c'est-à-dire exactement l'identifiant que le catalogue du monteur affiche.
 */
export async function loadRuntimeModel(modelId: string): Promise<UniversalStudioModel | null> {
  const page = await loadRuntimeModels({ query: modelId });
  return page.items.find((item) => item.model_id === modelId) ?? null;
}

/** Devis réel : aucune génération, aucun débit. */
export function requestRuntimeQuote(
  modelId: string, params: Record<string, unknown>, refresh = false,
): Promise<UniversalStudioQuote> {
  return universalRuntime<UniversalStudioQuote>('quote', { model_id: modelId, params, refresh });
}

/**
 * Devis serveur pour plusieurs modèles (liste du sélecteur). Le backend
 * recalcule chaque coût fournisseur et refuse un modèle non opérationnel ou
 * sans prix fiable ; le frontend n'invente jamais de montant.
 */
export async function requestCatalogQuotes(
  items: Array<{ model_id: string; params: Record<string, unknown> }>,
): Promise<UniversalCatalogQuoteItem[]> {
  if (!items.length) return [];
  const data = await universalRuntime<{ quotes: UniversalCatalogQuoteItem[] }>('catalog_quotes', { items });
  return Array.isArray(data.quotes) ? data.quotes : [];
}

/** Réservation des crédits puis soumission fournisseur, une seule fois. */
export async function startRuntimeJob(quoteId: string, requestKey: string): Promise<RuntimeJobState> {
  const data = await universalRuntime<{ job_id: string; status: string }>('start', {
    quote_id: quoteId,
    request_key: requestKey,
  });
  return { job_id: data.job_id, status: data.status, credits: 0, error_code: null };
}

/** État d'une tâche ; réconcilie au passage un résultat déjà disponible. */
export function readRuntimeJob(jobId: string): Promise<RuntimeJobState> {
  return universalRuntime<RuntimeJobState>('status', { job_id: jobId });
}

/** Historique du compte (30 dernières tâches par défaut). */
export async function listRuntimeJobs(before?: string): Promise<UniversalStudioJob[]> {
  const data = await universalRuntime<{ jobs: UniversalStudioJob[] }>('history', before ? { before } : {});
  return data.jobs ?? [];
}

export function readRuntimeQuotas(): Promise<UniversalQuotas> {
  return universalRuntime<UniversalQuotas>('quotas');
}

// --- Bibliothèque média -----------------------------------------------------

/** Galerie paginée. `before` est le curseur renvoyé par l'appel précédent. */
export async function listRuntimeLibrary(input: {
  kind?: string; origin?: string; before?: string; limit?: number;
} = {}): Promise<{ items: RuntimeLibraryItem[]; next_cursor: string | null }> {
  return universalRuntime<{ items: RuntimeLibraryItem[]; next_cursor: string | null }>('library_list', {
    kind: input.kind ?? null,
    origin: input.origin ?? null,
    before: input.before ?? null,
    limit: input.limit ?? 30,
  });
}

export function deleteRuntimeLibrary(fileId: string): Promise<{ deleted: boolean; paths: string[] }> {
  return universalRuntime<{ deleted: boolean; paths: string[] }>('library_delete', { file_id: fileId });
}

/** Archive logiquement une source (ou un média) sans supprimer ses prolongements. */
export function archiveRuntimeLibrary(fileId: string): Promise<{
  archived: boolean; file_id: string; archived_at: string; extension_count: number;
}> {
  return universalRuntime('library_archive', { file_id: fileId });
}

/** Copie un média dans l'espace d'entrées privé et renvoie sa référence `storage://`. */
export function reuseRuntimeLibrary(fileId: string): Promise<{
  storage_ref: string; kind: string; mime_type: string; size_bytes: number | null;
}> {
  return universalRuntime('library_reuse', { file_id: fileId });
}

// --- Extension vidéo --------------------------------------------------------

export async function listRuntimeExtensionModels(sourceFileId?: string): Promise<RuntimeExtensionModel[]> {
  const data = await universalRuntime<{ models: RuntimeExtensionModel[] }>('extension_candidates', {
    ...(sourceFileId ? { source_file_id: sourceFileId } : {}),
  });
  return data.models ?? [];
}

/** Devis d'extension : la vidéo source, le modèle et la durée ajoutée font le prix. */
export function quoteRuntimeExtension(input: {
  sourceFileId: string; modelId: string; extensionSeconds: number | null;
  params?: Record<string, unknown>; refresh?: boolean;
}): Promise<RuntimeExtensionQuote> {
  return universalRuntime<RuntimeExtensionQuote>('extension_quote', {
    source_file_id: input.sourceFileId,
    model_id: input.modelId,
    extension_seconds: input.extensionSeconds,
    params: input.params ?? {},
    refresh: input.refresh === true,
  });
}

export async function startRuntimeExtension(input: {
  quoteId: string; requestKey: string; sourceFileId: string; extensionSeconds: number | null;
}): Promise<RuntimeJobState> {
  const data = await universalRuntime<{ job_id: string; status: string }>('extension_start', {
    quote_id: input.quoteId,
    request_key: input.requestKey,
    source_file_id: input.sourceFileId,
    extension_seconds: input.extensionSeconds,
  });
  return { job_id: data.job_id, status: data.status, credits: 0, error_code: null };
}

/** Référence privée d'une entrée média : `storage://<workspace>/studio-inputs/…`. */
export function uploadRuntimeInput(workspaceId: string, file: File): Promise<string> {
  return uploadUniversalInput(workspaceId, file);
}

/**
 * URL signée d'un résultat. Le chemin renvoyé par l'historique appartient au
 * client (vérifié en base) ; le Storage refuse toute autre clé.
 */
export function runtimeOutputUrl(path: string): Promise<string> {
  return signedStorageUrl(path, 7200);
}

/** Clé d'idempotence : un UUID neuf par opération, jamais réutilisé. */
export function newRuntimeRequestKey(): string {
  const cryptoApi = globalThis as unknown as { crypto?: { randomUUID?: () => string } };
  const id = cryptoApi.crypto?.randomUUID?.();
  if (!id) throw new Error('Générateur d’identifiant indisponible.');
  return id;
}

export function runtimeOutputsOf(job: UniversalStudioJob | undefined): RuntimeOutput[] {
  if (!job || !Array.isArray(job.outputs)) return [];
  return job.outputs.filter((output): output is RuntimeOutput =>
    Boolean(output) && (output.kind === 'file' || output.kind === 'text'));
}
