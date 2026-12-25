/**
 * Demandes de contenu sécurisées entre Business Grow et SORAHNEX Studio.
 *
 * Toutes les opérations passent par les RPC `studio_content_request_*`
 * (Security Definer, bornées au `auth.uid()` courant). Aucune génération,
 * aucun débit de crédit et aucune dépense fournisseur ne sont déclenchés ici.
 */
import { rpc } from '../../lib/api';
import {
  formatUgcPromptFromBrief,
  normalizeUgcHandoffBrief,
  type BusinessGrowUgcHandoffBrief,
} from '../../contracts/business-grow';

export type StudioContentRequestStatus = 'submitted' | 'accepted' | 'in_progress' | 'completed' | 'cancelled';
export type StudioContentRequestSource = 'business_grow' | 'studio';

export interface StudioContentRequest {
  id: string;
  user_id: string;
  workspace_id: string;
  source: StudioContentRequestSource;
  brief: Record<string, unknown>;
  status: StudioContentRequestStatus;
  linked_job_id: string | null;
  linked_file_ids: string[] | null;
  note: string | null;
  created_at: string;
  updated_at: string;
  linked_job_status?: string | null;
  linked_outputs?: unknown[];
}

export async function createStudioContentRequest(
  source: StudioContentRequestSource,
  brief: Record<string, unknown>,
): Promise<StudioContentRequest> {
  return rpc<StudioContentRequest>('studio_content_request_create', {
    p_source: source,
    p_brief: brief,
  });
}

export async function listStudioContentRequests(limit = 50): Promise<StudioContentRequest[]> {
  const result = await rpc<{ requests?: StudioContentRequest[] }>('studio_content_request_list', {
    p_limit: limit,
  });
  return Array.isArray(result?.requests) ? result.requests : [];
}

export async function updateStudioContentRequest(
  requestId: string,
  status: StudioContentRequestStatus,
  options: { jobId?: string | null; fileIds?: string[] | null; note?: string | null } = {},
): Promise<StudioContentRequest> {
  return rpc<StudioContentRequest>('studio_content_request_update', {
    p_request_id: requestId,
    p_status: status,
    p_job_id: options.jobId ?? null,
    p_file_ids: options.fileIds ?? null,
    p_note: options.note ?? null,
  });
}

export function normalizeContentRequestBrief(request: StudioContentRequest): BusinessGrowUgcHandoffBrief | null {
  return normalizeUgcHandoffBrief(request.brief);
}

export function promptForContentRequest(request: StudioContentRequest): string {
  const brief = normalizeContentRequestBrief(request);
  return brief ? formatUgcPromptFromBrief(brief) : '';
}

export function requestSummary(request: StudioContentRequest): string {
  const brief = normalizeContentRequestBrief(request);
  if (!brief) return typeof request.brief?.summary === 'string' ? request.brief.summary : '';
  return [brief.product, brief.hook, brief.angle, brief.summary]
    .filter((part): part is string => Boolean(part))
    .join(' · ')
    .slice(0, 180);
}
