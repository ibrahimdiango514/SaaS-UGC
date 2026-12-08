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
  type UniversalStudioJob, type UniversalStudioModel, type UniversalStudioPage,
  type UniversalStudioQuote, type UniversalQuotas,
} from '../../lib/api';

export type { UniversalStudioJob, UniversalStudioModel, UniversalStudioPage, UniversalStudioQuote, UniversalQuotas };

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
}

const TERMINAL = ['succeeded', 'failed', 'cancelled', 'canceled'];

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
 * Un modèle précis, résolu par son identifiant fournisseur (`provider_model_id`),
 * c'est-à-dire exactement l'identifiant que le catalogue du monteur affiche.
 */
export async function loadRuntimeModel(modelId: string): Promise<UniversalStudioModel | null> {
  const page = await loadRuntimeModels({ query: modelId });
  return page.items.find((item) => item.model_id === modelId) ?? null;
}

/** Devis réel : aucune génération, aucun débit. */
export function requestRuntimeQuote(
  modelId: string, params: Record<string, unknown>,
): Promise<UniversalStudioQuote> {
  return universalRuntime<UniversalStudioQuote>('quote', { model_id: modelId, params });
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
