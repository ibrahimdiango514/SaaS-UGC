import {invalidateCatalog} from '../hooks/useCatalogRevision';
import { supabase, STORAGE_BUCKET, SITE_URL } from './supabase';
import { AppError, humanizeError } from './errors';
import { edgeFunctionName } from './platform-identity';
import type {
  AdminCreditHistory, AdminCreditMovement, AdminMetrics, AdminOverview, AdminProviderBalance, AdminProviderSpendSummary, AdminUser, AdminVideoCatalogResponse, AiCoreAdminSettings, AiCoreCallEntry, AiCoreRegistrySnapshot, AiScene, AiScriptResult, AppNotification, Avatar, Brand,
  GeneratedAsset, GenerationJob, GenerationPreset, Json, LedgerEntry, MuApiModel, Plan, Product,
  Profile, Project, PromptTemplate, QuotaStatus, RechargeOrder, Scene, Script,
  ServiceCatalogItem, Subscription, VideoActionResult, VideoCatalogResponse, VideoCostEstimate,
  Workspace, WorkspaceMember, MuApiParamDef, ProviderQuote, ReeloraModelStatus,
} from './types';
import { normalizeVariants, type ProductVariant } from '../business/importer/variants-model';
import { parseBrandIdentity, type BrandIdentity } from './brand';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyResult = { data: any; error: any };

async function unwrap<T>(promise: PromiseLike<AnyResult>): Promise<T> {
  const { data, error } = await promise;
  if (error) throw new AppError(humanizeError(error.message), error.code ?? 'DB_ERROR');
  return data as T;
}

function requireInserted<T>(rows: T[], entity: string): T {
  const row = rows[0];
  if (!row) throw new AppError(`Supabase n’a pas confirmé la création de ${entity}.`, 'PERSISTENCE_ERROR');
  return row;
}

function requireId(value: unknown, entity: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new AppError(`Supabase n’a pas retourné l’identifiant du ${entity}.`, 'PERSISTENCE_ERROR');
  }
  return value;
}

export async function rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return unwrap<T>((supabase.rpc as any)(name, args));
}

export async function invokeEdge<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    let payload: { error?: { code?: string; message?: string } } | null = null;
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const context = (error as any).context as Response | undefined;
      if (context?.json) payload = await context.json();
    } catch { /* response was not JSON */ }
    throw new AppError(
      payload?.error?.message || humanizeError(error.message),
      payload?.error?.code || 'EDGE_ERROR',
    );
  }
  return data as T;
}

export interface UniversalCatalogSyncResult {
  scope: 'public'; fetched: number; pages: number;
  result: { total: number; added: number; changed: number; missing: number; sync_id: string };
}
export interface UniversalCatalogDetailResult {
  attempted: number; ok: number; http_error: number; invalid: number; network_error: number; persist_error: number;
}
export interface UniversalCatalogSummary {
  models: number; details_ok: number; detail_errors: number; enabled: number;
  last_sync: string | null; categories: Record<string, number>;
}
export interface UniversalAdminModel {
  provider_model_id: string; provider_key: string; display_name: string; category: string;
  public_catalog_present: boolean; account_access: string; integration_status: string;
  studio_enabled: boolean; adapter_key: string | null; detail_status: string | null; detail_http_status: number | null;
  /** Prix catalogue lu chez le fournisseur (null = prix non publié, jamais estimé). */
  cost_usd?: number | string | null; cost_currency?: string | null; price_read_at?: string | null;
  dynamic_pricing?: boolean | null; coming_soon?: boolean | null; last_seen_at?: string | null;
  /** Motifs serveur d'indisponibilité (codes), affichés avec ce qu'il faut faire. */
  blockers?: string[] | null; integration_detail_status?: string | null;
  /** Devis vérifié (journal des estimate-cost) et test réel. */
  quoted_amount_usd?: number | string | null; quoted_at?: string | null; tested?: boolean | null;
  credits?: number | null; max_cost_usd?: number | string | null; verified_at?: string | null;
  /** Action attendue par ligne, décidée côté serveur. */
  action_key?: string | null; action_label?: string | null;
}
export interface UniversalAdminModelDetail extends UniversalAdminModel {
  description: string | null; input_fields: string[]; required_fields: string[];
  endpoint_evidence?: unknown;
  input_schema: unknown; output_schema: unknown; metadata: Record<string, unknown>;
  provider_enabled: boolean | null; coming_soon: boolean | null; detail_checked_at: string | null;
  recent_changes: { id: number; change_type: string; created_at: string }[];
}
export interface UniversalAdminPage { total: number; items: UniversalAdminModel[]; next_cursor: string | null }

const nonnegativeInteger = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;

export async function getUniversalAdminModels(filters: { query: string; category: string; status: string; after: string }): Promise<UniversalAdminPage> {
  const data = await rpc<UniversalAdminPage>('studio_catalog_admin_models', { p_query: filters.query, p_category: filters.category, p_status: filters.status, p_after: filters.after, p_limit: 50 });
  if (!data || !nonnegativeInteger(data.total) || !Array.isArray(data.items) ||
      !(data.next_cursor === null || typeof data.next_cursor === 'string') || data.items.some(m => !m || typeof m.provider_model_id !== 'string')) {
    throw new AppError('Réponse catalogue administrateur invalide.', 'CATALOG_INVALID_RESPONSE');
  }
  return data;
}
export async function getUniversalAdminModelDetail(modelId: string): Promise<UniversalAdminModelDetail> {
  const data = await rpc<UniversalAdminModelDetail | null>('studio_catalog_admin_model_detail', { p_model_id: modelId });
  if (!data || data.provider_model_id !== modelId || !Array.isArray(data.input_fields) || !Array.isArray(data.required_fields) || !Array.isArray(data.recent_changes)) {
    throw new AppError('Fiche administrateur introuvable ou invalide.', 'CATALOG_INVALID_RESPONSE');
  }
  return data;
}

export interface UniversalInputValidation {
  validation: { ok: true; fields: string[] } | { ok: false; code: string; field: string | null };
  endpoint: { status: string; path: string | null; url: string | null; differs: boolean };
  executable: false; mode: 'validation_only';
}
export async function validateUniversalModelInput(modelId: string, params: Record<string, unknown>): Promise<UniversalInputValidation> {
  const data = await invokeEdge<UniversalInputValidation>('universal-catalog', { action: 'validate_muapi_input', model_id: modelId, params });
  if (!data || data.mode !== 'validation_only' || data.executable !== false || typeof data.validation?.ok !== 'boolean' || !data.endpoint) {
    throw new AppError('Réponse de validation invalide.', 'CATALOG_INVALID_RESPONSE');
  }
  return data;
}

export async function getUniversalCatalogSummary(): Promise<UniversalCatalogSummary> {
  const data = await rpc<UniversalCatalogSummary>('studio_catalog_admin_summary');
  if (!data || ![data.models, data.details_ok, data.detail_errors, data.enabled].every(nonnegativeInteger) ||
      !(data.last_sync === null || typeof data.last_sync === 'string') || !data.categories ||
      typeof data.categories !== 'object' || Array.isArray(data.categories) || !Object.values(data.categories).every(nonnegativeInteger)) {
    throw new AppError('Le serveur n’a pas confirmé l’état du catalogue.', 'CATALOG_INVALID_RESPONSE');
  }
  return data;
}

/** Les deux actions sont autorisées par la fonction serveur, pas par l'interface. */
export async function syncUniversalCatalog(): Promise<UniversalCatalogSyncResult> {
  const data = await invokeEdge<UniversalCatalogSyncResult>('universal-catalog', { action: 'sync_muapi', scope: 'public' });
  if (!data || data.scope !== 'public' || !nonnegativeInteger(data.fetched) || !nonnegativeInteger(data.pages) ||
      !data.result || !nonnegativeInteger(data.result.total) || !nonnegativeInteger(data.result.added) ||
      !nonnegativeInteger(data.result.changed) || !nonnegativeInteger(data.result.missing) || typeof data.result.sync_id !== 'string') {
    throw new AppError('Le serveur n’a pas confirmé la synchronisation.', 'CATALOG_INVALID_RESPONSE');
  }
  return data;
}
export async function syncUniversalCatalogDetails(): Promise<UniversalCatalogDetailResult> {
  const data = await invokeEdge<UniversalCatalogDetailResult>('universal-catalog', { action: 'sync_muapi_details', limit: 10 });
  if (!data || ![data.attempted, data.ok, data.http_error, data.invalid, data.network_error, data.persist_error].every(nonnegativeInteger)) {
    throw new AppError('Le serveur n’a pas confirmé la synchronisation des fiches.', 'CATALOG_INVALID_RESPONSE');
  }
  return data;
}

/* -------------------------------------------------------------------------- */
/* Authentication & bootstrap                                                 */
/* -------------------------------------------------------------------------- */

export async function bootstrap(): Promise<{
  user_id: string; workspace_id: string | null; plan: string | null; credits: number; is_admin: boolean;
}> {
  return rpc('reelora_bootstrap');
}

export interface OwnerBootstrapStatus {
  available: boolean;
  configured: boolean;
  initialized: boolean;
}

export async function getOwnerBootstrapStatus(): Promise<OwnerBootstrapStatus> {
  const { data, error } = await supabase.functions.invoke<OwnerBootstrapStatus>('reelora-owner-bootstrap', {
    method: 'GET',
  });
  if (error) throw new AppError(humanizeError(error.message), 'OWNER_BOOTSTRAP_STATUS_ERROR');
  if (!data || typeof data.available !== 'boolean' || typeof data.configured !== 'boolean' || typeof data.initialized !== 'boolean') {
    throw new AppError('Le serveur a retourné un état de bootstrap invalide.', 'OWNER_BOOTSTRAP_STATUS_INVALID');
  }
  return data;
}

export async function claimFirstOwnerAdmin(): Promise<void> {
  const { data, error } = await supabase.functions.invoke<{ user_id: string }>('reelora-owner-bootstrap', {
    method: 'POST',
  });
  if (error) {
    let payload: { error?: { code?: string; message?: string } } | null = null;
    try {
      const context = (error as { context?: Response }).context;
      if (context?.json) payload = await context.json();
    } catch { /* response was not JSON */ }
    throw new AppError(payload?.error?.message || humanizeError(error.message), payload?.error?.code || 'OWNER_BOOTSTRAP_ERROR');
  }
  if (!data || typeof data.user_id !== 'string' || !data.user_id) {
    throw new AppError('Le serveur n’a pas confirmé le rôle administrateur.', 'OWNER_BOOTSTRAP_INVALID');
  }
}

export async function getQuota(): Promise<QuotaStatus> {
  return rpc('reelora_quota_status');
}

export async function getProfile(userId: string): Promise<Profile | null> {
  return unwrap<Profile | null>(
    supabase.from('ugc_profiles').select('*').eq('user_id', userId).maybeSingle() as unknown as PromiseLike<AnyResult>,
  );
}

export async function updateProfile(userId: string, patch: Partial<Pick<Profile, 'display_name' | 'country_code' | 'preferred_language'>>) {
  const updated = await unwrap<{ user_id: string } | null>(
    supabase.from('ugc_profiles').update(patch).eq('user_id', userId).select('user_id').maybeSingle() as unknown as PromiseLike<AnyResult>,
  );
  if (!updated) throw new AppError('Profil introuvable ou inaccessible.', 'NOT_FOUND');
}

export async function getWorkspaces(): Promise<Workspace[]> {
  return unwrap<Workspace[]>(supabase.from('ugc_workspaces').select('*').order('created_at') as unknown as PromiseLike<AnyResult>);
}

export async function updateWorkspace(id: string, patch: Partial<Pick<Workspace, 'name' | 'default_language' | 'country_code'>>) {
  const updated = await unwrap<{ id: string } | null>(
    supabase.from('ugc_workspaces').update(patch).eq('id', id).select('id').maybeSingle() as unknown as PromiseLike<AnyResult>,
  );
  if (!updated) throw new AppError('Espace de travail introuvable ou inaccessible.', 'NOT_FOUND');
}

export async function getMembers(workspaceId: string): Promise<WorkspaceMember[]> {
  return unwrap<WorkspaceMember[]>(
    supabase.from('ugc_workspace_members').select('*').eq('workspace_id', workspaceId).order('created_at') as unknown as PromiseLike<AnyResult>,
  );
}

export async function signUp(email: string, password: string, fullName: string) {
  const { data, error } = await supabase.auth.signUp({
    email, password,
    options: { data: { full_name: fullName, app_scope: 'vyora' }, emailRedirectTo: `${SITE_URL}/auth/callback` },
  });
  if (error) throw new AppError(humanizeError(error.message), 'SIGNUP_ERROR');
  return data;
}

export async function signIn(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new AppError(humanizeError(error.message), 'SIGNIN_ERROR');
  return data;
}

export async function signOut() {
  const { error } = await supabase.auth.signOut();
  if (error) throw new AppError(humanizeError(error.message), 'SIGNOUT_ERROR');
}

export async function sendPasswordReset(email: string) {
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${SITE_URL}/auth/callback?next=/app/parametres` });
  if (error) throw new AppError(humanizeError(error.message), 'RESET_ERROR');
}

export async function updatePassword(password: string) {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw new AppError(humanizeError(error.message), 'PASSWORD_ERROR');
}

export async function updateEmail(email: string) {
  const { error } = await supabase.auth.updateUser({ email });
  if (error) throw new AppError(humanizeError(error.message), 'EMAIL_ERROR');
}

/* -------------------------------------------------------------------------- */
/* Projects, scripts, scenes, brands, products                                 */
/* -------------------------------------------------------------------------- */

export interface ProjectFilters { status?: string; search?: string }

export async function listProjects(filters: ProjectFilters = {}, limit = 200, offset = 0): Promise<Project[]> {
  const pageSize = Math.max(1, Math.floor(limit));
  const start = Math.max(0, Math.floor(offset));
  let q = supabase.from('ugc_video_projects').select('*').order('updated_at', { ascending: false });
  if (filters.status && filters.status !== 'all') q = q.eq('status', filters.status);
  if (filters.search) q = q.ilike('title', `%${filters.search}%`);
  q = q.range(start, start + pageSize - 1);
  return unwrap<Project[]>(q as unknown as PromiseLike<AnyResult>);
}

export async function createProject(input: {
  title: string; brief?: string; platform?: string; language?: string; aspect_ratio?: string;
  campaign_objective?: string; target_audience?: string; target_market?: string; settings?: Json;
}): Promise<string> {
  const id = await rpc<unknown>('reelora_create_project', {
    p_title: input.title,
    p_brief: input.brief || null,
    p_platform: input.platform || 'TikTok',
    p_language: input.language || 'fr',
    p_aspect_ratio: input.aspect_ratio || '9:16',
    p_campaign_objective: input.campaign_objective || null,
    p_target_audience: input.target_audience || null,
    p_target_market: input.target_market || null,
    p_settings: input.settings || {},
  });
  return requireId(id, 'projet');
}

export async function getProject(id: string): Promise<Project | null> {
  return unwrap<Project | null>(
    supabase.from('ugc_video_projects').select('*').eq('id', id).maybeSingle() as unknown as PromiseLike<AnyResult>,
  );
}

export async function updateProject(id: string, patch: Partial<Project>) {
  const updated = await unwrap<{ id: string } | null>(
    supabase.from('ugc_video_projects').update(patch).eq('id', id).select('id').maybeSingle() as unknown as PromiseLike<AnyResult>,
  );
  if (!updated) throw new AppError('Projet introuvable ou inaccessible.', 'NOT_FOUND');
}

export async function deleteProject(id: string) {
  const deleted = await unwrap<{ id: string } | null>(
    supabase.from('ugc_video_projects').delete().eq('id', id).select('id').maybeSingle() as unknown as PromiseLike<AnyResult>,
  );
  if (!deleted) throw new AppError('Projet introuvable ou inaccessible.', 'NOT_FOUND');
}

export async function listScripts(projectId?: string, limit = 200, offset = 0): Promise<Script[]> {
  const pageSize = Math.max(1, Math.floor(limit));
  const start = Math.max(0, Math.floor(offset));
  let q = supabase.from('ugc_project_scripts').select('*').order('created_at', { ascending: false });
  if (projectId) q = q.eq('project_id', projectId);
  q = q.range(start, start + pageSize - 1);
  return unwrap<Script[]>(q as unknown as PromiseLike<AnyResult>);
}

export async function saveScript(input: {
  project_id: string; script_text: string; hook?: string; call_to_action?: string;
  marketing_angle?: string; language?: string; claims_to_avoid?: string[];
}): Promise<string> {
  const id = await rpc<unknown>('reelora_save_script', {
    p_project_id: input.project_id,
    p_script_text: input.script_text,
    p_hook: input.hook || '',
    p_call_to_action: input.call_to_action || '',
    p_marketing_angle: input.marketing_angle || null,
    p_language: input.language || 'fr',
    p_claims_to_avoid: input.claims_to_avoid || [],
  });
  return requireId(id, 'script');
}

export async function updateScript(id: string, patch: Partial<Script>) {
  const updated = await unwrap<{ id: string } | null>(
    supabase.from('ugc_project_scripts').update(patch).eq('id', id).select('id').maybeSingle() as unknown as PromiseLike<AnyResult>,
  );
  if (!updated) throw new AppError('Script introuvable ou inaccessible.', 'NOT_FOUND');
}

export async function deleteScript(id: string) {
  const deleted = await unwrap<{ id: string } | null>(
    supabase.from('ugc_project_scripts').delete().eq('id', id).select('id').maybeSingle() as unknown as PromiseLike<AnyResult>,
  );
  if (!deleted) throw new AppError('Script introuvable ou inaccessible.', 'NOT_FOUND');
}

export async function listScenes(projectId?: string): Promise<Scene[]> {
  let q = supabase.from('ugc_project_scenes').select('*').order('scene_order').limit(200);
  if (projectId) q = q.eq('project_id', projectId);
  return unwrap<Scene[]>(q as unknown as PromiseLike<AnyResult>);
}

export async function saveScenes(projectId: string, scenes: AiScene[], scriptId: string | null = null): Promise<number> {
  return rpc<number>('reelora_save_scenes', { p_project_id: projectId, p_script_id: scriptId, p_scenes: scenes });
}

export async function listBrands(workspaceId: string): Promise<Brand[]> {
  return unwrap<Brand[]>(
    supabase.from('ugc_brands').select('*').eq('workspace_id', workspaceId).order('name') as unknown as PromiseLike<AnyResult>,
  );
}

export async function createBrand(input: Partial<Brand> & { workspace_id: string; name: string }): Promise<Brand> {
  const data = await unwrap<Brand[]>(
    supabase.from('ugc_brands').insert(input).select() as unknown as PromiseLike<AnyResult>,
  );
  return requireInserted(data, 'la marque');
}

export async function updateBrand(
  id: string,
  patch: Partial<Pick<Brand, 'name' | 'website_url' | 'industry' | 'description' | 'brand_colors' | 'voice_guidelines'>>,
): Promise<void> {
  const updated = await unwrap<{ id: string } | null>(
    supabase.from('ugc_brands').update(patch).eq('id', id).select('id').maybeSingle() as unknown as PromiseLike<AnyResult>,
  );
  if (!updated) throw new AppError('Marque introuvable ou inaccessible.', 'NOT_FOUND');
}

export async function deleteBrand(id: string) {
  const deleted = await unwrap<{ id: string } | null>(
    supabase.from('ugc_brands').delete().eq('id', id).select('id').maybeSingle() as unknown as PromiseLike<AnyResult>,
  );
  if (!deleted) throw new AppError('Marque introuvable ou inaccessible.', 'NOT_FOUND');
}

export async function listProducts(workspaceId: string): Promise<Product[]> {
  return unwrap<Product[]>(
    supabase.from('ugc_products').select('*').eq('workspace_id', workspaceId).order('name') as unknown as PromiseLike<AnyResult>,
  );
}

export async function createProduct(input: Partial<Product> & { workspace_id: string; name: string }): Promise<Product> {
  const data = await unwrap<Product[]>(
    supabase.from('ugc_products').insert(input).select() as unknown as PromiseLike<AnyResult>,
  );
  return requireInserted(data, 'le produit');
}

export async function updateProduct(
  id: string,
  patch: Partial<Pick<Product, 'name' | 'description' | 'key_benefits' | 'features' | 'price_amount' | 'price_currency' | 'product_url' | 'product_facts'>>,
): Promise<void> {
  const updated = await unwrap<{ id: string } | null>(
    supabase.from('ugc_products').update(patch).eq('id', id).select('id').maybeSingle() as unknown as PromiseLike<AnyResult>,
  );
  if (!updated) throw new AppError('Produit introuvable ou inaccessible.', 'NOT_FOUND');
}

export async function deleteProduct(id: string) {
  const deleted = await unwrap<{ id: string } | null>(
    supabase.from('ugc_products').delete().eq('id', id).select('id').maybeSingle() as unknown as PromiseLike<AnyResult>,
  );
  if (!deleted) throw new AppError('Produit introuvable ou inaccessible.', 'NOT_FOUND');
}

/**
 * Catalogue avec ses variantes, par la RPC `vyora_ugc_catalog`.
 *
 * ## Pourquoi une RPC et pas une lecture de table
 * `ugc_product_variants` n'est pas exposée à PostgREST. La RPC vérifie en base
 * l'appartenance à l'espace de travail et renvoie les variantes de chaque
 * produit, dans l'ordre voulu par la source. Le client ne filtre rien.
 *
 * ## `read_only`
 * La RPC dit elle-même si l'abonnement ouvre l'écriture. L'interface s'en sert
 * pour désactiver les boutons ; elle ne décide d'aucun droit.
 */
export interface CatalogSnapshot {
  products: Array<{ id: string; variants: ProductVariant[] }>;
  /** `true` = abonnement expiré : consultation seule. `null` = inconnu. */
  readOnly: boolean | null;
}

export async function loadCatalog(workspaceId: string): Promise<CatalogSnapshot> {
  const raw = await rpc<unknown>('vyora_ugc_catalog', { p_workspace_id: workspaceId });
  return normalizeCatalog(raw);
}

/**
 * Lit la réponse du catalogue.
 *
 * Forme attendue : `{ read_only, products: [{ id, variants: [...] }] }`. Un
 * produit sans identifiant est ignoré : sans identifiant, aucune variante ne
 * peut lui être rattachée, et l'afficher créerait une entrée fantôme.
 */
export function normalizeCatalog(raw: unknown): CatalogSnapshot {
  const source = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const lignes = Array.isArray(source.products) ? source.products : Array.isArray(raw) ? raw : [];
  const products = lignes.flatMap((entree) => {
    const ligne = (entree && typeof entree === 'object' ? entree : {}) as Record<string, unknown>;
    const id = typeof ligne.id === 'string' ? ligne.id : '';
    if (!id) return [];
    return [{ id, variants: normalizeVariants(ligne.variants, id) }];
  });
  return {
    products,
    readOnly: typeof source.read_only === 'boolean' ? source.read_only : null,
  };
}

/* -------------------------------------------------------------------------- */
/* Avatars                                                                    */
/* -------------------------------------------------------------------------- */

export async function listAvatars(workspaceId: string): Promise<Avatar[]> {
  return unwrap<Avatar[]>(
    supabase.from('reelora_avatars').select('*').eq('workspace_id', workspaceId).order('created_at', { ascending: false }) as unknown as PromiseLike<AnyResult>,
  );
}

export async function createAvatar(input: Partial<Avatar> & { workspace_id: string; created_by: string; name: string }): Promise<Avatar> {
  const data = await unwrap<Avatar[]>(
    supabase.from('reelora_avatars').insert(input).select() as unknown as PromiseLike<AnyResult>,
  );
  return requireInserted(data, 'l’avatar');
}

export async function updateAvatar(id: string, patch: Partial<Avatar>) {
  const updated = await unwrap<{ id: string } | null>(
    supabase.from('reelora_avatars').update(patch).eq('id', id).select('id').maybeSingle() as unknown as PromiseLike<AnyResult>,
  );
  if (!updated) throw new AppError('Avatar introuvable ou inaccessible.', 'NOT_FOUND');
}

export async function deleteAvatar(id: string) {
  const deleted = await unwrap<{ id: string } | null>(
    supabase.from('reelora_avatars').delete().eq('id', id).select('id').maybeSingle() as unknown as PromiseLike<AnyResult>,
  );
  if (!deleted) throw new AppError('Avatar introuvable ou inaccessible.', 'NOT_FOUND');
}

export async function uploadAvatarPreview(workspaceId: string, file: File): Promise<string> {
  const ext = file.name.split('.').pop()?.toLowerCase() || 'png';
  const path = `${workspaceId}/avatars/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(STORAGE_BUCKET).upload(path, file, { contentType: file.type, upsert: true });
  if (error) throw new AppError(humanizeError(error.message), 'STORAGE_ERROR');
  return path;
}

/**
 * Upload a Video Studio reference image into the SAME private bucket and
 * workspace prefix. The Edge Function signs this path server-side at submit
 * time; no public URL is created and no provider key reaches the browser.
 */
export async function uploadReferenceImage(workspaceId: string, file: File): Promise<string> {
  const ext = (file.name.split('.').pop()?.toLowerCase() || 'png').replace(/[^a-z0-9]/g, '') || 'png';
  const path = `${workspaceId}/references/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(STORAGE_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw new AppError(humanizeError(error.message), 'STORAGE_ERROR');
  return path;
}

/**
 * Upload an editor-imported video/audio clip into the same private Storage
 * bucket. Signed URLs are created on demand; no public URL is exposed.
 */
export async function uploadEditorMedia(workspaceId: string, file: File): Promise<string> {
  const ext = (file.name.split('.').pop()?.toLowerCase() || 'mp4').replace(/[^a-z0-9]/g, '') || 'mp4';
  const path = `${workspaceId}/editor/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(STORAGE_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw new AppError(humanizeError(error.message), 'STORAGE_ERROR');
  return path;
}

/** Attach an already-generated asset to one of the user's projects (RLS-checked RPC). */
export async function attachAssetToProject(assetId: string, projectId: string): Promise<boolean> {
  return rpc<boolean>('reelora_attach_asset_to_project', { p_asset_id: assetId, p_project_id: projectId });
}

export async function signedStorageUrl(path: string, expires = 3600): Promise<string> {
  const { data, error } = await supabase.storage.from(STORAGE_BUCKET).createSignedUrl(path, expires);
  if (error) throw new AppError(humanizeError(error.message), 'STORAGE_ERROR');
  return data.signedUrl;
}

/* -------------------------------------------------------------------------- */
/* Prompts & presets                                                           */
/* -------------------------------------------------------------------------- */

export async function listPrompts(
  category?: PromptTemplate['category'],
  limit = 300,
  offset = 0,
): Promise<PromptTemplate[]> {
  const pageSize = Math.max(1, Math.floor(limit));
  const start = Math.max(0, Math.floor(offset));
  let q = supabase.from('reelora_prompt_templates')
    .select('*')
    .order('is_system', { ascending: false })
    .order('created_at', { ascending: false });
  if (category) q = q.eq('category', category);
  q = q.range(start, start + pageSize - 1);
  return unwrap<PromptTemplate[]>(
    q as unknown as PromiseLike<AnyResult>,
  );
}

export async function createPrompt(input: Partial<PromptTemplate> & { workspace_id: string; created_by: string; title: string; content: string }): Promise<PromptTemplate> {
  const data = await unwrap<PromptTemplate[]>(
    supabase.from('reelora_prompt_templates').insert(input).select() as unknown as PromiseLike<AnyResult>,
  );
  return requireInserted(data, 'le prompt');
}

export async function updatePrompt(id: string, patch: Partial<PromptTemplate>) {
  const updated = await unwrap<{ id: string } | null>(
    supabase.from('reelora_prompt_templates').update(patch).eq('id', id).select('id').maybeSingle() as unknown as PromiseLike<AnyResult>,
  );
  if (!updated) throw new AppError('Prompt introuvable ou inaccessible.', 'NOT_FOUND');
}

export async function deletePrompt(id: string) {
  const deleted = await unwrap<{ id: string } | null>(
    supabase.from('reelora_prompt_templates').delete().eq('id', id).select('id').maybeSingle() as unknown as PromiseLike<AnyResult>,
  );
  if (!deleted) throw new AppError('Prompt introuvable ou inaccessible.', 'NOT_FOUND');
}

export async function listPresets(workspaceId: string): Promise<GenerationPreset[]> {
  return unwrap<GenerationPreset[]>(
    supabase.from('reelora_generation_presets').select('*').eq('workspace_id', workspaceId).order('created_at') as unknown as PromiseLike<AnyResult>,
  );
}

export async function createPreset(input: Partial<GenerationPreset> & { workspace_id: string; created_by: string; name: string }): Promise<GenerationPreset> {
  const data = await unwrap<GenerationPreset[]>(
    supabase.from('reelora_generation_presets').insert(input).select() as unknown as PromiseLike<AnyResult>,
  );
  return requireInserted(data, 'le réglage vidéo');
}

export async function updatePreset(id: string, patch: Partial<GenerationPreset>) {
  const updated = await unwrap<{ id: string } | null>(
    supabase.from('reelora_generation_presets').update(patch).eq('id', id).select('id').maybeSingle() as unknown as PromiseLike<AnyResult>,
  );
  if (!updated) throw new AppError('Réglage introuvable ou inaccessible.', 'NOT_FOUND');
}

export async function deletePreset(id: string) {
  const deleted = await unwrap<{ id: string } | null>(
    supabase.from('reelora_generation_presets').delete().eq('id', id).select('id').maybeSingle() as unknown as PromiseLike<AnyResult>,
  );
  if (!deleted) throw new AppError('Réglage introuvable ou inaccessible.', 'NOT_FOUND');
}

/* -------------------------------------------------------------------------- */
/* Generation jobs, assets, history                                            */
/* -------------------------------------------------------------------------- */

export async function listServices(): Promise<ServiceCatalogItem[]> {
  return unwrap<ServiceCatalogItem[]>(
    supabase.from('ugc_service_catalog').select('*').order('credits_cost') as unknown as PromiseLike<AnyResult>,
  );
}

/**
 * Reserve credits + create the job atomically. `idempotencyKey` is unique PER
 * GENERATION OPERATION: replaying it (double click, retry, refreshed page)
 * returns the SAME job and never creates a second reservation or debit.
 */
export async function startGeneration(
  projectId: string, serviceKey: string, payload: Json, idempotencyKey?: string,
): Promise<string> {
  const quoteId = typeof payload.quote_id === 'string' ? payload.quote_id : '';
  if (!quoteId) throw new AppError('Un devis vidéo valide est requis avant de lancer la génération.', 'VIDEO_QUOTE_REQUIRED');
  const id = await rpc<unknown>('reelora_start_generation', {
    p_project_id: projectId, p_service_key: serviceKey, p_payload: payload,
    p_idempotency_key: idempotencyKey ?? null,
    p_quote_id: quoteId,
  });
  return requireId(id, 'job de génération');
}

/** Full live MuAPI video catalogue with explicit public/account diagnostics. */
export function getVideoCatalog(): Promise<VideoCatalogResponse> {
  return invokeEdge<VideoCatalogResponse>(edgeFunctionName('video'), { action: 'catalog' });
}

export function adminVideoCatalog(): Promise<AdminVideoCatalogResponse> {
  return invokeEdge<AdminVideoCatalogResponse>(edgeFunctionName('video'), { action: 'admin-catalog' }).then((data) => {
    // Une erreur de la fonction Edge peut revenir avec un corps partiel : la
    // section Catalogue MuAPI ne doit jamais planter sur un champ absent.
    const catalog = data?.catalog;
    if (!data || !Array.isArray(data.models) || !catalog || typeof catalog.detected_video !== 'number' ||
        typeof catalog.fetched_at !== 'string' || !catalog.account || typeof catalog.account !== 'object') {
      throw new AppError('Le catalogue vidéo historique n’a pas renvoyé une réponse exploitable.', 'CATALOG_INVALID_RESPONSE');
    }
    return data;
  });
}

/** Verified MuAPI video models (kept for the classical Studio and existing tests). */
export async function listVideoModels(): Promise<MuApiModel[]> {
  const result = await invokeEdge<{ models: MuApiModel[] }>(edgeFunctionName('video'), { action: 'models' });
  return result.models ?? [];
}

/** Full input_schema of one real model, fetched by the server with its own key. */
export function getVideoModelDetail(modelId: string): Promise<{ model: MuApiModel }> {
  return invokeEdge<{ model: MuApiModel }>(edgeFunctionName('video'), { action: 'model-detail', model_id: modelId });
}

export interface VideoProviderQuoteResponse {
  model_id: string | null;
  model_available: boolean;
  model_status?: ReeloraModelStatus;
  model_reason?: string | null;
  quote: ProviderQuote;
}

/**
 * Devis fournisseur réel pour un modèle et des paramètres exacts.
 * Le backend interroge `estimate-cost` (aucune génération, aucun débit).
 * Si le tarif ne peut pas être vérifié, `quote.available` vaut `false` :
 * l'appelant doit afficher l'indisponibilité, jamais un montant local.
 */
export async function getVideoProviderQuote(modelId: string, quote?: VideoQuoteInput): Promise<VideoProviderQuoteResponse> {
  const body: Record<string, unknown> = { model_id: modelId };
  if (quote?.params) body.params = quote.params;
  if (quote?.prompt) body.prompt = quote.prompt;
  if (quote?.image_url) body.image_url = quote.image_url;
  if (quote?.last_image_url) body.last_image_url = quote.last_image_url;
  if (quote?.video_url) body.video_url = quote.video_url;
  if (quote?.audio_url) body.audio_url = quote.audio_url;
  if (quote?.param_schema) body.param_schema = quote.param_schema;
  try {
    // Service de devis dédié (déployé indépendamment de la passerelle de génération).
    return await invokeEdge<VideoProviderQuoteResponse>('video-quote', body);
  } catch (error) {
    if (error instanceof AppError && error.code !== 'EDGE_ERROR' && error.code !== 'QUOTE_INTERNAL_ERROR') throw error;
    // Repli : action `quote` de la passerelle pour les environnements où le service dédié n'est pas déployé.
    return invokeEdge<VideoProviderQuoteResponse>(edgeFunctionName('video'), { ...body, action: 'quote' });
  }
}

export interface VideoQuoteInput {
  params?: Record<string, string | number | boolean>;
  prompt?: string;
  image_url?: string;
  last_image_url?: string;
  /** Source vidéo importée (Video→Video, Lip Sync). */
  video_url?: string;
  /** Source audio importée (Audio→Video, avatars parlants). */
  audio_url?: string;
  /** Real schema fetched by model-detail; the server still validates every key. */
  param_schema?: Record<string, MuApiParamDef>;
}

/**
 * Server-side quote shown BEFORE confirmation. When `quote` is supplied the
 * backend may call MuAPI's non-generating estimate-cost endpoint to obtain the
 * exact USD price for these exact parameters. No inference or media is created.
 */
export async function estimateVideo(serviceKey: string, modelId: string, quote?: VideoQuoteInput): Promise<VideoCostEstimate> {
  const body: Record<string, unknown> = { action: 'estimate', service_key: serviceKey, model_id: modelId };
  if (quote?.params) body.params = quote.params;
  if (quote?.prompt) body.prompt = quote.prompt;
  if (quote?.image_url) body.image_url = quote.image_url;
  if (quote?.last_image_url) body.last_image_url = quote.last_image_url;
  if (quote?.video_url) body.video_url = quote.video_url;
  if (quote?.audio_url) body.audio_url = quote.audio_url;
  if (quote?.param_schema) body.param_schema = quote.param_schema;
  const estimate = await invokeEdge<VideoCostEstimate>(edgeFunctionName('video'), body);
  if (estimate.provider_quote) return estimate;
  try {
    // La passerelle de génération peut être antérieure au devis fournisseur :
    // le service dédié fournit alors le tarif réel sans lancer de génération.
    const detail = await getVideoProviderQuote(modelId, quote);
    return { ...estimate, provider_quote: detail.quote };
  } catch {
    return estimate;
  }
}

export async function cancelGeneration(jobId: string): Promise<boolean> {
  return rpc<boolean>('reelora_cancel_generation', { p_job_id: jobId });
}

export function videoStart(jobId: string): Promise<VideoActionResult> {
  return invokeEdge<VideoActionResult>(edgeFunctionName('video'), { action: 'start', job_id: jobId });
}

export function videoStatus(jobId: string): Promise<VideoActionResult> {
  return invokeEdge<VideoActionResult>(edgeFunctionName('video'), { action: 'status', job_id: jobId });
}

export async function listJobs(
  limit = 100,
  offset = 0,
  status?: GenerationJob['status'],
  projectId?: string,
): Promise<GenerationJob[]> {
  const start = Math.max(0, Math.floor(offset));
  const pageSize = Math.max(1, Math.floor(limit));
  let query = supabase.from('ugc_generation_jobs').select('*').order('created_at', { ascending: false });
  if (status) query = query.eq('status', status);
  if (projectId) query = query.eq('project_id', projectId);
  return unwrap<GenerationJob[]>(
    query.range(start, start + pageSize - 1) as unknown as PromiseLike<AnyResult>,
  );
}

/** RLS-scoped single job lookup for deep links and "reuse these parameters". */
export async function getJob(id: string): Promise<GenerationJob | null> {
  return unwrap<GenerationJob | null>(
    supabase.from('ugc_generation_jobs').select('*').eq('id', id).maybeSingle() as unknown as PromiseLike<AnyResult>,
  );
}

export async function listJobEvents(jobId: string) {
  return unwrap<{ id: string; event_type: string; from_status: string | null; to_status: string | null; created_at: string }[]>(
    supabase.from('ugc_job_events').select('*').eq('generation_job_id', jobId).order('created_at') as unknown as PromiseLike<AnyResult>,
  );
}

export async function listAssets(limit = 200, offset = 0): Promise<GeneratedAsset[]> {
  const start = Math.max(0, Math.floor(offset));
  const pageSize = Math.max(1, Math.floor(limit));
  return unwrap<GeneratedAsset[]>(
    supabase.from('ugc_generated_assets')
      .select('*')
      .order('created_at', { ascending: false })
      .range(start, start + pageSize - 1) as unknown as PromiseLike<AnyResult>,
  );
}

export async function countAssets(): Promise<number> {
  const { count, error } = await supabase
    .from('ugc_generated_assets')
    .select('id', { count: 'exact', head: true });
  if (error) throw new AppError(humanizeError(error.message), error.code ?? 'DB_ERROR');
  if (count === null) throw new AppError('Impossible de compter les créations enregistrées.', 'DB_COUNT_ERROR');
  return count;
}

export async function deleteAsset(id: string, _path?: string): Promise<void> {
  const asset = await unwrap<Pick<GeneratedAsset, 'storage_path'> | null>(
    supabase.from('ugc_generated_assets').select('storage_path').eq('id', id).maybeSingle() as unknown as PromiseLike<AnyResult>,
  );
  if (!asset) throw new AppError('Création introuvable ou inaccessible.', 'NOT_FOUND');

  if (asset.storage_path) {
    const { error } = await supabase.storage.from(STORAGE_BUCKET).remove([asset.storage_path]);
    if (error) throw new AppError(humanizeError(error.message), 'STORAGE_DELETE_ERROR');
  }

  const deleted = await unwrap<{ id: string } | null>(
    supabase.from('ugc_generated_assets').delete().eq('id', id).select('id').maybeSingle() as unknown as PromiseLike<AnyResult>,
  );
  if (!deleted) throw new AppError('La création n’a pas pu être supprimée ou n’est plus accessible.', 'DELETE_FAILED');
}

export async function listLedger(limit = 100, offset = 0): Promise<LedgerEntry[]> {
  const start = Math.max(0, Math.floor(offset));
  const pageSize = Math.max(1, Math.floor(limit));
  return unwrap<LedgerEntry[]>(
    supabase.from('ugc_credit_ledger').select('*').order('created_at', { ascending: false })
      .range(start, start + pageSize - 1) as unknown as PromiseLike<AnyResult>,
  );
}

/* -------------------------------------------------------------------------- */
/* Subscription, credits, plans                                                */
/* -------------------------------------------------------------------------- */

export async function listPlans(): Promise<Plan[]> {
  return unwrap<Plan[]>(supabase.from('reelora_plans').select('*').eq('active', true).order('sort_order') as unknown as PromiseLike<AnyResult>);
}

export async function getSubscription(userId: string): Promise<Subscription | null> {
  return unwrap<Subscription | null>(
    supabase.from('reelora_subscriptions').select('*').eq('user_id', userId).maybeSingle() as unknown as PromiseLike<AnyResult>,
  );
}

export async function requestPlanChange(planKey: string): Promise<number> {
  return rpc<number>('reelora_request_plan_change', { p_plan_key: planKey });
}

export async function createRecharge(amountMinor: number, countryCode = 'ML'): Promise<string> {
  return rpc<string>('ugc_create_recharge_order', {
    p_amount_minor: amountMinor,
    p_country_code: countryCode,
    p_provider: 'manual',
    p_idempotency_key: `reelora-${crypto.randomUUID()}`,
  });
}

export async function listRecharges(): Promise<RechargeOrder[]> {
  return unwrap<RechargeOrder[]>(
    supabase.from('ugc_recharge_orders').select('*').order('created_at', { ascending: false }).limit(100) as unknown as PromiseLike<AnyResult>,
  );
}

export async function redeemPromo(code: string): Promise<string> {
  return rpc<string>('ugc_redeem_promo_code', { p_code: code });
}

/* -------------------------------------------------------------------------- */
/* Notifications                                                              */
/* -------------------------------------------------------------------------- */

export async function listNotifications(limit = 50): Promise<AppNotification[]> {
  return unwrap<AppNotification[]>(
    supabase.from('reelora_notifications').select('*').order('created_at', { ascending: false }).limit(limit) as unknown as PromiseLike<AnyResult>,
  );
}

export async function markNotificationRead(id: string) {
  return rpc<boolean>('reelora_mark_notification_read', { p_id: id });
}

export async function markAllNotificationsRead() {
  return rpc<number>('reelora_mark_all_notifications_read');
}

/* -------------------------------------------------------------------------- */
/* Administration                                                             */
/* -------------------------------------------------------------------------- */

export async function adminOverview(): Promise<AdminOverview> {
  return rpc<AdminOverview>('reelora_admin_overview');
}

export interface AiEngineProviderHealth {
  configured: boolean;
  model: string | null;
  /** Statut observé par la sonde : available | degraded | unavailable | unverified. */
  status?: string;
  /** Fournisseur activé au registre (un fournisseur désactivé reste lisible). */
  enabled?: boolean;
  /** Une adresse de base est-elle résolue côté serveur ? (jamais sa valeur) */
  base_url_configured?: boolean;
  /** FORME uniquement : publique, locale, privée, illisible ou absente. */
  base_url_form?: 'publique' | 'locale' | 'privee' | 'illisible' | 'absente';
  error_code?: string | null;
  checked_at?: string | null;
  catalog_models?: number | null;
  verified_models?: number | null;
}

export interface AiEngineHealth {
  service?: string;
  status?: string;
  /** Fournisseurs du registre central (clé = provider_key, aucun nom en dur). */
  providers: Record<string, AiEngineProviderHealth>;
}

/** Real server-side probe of the central AI engine (model names, no keys). */
export async function aiEngineHealth(): Promise<AiEngineHealth> {
  return invokeEdge<AiEngineHealth>(edgeFunctionName('ai'), { action: 'health' });
}

/** État d'intégration complet, vu par l'administration (RPC réservée admin). */
export interface AiIntegrationStatus {
  phase?: string;
  providers: Array<{
    key: string;
    name: string;
    status: string;
    enabled: boolean;
    transport?: string;
    checked_at: string | null;
    error_code: string | null;
    catalog_models: number;
    verified_models: number;
    last_quota?: { last_error_code?: string | null; requests_blocked?: number } | null;
  }>;
}

/**
 * Lecture de l'état du registre pour le diagnostic.
 *
 * Passe par la RPC `vyora_ai_admin_integration_status`, qui vérifie le rôle
 * administrateur CÔTÉ BASE : une interface contournée n'obtient rien. Aucune
 * URL ni clé n'y figure — uniquement des états et des compteurs.
 */
export async function aiIntegrationStatus(): Promise<AiIntegrationStatus> {
  return rpc<AiIntegrationStatus>('vyora_ai_admin_integration_status');
}

/* -------------------------------------------------------------------------- */
/* Surveillance des fournisseurs IA (job pg_cron)                              */
/* -------------------------------------------------------------------------- */

export interface ProviderHealthCronJob {
  jobid: number;
  jobname: string;
  schedule: string;
  active: boolean;
  command: string;
}

export interface ProviderHealthCronRun {
  jobid: number;
  jobname: string | null;
  status: string;
  return_message: string | null;
  start_time: string;
  end_time: string | null;
}

export interface ProviderHealthCronProvider {
  provider_key: string;
  last_checked_at: string | null;
  last_status: string | null;
  last_latency_ms: number | null;
  last_error_code: string | null;
  consecutive_failures: number;
  alert_open: boolean;
  last_dispatch_at: string | null;
  last_healthy_at: string | null;
  verified_model: string | null;
  provider_status: string | null;
  provider_enabled: boolean | null;
}

export interface ProviderHealthCronHistory {
  provider_key: string;
  status: string;
  attempt: number;
  http_status: number | null;
  latency_ms: number | null;
  error_code: string | null;
  provider_model_key: string | null;
  checked_at: string | null;
  created_at: string;
}

export interface ProviderHealthCronStatus {
  generated_at: string;
  jobs: ProviderHealthCronJob[];
  last_runs: ProviderHealthCronRun[];
  providers: ProviderHealthCronProvider[];
  history: ProviderHealthCronHistory[];
}

/**
 * État réel du job pg_cron de surveillance : jobs planifiés, dernières
 * exécutions, dernière vérification de chaque fournisseur. Lecture serveur
 * (`vyora_provider_health_status`), refusée à tout non-administrateur.
 */
export async function adminProviderHealthCron(): Promise<ProviderHealthCronStatus> {
  return rpc<ProviderHealthCronStatus>('vyora_provider_health_status', {});
}

export async function adminMetrics(months = 12): Promise<AdminMetrics> {
  return rpc<AdminMetrics>('vyora_admin_metrics', { p_months: months });
}

export async function adminListUsers(): Promise<AdminUser[]> {
  return rpc<AdminUser[]>('reelora_admin_list_users');
}

export async function adminSetRole(userId: string, role: 'admin' | 'user') {
  return rpc<boolean>('reelora_admin_set_role', { p_user_id: userId, p_role: role });
}

export async function adminSetPlan(userId: string, planKey: string) {
  return rpc<boolean>('reelora_admin_set_plan', { p_user_id: userId, p_plan_key: planKey });
}

/* -------------------------------------------------------------------------- */
/* SORAHNEX Grow — attribution manuelle d'une formule (administration)        */
/* -------------------------------------------------------------------------- */

/** Résultat de `vyora_admin_set_business_subscription` / `..._revoke_...`. */
export interface AdminBusinessSubscriptionResult {
  subscription_id: string;
  user_id?: string;
  plan_key?: string;
  status: string;
  billing_provider?: string;
  reference?: string;
  current_period_start?: string | null;
  current_period_end?: string | null;
  renewed?: boolean;
  /** Droit d'accès Import & Connect recalculé par la règle unique, juste après. */
  access: { allowed: boolean; reason: string; message: string; current_period_end?: string | null };
}

/**
 * Attribue ou renouvelle manuellement une formule SORAHNEX Grow à un compte
 * client. La RPC revérifie le rôle administrateur, la cible, la formule et la
 * date de fin ; elle journalise et notifie. Aucune facturation n'est engagée.
 */
export async function adminSetBusinessSubscription(input: {
  userId: string; planKey: string; periodEnd: Date; note?: string;
}): Promise<AdminBusinessSubscriptionResult> {
  return rpc<AdminBusinessSubscriptionResult>('vyora_admin_set_business_subscription', {
    p_user_id: input.userId,
    p_plan_key: input.planKey,
    p_period_end: input.periodEnd.toISOString(),
    p_note: input.note?.trim() || null,
  });
}

/** Résilie l'attribution manuelle SORAHNEX Grow d'un compte (accès fermé immédiatement). */
export async function adminRevokeBusinessSubscription(userId: string, note?: string): Promise<AdminBusinessSubscriptionResult> {
  return rpc<AdminBusinessSubscriptionResult>('vyora_admin_revoke_business_subscription', {
    p_user_id: userId,
    p_note: note?.trim() || null,
  });
}

/** Formules SORAHNEX Grow visibles (catalogue public, formules actives uniquement). */
export async function listBusinessGrowPlans(): Promise<Array<{ plan_key: string; display_name: string; active: boolean }>> {
  const catalog = await rpc<{ plans?: Array<{ plan_key: string; display_name: string; active: boolean }> }>('business_grow_catalog');
  return Array.isArray(catalog?.plans) ? catalog.plans : [];
}

export async function adminSetAccountStatus(userId: string, status: 'active' | 'suspended' | 'cancelled') {
  return rpc<boolean>('reelora_admin_set_account_status', { p_user_id: userId, p_status: status });
}

/**
 * Ajustement de crédits réellement transactionnel (RPC serveur) :
 * idempotent par clé, solde vérifié, journal d'audit, solde avant/après renvoyé.
 */
export async function adminCreditMovement(userId: string, delta: number, reason: string, idempotencyKey: string) {
  return rpc<AdminCreditMovement>('vyora_admin_credit_movement', {
    p_user_id: userId, p_delta: delta, p_reason: reason, p_idempotency_key: idempotencyKey,
  });
}

export async function adminCreditHistory(userId: string, limit = 25) {
  return rpc<AdminCreditHistory>('vyora_admin_credit_history', { p_user_id: userId, p_limit: limit });
}

export async function adminAdjustCredits(userId: string, delta: number, reason: string) {
  return rpc<number>('reelora_admin_adjust_credits', { p_user_id: userId, p_delta: delta, p_reason: reason });
}

export async function adminConfirmRecharge(orderId: string, reference?: string) {
  return rpc<boolean>('reelora_admin_confirm_recharge', { p_order_id: orderId, p_provider_reference: reference || null });
}

export async function adminUpdateService(serviceKey: string, creditsCost: number, active: boolean) {
  return rpc<boolean>('reelora_admin_update_service', { p_service_key: serviceKey, p_credits_cost: creditsCost, p_active: active });
}

/** Identité de marque publique (couleurs) — null si non configurée : le
 *  client conserve alors la palette centrale par défaut. Lecture seule,
 *  filtrée serveur sur la seule clé `brand_identity`. */
export async function publicBrandIdentity(): Promise<BrandIdentity | null> {
  try {
    const raw = await rpc<unknown>('sorahnex_public_brand_identity', {});
    return parseBrandIdentity(raw);
  } catch {
    return null;
  }
}

export interface AdminPlan extends Plan {
  active_subscriptions: number;
  created_at?: string | null;
  updated_at?: string | null;
}

/** Toutes les formules, actives et inactives, avec le nombre d'abonnements
 *  actifs par formule (RPC admin, journalisation côté serveur). */
export async function adminListPlans(): Promise<AdminPlan[]> {
  return rpc<AdminPlan[]>('reelora_admin_list_plans', {});
}

export async function adminCreatePlan(plan: Omit<Plan, 'active'>): Promise<string> {
  return rpc<string>('reelora_admin_create_plan', { p_plan: plan });
}

export async function adminUpdatePlan(
  planKey: string,
  patch: Partial<Omit<Plan, 'plan_key' | 'active'>>,
): Promise<boolean> {
  return rpc<boolean>('reelora_admin_update_plan', { p_plan_key: planKey, p_patch: patch });
}

export async function adminSetPlanActive(planKey: string, active: boolean): Promise<boolean> {
  return rpc<boolean>('reelora_admin_set_plan_active', { p_plan_key: planKey, p_active: active });
}

export interface CreditPackInput {
  pack_key: string;
  label: string;
  price_xof: number;
  recommended: boolean;
}

/** Met à jour les packs de crédits Studio (RPC admin validée et journalisée).
 *  Les crédits sont recalculés côté serveur depuis la valeur du crédit. */
export async function adminSetCreditPacks(packs: CreditPackInput[]): Promise<boolean> {
  return rpc<boolean>('reelora_admin_set_credit_packs', { p_packs: packs });
}

/** Téléverse un asset de marque (logo, favicon) dans le bucket public
 *  `brand-assets` (écriture réservée aux administrateurs par policies RLS)
 *  et retourne son URL publique. */
export async function uploadBrandAsset(file: File, path: string): Promise<string> {
  const { error } = await supabase.storage.from('brand-assets').upload(path, file, {
    contentType: file.type, upsert: false,
  });
  if (error) throw new AppError(humanizeError(error.message), (error as { code?: string }).code ?? 'UPLOAD_ERROR');
  return supabase.storage.from('brand-assets').getPublicUrl(path).data.publicUrl;
}

export async function adminSetSetting(key: string, value: Json) {
  return rpc<boolean>('reelora_admin_set_setting', { p_key: key, p_value: value });
}

export async function adminSetVideoPricing(config: {
  usd_to_xof: number;
  credit_value_xof: number;
  markup_percent: number;
  additional_cost_usd: number;
  enabled: boolean;
}) {
  return rpc<boolean>('reelora_admin_set_video_pricing', {
    p_usd_to_xof: config.usd_to_xof,
    p_credit_value_xof: config.credit_value_xof,
    p_markup_percent: config.markup_percent,
    p_additional_cost_usd: config.additional_cost_usd,
    p_enabled: config.enabled,
  });
}

export interface StudioModelCreditChange {
  at: string;
  actor_email: string | null;
  previous_credits: number | null;
  new_credits: number;
}

export interface StudioAdminModelCredit {
  provider_model_id: string;
  display_name: string;
  category: string;
  cost_usd: number | null;
  /** Faux : le modèle reste « Prix non publié » et n'a aucun crédit. */
  price_published: boolean;
  credits: number | null;
  updated_at: string | null;
  last_change: StudioModelCreditChange | null;
}

export interface StudioAdminModelCreditsPage {
  total: number;
  items: StudioAdminModelCredit[];
  next_cursor: string | null;
}

/** Crédits par modèle : lecture administrateur (prix publié ou non, auteur). */
export function getStudioAdminModelCredits(filters: {
  query: string; after: string;
}): Promise<StudioAdminModelCreditsPage> {
  return rpc<StudioAdminModelCreditsPage>('studio_admin_model_credits', {
    p_query: filters.query, p_after: filters.after, p_limit: 50,
  });
}

/**
 * Fixe les crédits d'une génération pour un modèle. Le serveur refuse
 * `price_unpublished` tant qu'aucun prix n'est publié, et journalise la date et
 * l'auteur de chaque modification.
 */
export function setStudioAdminModelCredits(
  providerModelId: string, credits: number, note: string,
): Promise<{ provider_model_id: string; previous_credits: number | null; credits: number; changed_at: string; actor_email: string | null }> {
  return rpc('studio_admin_set_model_credits', {
    p_provider_model_id: providerModelId, p_credits: credits, p_note: note.trim() === '' ? null : note.trim(),
  });
}

export function adminProviderSpendSummary(): Promise<AdminProviderSpendSummary> {
  return rpc<AdminProviderSpendSummary>('reelora_admin_provider_spend_summary');
}

/**
 * Solde fournisseur MuAPI lu côté serveur. `balance_usd` vaut `null` quand le
 * solde n'a PAS pu être vérifié : ce n'est jamais 0 et l'interface doit le dire
 * explicitement plutôt que d'afficher un montant inventé.
 */
export function adminProviderBalance(): Promise<AdminProviderBalance> {
  return rpc<AdminProviderBalance>('reelora_admin_provider_balance');
}

/**
 * Force une resynchronisation réelle du solde auprès de MuAPI (appel serveur).
 * Aucune génération n'est déclenchée : seul `GET /api/v1/account/balance` est lu.
 */
export async function adminRefreshProviderBalance(): Promise<AdminProviderBalance> {
  const data = await invokeEdge<{ balance: AdminProviderBalance; spend: AdminProviderSpendSummary | null }>(
    edgeFunctionName('video'),
    { action: 'admin-provider-balance', refresh: true },
  );
  return data.balance;
}

/**
 * SORAHNEX AI CORE — lecture admin du registre multi-fournisseurs (fournisseurs,
 * modèles vérifiés, rôles, règles, budgets, dépense du mois). Réservé à
 * l'administrateur vérifié côté serveur (ugc_is_admin).
 */
export function adminAiCoreRegistry(): Promise<AiCoreRegistrySnapshot> {
  return rpc<AiCoreRegistrySnapshot>('vyora_ai_admin_registry_get');
}

/** SORAHNEX AI CORE — journal des appels IA récents (lecture admin). */
export function adminAiCoreCalls(limit = 50): Promise<AiCoreCallEntry[]> {
  return rpc<AiCoreCallEntry[]>('vyora_ai_admin_calls_list', { p_limit: limit });
}

/**
 * SORAHNEX AI CORE — enregistrement d'un fournisseur dans le registre.
 *
 * Seul le DESCRIPTEUR est transmis (gabarit de protocole, URL, nom de la
 * variable de secret). La clé elle-même reste un secret Edge : elle n'est
 * jamais saisie ni stockée par le navigateur.
 */
export function adminAiCoreProviderUpsert(args: {
  provider_key: string;
  display_name: string;
  adapter_kind: 'openai' | 'none';
  base_url: string;
  models_url?: string | null;
  api_key_env?: string | null;
  account_id_env?: string | null;
  aggregator?: boolean;
}): Promise<{ provider_key: string; enabled: boolean; status: string; adapter_kind: string; base_url: string }> {
  return rpc('vyora_ai_admin_provider_upsert', { p_payload: args });
}

/** SORAHNEX AI CORE — désactivation d'un fournisseur (jamais de suppression). */
export function adminAiCoreProviderDisable(providerKey: string): Promise<{ provider_key: string; enabled: boolean }> {
  return rpc('vyora_ai_admin_provider_disable', { p_provider_key: providerKey });
}

/** SORAHNEX AI CORE — réglages d'administration IA (lecture). */
export function adminAiCoreSettingsGet(): Promise<AiCoreAdminSettings> {
  return rpc<AiCoreAdminSettings>('vyora_ai_admin_settings_get');
}

/** SORAHNEX AI CORE — réglages d'administration IA (écriture, admin vérifié). */
export function adminAiCoreSettingsSet(args: {
  monthly_budget_usd: number | null;
  alert_threshold_pct: number;
  max_daily_cost_usd: number | null;
}): Promise<AiCoreAdminSettings> {
  return rpc<AiCoreAdminSettings>('vyora_ai_admin_settings_set', {
    p_monthly_budget_usd: args.monthly_budget_usd,
    p_alert_threshold_pct: args.alert_threshold_pct,
    p_max_daily_cost_usd: args.max_daily_cost_usd,
  });
}

export async function adminSetProviderSpendCap(maxUsd: number, enabled: boolean): Promise<boolean> {
  return rpc<boolean>('reelora_admin_set_provider_spend_cap', {
    p_max_usd: maxUsd,
    p_enabled: enabled,
  });
}

/**
 * Politique de budget fournisseur complète : plafond global, seuil d'alerte
 * et plafonds par fournisseur. Les plafonds par fournisseur ne peuvent pas
 * dépasser le plafond global ; un fournisseur sans plafond dédié reste borné
 * par le plafond global.
 */
export async function adminSetProviderSpendPolicy(
  maxUsd: number,
  enabled: boolean,
  alertPercent: number,
  providerCapsUsd: Record<string, number>,
): Promise<{ enabled: boolean; max_usd: number; alert_percent: number; provider_caps_usd: Record<string, number> }> {
  return rpc('reelora_admin_set_provider_spend_policy', {
    p_max_usd: maxUsd,
    p_enabled: enabled,
    p_alert_percent: alertPercent,
    p_provider_caps_usd: providerCapsUsd,
  });
}

export async function adminAckProviderSpendAlert(alertId: string): Promise<boolean> {
  return rpc<boolean>('reelora_admin_ack_provider_spend_alert', { p_alert_id: alertId });
}

export async function adminCreatePromo(code: string, bonusCredits: number, maxRedemptions = 100) {
  return rpc<boolean>('reelora_admin_create_promo', {
    p_code: code, p_bonus_credits: bonusCredits, p_max_redemptions: maxRedemptions,
  });
}

export async function adminListRecharges(): Promise<RechargeOrder[]> {
  return unwrap<RechargeOrder[]>(
    supabase.from('ugc_recharge_orders').select('*').order('created_at', { ascending: false }).limit(200) as unknown as PromiseLike<AnyResult>,
  );
}

export async function adminListSettings(): Promise<{ setting_key: string; setting_value: Json; description: string | null }[]> {
  return unwrap<{ setting_key: string; setting_value: Json; description: string | null }[]>(
    supabase.from('ugc_app_settings').select('*').order('setting_key') as unknown as PromiseLike<AnyResult>,
  );
}

export async function adminListAuditLogs() {
  return unwrap<{ id: string; action: string; target_type: string | null; target_id: string | null; details: Json; created_at: string; actor_user_id: string }[]>(
    supabase.from('reelora_audit_logs').select('*').order('created_at', { ascending: false }).limit(100) as unknown as PromiseLike<AnyResult>,
  );
}

/* -------------------------------------------------------------------------- */
/* AI (SORAHNEX AI -> FreeLLMAPI)                                        */
/* -------------------------------------------------------------------------- */

/**
 * Moteur IA central SORAHNEX : point d'entrée unique de toutes les fonctions IA.
 * Le fournisseur central (FreeLLMAPI), le modèle et le secours sont décidés
 * côté serveur par le registre ; aucune passerelle de secours n'est nommée ici.
 */
async function invokeAi<T>(body: Record<string, unknown>): Promise<T> {
  return invokeEdge<T>(edgeFunctionName('ai'), body);
}

export async function generateScript(payload: {
  project_id?: string | null; product: string; audience?: string; platform?: string; tone?: string;
  duration?: number; objective?: string; market?: string; brief?: string; template_id?: string | null; language?: string;
}): Promise<AiScriptResult> {
  return invokeAi<AiScriptResult>({ action: 'generate_script', ...payload });
}

export async function improvePrompt(content: string): Promise<{ content: string; variables: string[] }> {
  return invokeAi<{ content: string; variables: string[] }>({ action: 'improve_prompt', content });
}

export async function generateHooks(product: string, audience: string): Promise<{ hooks: string[] }> {
  return invokeAi<{ hooks: string[] }>({ action: 'generate_hooks', product, audience });
}

export async function generateVisual(input: { product: string; scene_action: string; ambiance: string }): Promise<{ text: string }> {
  return invokeAi<{ text: string }>({ action: 'generate_visual', ...input });
}

export async function generateScenes(payload: { project_id?: string | null; script_text: string; duration?: number }): Promise<{ scenes: AiScene[] }> {
  return invokeAi<{ scenes: AiScene[] }>({ action: 'generate_scenes', ...payload });
}

export async function healthCheck(): Promise<{ configured: Record<string, boolean> }> {
  const { data, error } = await supabase.functions.invoke('reelora-health', { method: 'GET' });
  if (error) throw new AppError(humanizeError(error.message), 'HEALTH_ERROR');
  return data as { configured: Record<string, boolean> };
}

/** A stable, per-operation idempotency key: never reuse across different videos. */
export function newGenerationIdempotencyKey(): string {
  const g = globalThis as unknown as { crypto?: { randomUUID?: () => string } };
  const id = g.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `ugc-${id}`;
}

export interface UniversalStudioModel {
  model_id:string;display_name:string;category:string;provider:string;schema:unknown;
  credits:number|null;operational:boolean;blockers:string[];
  plan_allowed?:boolean;technical_blockers?:string[];quota_family?:string|null;
  billing?:'free'|'metered';
  tier?:'economy'|'standard'|'premium';commercial_category?:string|null;
  description?:string|null;generation_tested?:boolean;
}
export interface UniversalStudioPage {total:number;categories:Record<string,number>;items:UniversalStudioModel[];next_cursor:string|null;credits:number;workspace_id:string;plan?:string}
export interface UniversalStudioJob {id:string;status:string;credits:number;display_name:string;provider_model_id:string;created_at:string;error_code:string|null;outputs:{kind:'file'|'text';path?:string;url?:string;mime?:string;text?:string;file_id?:string}[]}
export interface UniversalStudioPricing {
  cost_usd:number;cost_xof:number;credits:number;price_xof:number;
  margin:{before_fees:number;after_fees:number|null;fee_rate:number|null};
  margin_target?:number;
  scenarios:{fee_rate:number;after_fees:number}[];
  scenario_label:'hypothese_non_confirmee';fee_source:'confirmed'|'unconfirmed';target_met:boolean;
}
export interface UniversalStudioQuote {
  quote_id:string;credits:number;expires_at:string;balance:number;
  cost_usd?:number;pricing_version?:string;pricing?:UniversalStudioPricing;
  cache?:{hit:boolean;fingerprint:string};
}
export interface UniversalCatalogQuoteItem {
  model_id:string;available:boolean;quote_id?:string;credits?:number;expires_at?:string;
  balance?:number;pricing?:UniversalStudioPricing;reason?:string;
}
export interface UniversalQuotaItem {family:string;display_name:string;generator:boolean;limit:number|null;used:number;remaining:number|null;policy:'active'|'pending_approval'|'disabled'|'missing'}
export interface UniversalQuotas {plan:string;period:string;items:UniversalQuotaItem[]}
// --- Catalogue commercial SORAHNEX -----------------------------------------
// Le client ne voit que les modèles choisis par l'administration.
export interface ShopCategory {
  category_key:string;label:string;description:string;icon:string;sort_order:number;
  open:boolean;listed:number;generation_ready:number;
}
export type ShopAvailability = 'operational'|'configuration_pending'|'soon';
export interface ShopCapabilities {
  resolutions:string[];formats:string[];
  durations:Array<string|number|{min:number;max:number}>;
  image_input:boolean;video_input:boolean;audio_input:boolean;prompt:boolean;
}
export interface ShopModel {
  provider_model_id:string;display_name:string;category_key:string;
  tier:'economy'|'standard'|'premium';description:string|null;
  provider_category:string;output_kind:string|null;billing:string|null;
  ready:boolean;availability:ShopAvailability;free:boolean;
  availability_state?:string;credits_from?:number|null;price_from_xof?:number|null;
  capabilities?:ShopCapabilities;extendable?:boolean;
}
export async function studioShopCategories():Promise<ShopCategory[]> {
  const data=await universalRuntime<{categories:ShopCategory[]}>('shop_categories');
  return Array.isArray(data.categories)?data.categories:[];
}
export async function studioShopModels(input:{category?:string;tier?:string;query?:string;limit?:number;offset?:number}={}):Promise<{items:ShopModel[];total:number;credits:number}> {
  const data=await universalRuntime<{items:ShopModel[];total:number;credits:number}>('shop_models',{
    category:input.category??'',tier:input.tier??'',query:input.query??'',
    limit:input.limit??24,offset:input.offset??0,
  });
  return {items:Array.isArray(data.items)?data.items:[],total:Number(data.total)||0,credits:Number(data.credits)||0};
}
export type AvailabilityState='discovered'|'available'|'configured'|'priced'|'published'|'unavailable'|'pricing_unavailable'|'configuration_error';
export interface AdminDeclaredCapabilities {
  image_input:boolean;video_input:boolean;audio_input:boolean;text_input:boolean;
  durations:number[]|null;resolutions:string[]|null;
  parameters:number;required_parameters:string[];
}
export interface AdminCatalogItem {
  provider_model_id:string;display_name:string;provider_name:string;provider_category:string;
  category_key:string;tier:'economy'|'standard'|'premium';
  visibility:'draft'|'listed'|'published'|'hidden';description:string|null;
  priced:boolean;verified:boolean;enabled:boolean;integration_prepared:boolean;
  api_available?:boolean;technical_available?:boolean;pricing_available?:boolean;configured?:boolean;
  operational?:boolean;ready_runtime?:boolean;availability_state?:AvailabilityState;generation_tested?:boolean;
  integration_status?:string|null;integration_blockers?:string[];
  capabilities?:AdminDeclaredCapabilities|null;
  credits?:number|null;credits_from?:number|null;extendable?:boolean;
  output_kind:string|null;billing:string|null;max_cost_usd:number|null;margin_target:number;
}
export interface AdminCatalogResponse {
  items:AdminCatalogItem[];
  counts:{draft:number;listed:number;published:number;hidden:number;operational:number;priced:number;total:number;
    technical_ready:number;pricing_available:number;available:number;configured:number;discovered:number;
    unavailable:number;pricing_unavailable:number;configuration_error:number;generation_tested:number};
  pricing:{margin_target:number;usd_to_xof:number;credit_value_xof:number;processing_cost_usd:number;updated_at:string};
  categories:Array<{category_key:string;label:string;open:boolean}>;
  category_counts?:Array<{category_key:string;label:string;open:boolean;total:number;prepared:number;ready_runtime:number;operational:number}>;
}
export interface AdminRefreshResult {
  total?:number;added?:number;changed?:number;missing?:number;pages?:number;fetched?:number;
  attempted?:number;saved?:number;failed?:number;assessed?:number;prepared?:number;scanned?:number;
  done?:boolean;next_after?:string;configured?:number;enabled?:number;refused?:number;
  capabilities?:{capabilities:number};selected?:number;published?:number;total_published?:number;
}
export function adminCatalogList(input:{query?:string;category?:string;tier?:string;visibility?:string;after?:string;limit?:number}={}):Promise<AdminCatalogResponse> {
  return universalRuntime<AdminCatalogResponse>('admin_catalog_list',{
    query:input.query??'',category:input.category??'',tier:input.tier??'',
    visibility:input.visibility??'',after:input.after??'',limit:input.limit??50,
  });
}
export function adminCatalogSave(input:{
  provider_model_id:string;category_key:string;tier:string;visibility:string;
  commercial_name?:string|null;description?:string|null;sort_order?:number;
}):Promise<{saved:boolean}> {
  return universalRuntime<{saved:boolean}>('admin_catalog_save',input);
}
export function adminCatalogBulk(provider_model_ids:string[],visibility:'draft'|'listed'|'published'|'hidden'):Promise<{saved:number;skipped:number;reasons?:Record<string,number>}> {
  return universalRuntime<{saved:number;skipped:number;reasons?:Record<string,number>}>('admin_catalog_bulk',{provider_model_ids,visibility});
}
export function adminRefreshCatalog():Promise<AdminRefreshResult> {
  return universalRuntime<AdminRefreshResult>('admin_refresh_catalog');
}
export function adminRefreshDetails(limit=20):Promise<AdminRefreshResult> {
  return universalRuntime<AdminRefreshResult>('admin_refresh_details',{limit});
}
export function adminRefreshIntegrations(after='',limit=200):Promise<AdminRefreshResult> {
  return universalRuntime<AdminRefreshResult>('admin_refresh_integrations',{after,limit});
}
export function adminRefreshRuntime(limit=500):Promise<AdminRefreshResult> {
  return universalRuntime<AdminRefreshResult>('admin_refresh_runtime',{limit});
}
export function adminCatalogAutoselect(per_category=16,publish=true):Promise<AdminRefreshResult> {
  return universalRuntime<AdminRefreshResult>('admin_catalog_autoselect',{per_category,publish});
}
export function adminCatalogHistory(provider_model_id:string):Promise<{history:Array<{action:string;before:Record<string,unknown>|null;after:Record<string,unknown>|null;actor:string|null;created_at:string}>}> {
  return universalRuntime('admin_catalog_history',{provider_model_id,limit:30});
}
export function adminPricing():Promise<{
  margin_target:number;usd_to_xof:number;credit_value_xof:number;processing_cost_usd:number;
  updated_at:string;history:Array<Record<string,unknown>>;
}> {
  return universalRuntime('admin_pricing');
}
export function adminPricingSet(input:{margin_target:number;usd_to_xof:number;credit_value_xof:number;processing_cost_usd:number}) {
  return universalRuntime<{margin_target:number}>('admin_pricing_set',input);
}
export interface PriceSimulation {
  cost_usd:number;cost_xof:number;price_xof:number;credits:number;charged_xof:number;
  margin_before_fees:number|null;margin_target:number;markup_percent?:number|null;pricing_version:string;
}
/** Simulation officielle : la même fonction SQL que le devis réel. */
export function adminPriceSimulation(cost_usd:number):Promise<PriceSimulation> {
  return universalRuntime<PriceSimulation>('admin_price_simulation',{cost_usd});
}

export const universalRuntime = async <T>(action:string,body:Record<string,unknown>={}) => {
 // Nom résolu par l'identité technique unique (`platform-identity`) : le jour où
 // la fonction est déployée sous son nom canonique, aucune ligne cliente ne change.
 const result=await invokeEdge<T>(edgeFunctionName('studioRuntime'),{...body,action});
 if(action==='admin_limits'||action==='admin_reconcile'||action==='admin_config'&&body.config!=null)invalidateCatalog();
 return result;
};
export async function uploadUniversalInput(workspaceId:string,file:File):Promise<string> {
  if(!/^[0-9a-f-]{36}$/i.test(workspaceId)||file.size<=0||file.size>50*1024*1024) throw new AppError('Fichier trop volumineux ou vide.','FILE_INVALID');
  const ext=(file.name.split('.').pop()??'').toLowerCase();
  if(!['png','jpg','jpeg','webp','gif','mp4','webm','mp3','wav','ogg','zip'].includes(ext))throw new AppError('Format non pris en charge.','FILE_INVALID');
  const path=`${workspaceId}/studio-inputs/${crypto.randomUUID()}.${ext}`;
  const {error}=await supabase.storage.from(STORAGE_BUCKET).upload(path,file,{upsert:false,contentType:file.type||'application/octet-stream'});
  if(error)throw new AppError('Import privé impossible.','STORAGE_ERROR');
  return 'storage://'+path;
}

export interface UniversalCatalogHealth extends UniversalCatalogSummary {
 prepared:number;configurable:number;technical_test_passed:number;integrated:number;operational:number;studio_available:number;problems:number;
 present:number;removed:number;pricing_missing:number;real_tests_missing:number;measured_at:string;
}
export async function getUniversalCatalogHealth():Promise<UniversalCatalogHealth>{
 const data=await getUniversalCatalogSummary() as UniversalCatalogHealth;
 if(![data.prepared,data.configurable,data.technical_test_passed,data.integrated,data.operational,data.studio_available,data.problems,data.present,data.removed,data.pricing_missing,data.real_tests_missing].every(nonnegativeInteger)||typeof data.measured_at!=='string')
  throw new AppError('Les compteurs universels ne sont pas disponibles. Aucun compteur vidéo historique n’est utilisé en remplacement.','CATALOG_INVALID_RESPONSE');
 return data;
}
