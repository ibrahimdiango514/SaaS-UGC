/**
 * Business Grow — socle métier de l'agent, SANS fournisseur de langage.
 *
 * Nettoyage définitif (botsaison des anciens fournisseurs LLM) : ce fichier
 * ne contient plus que ce qui sert les actions métier déterministes de
 * l'Edge — types des propositions d'outils, listes fermées d'outils et de
 * catégories de modules, et la normalisation stricte des arguments de
 * proposition. Toute la machinerie modèle (prompt système, boucle d'outils
 * natifs, extraction de propositions depuis les réponses, recherche web
 * pour le modèle, documents joints au modèle) a été supprimée avec les
 * adaptateurs fournisseurs : un nouveau fournisseur, s'il est un jour
 * intégré, repartira d'une architecture propre.
 */
export type ToolRiskLevel =
  | 'read_only'
  | 'write_requires_approval'
  | 'external_publish_requires_approval';

export type BusinessToolName =
  | 'propose_memory_save'
  | 'propose_action_plan'
  | 'propose_campaign_brief'
  | 'handoff_ugc_brief'
  | 'request_connector_read'
  /** Comptes connectés et génération Studio (exécutés côté interface après validation). */
  | 'lister_connexions'
  | 'synchroniser_connecteur'
  | 'publier_contenu_social'
  | 'generer_video_studio'
  /**
   * Proposition d'une action métier issue du socle (créer une facture, planifier
   * une relance, ouvrir un litige…).
   *
   * Elle n'écrit JAMAIS de donnée métier : approuvée, elle dépose une entrée
   * `proposee` dans le journal de l'agent, que l'utilisateur retrouve dans
   * l'historique. C'est la contrepartie de la promesse « je prépare, tu valides ».
   */
  | 'propose_business_action';

export interface MemorySnapshot {
  consent?: boolean;
  profile?: Record<string, unknown> | null;
  items?: Array<{ category?: string; content?: unknown }>;
}

/** Mémoire persistante de l'agent (saas_business.ai_memories, 7 catégories). */
export interface AgentMemoryItem {
  id?: string;
  category: string;
  title: string;
  content: string;
  confidence: string;
}

export interface WorkspaceCompanyContext {
  workspace?: { id?: string; name?: string; country_code?: string; default_language?: string } | null;
  brands?: Array<{ name?: string; industry?: string | null; description?: string | null; voice_guidelines?: string | null }>;
  products?: Array<{ name?: string; description?: string | null; key_benefits?: string[] | null }>;
}

export interface ExtractedToolProposal {
  toolName: BusinessToolName;
  riskLevel: ToolRiskLevel;
  summary: string;
  arguments: Record<string, unknown>;
}

export const NOMS_OUTILS_METIER: readonly string[] = [
  'creer_facture', 'modifier_facture', 'creer_devis', 'modifier_devis', 'planifier_relance',
  'creer_tache', 'modifier_tache',
  'ajouter_contact', 'modifier_contact', 'enregistrer_interaction', 'planifier_rendez_vous',
  'creer_opportunite', 'enregistrer_mouvement_stock',
  'ouvrir_litige', 'enregistrer_paiement', 'preparer_message',
  'creer_enregistrement_module', 'modifier_enregistrement_module',
];

/** Catégories réelles visées par chaque outil métier. */
export const CATEGORIE_PAR_OUTIL: Record<string, string> = {
  creer_facture: 'bg_module_sales_invoices',
  modifier_facture: 'bg_module_sales_invoices',
  creer_devis: 'bg_module_sales_quotes',
  modifier_devis: 'bg_module_sales_quotes',
  planifier_relance: 'bg_module_receivable_reminders',
  creer_tache: 'bg_module_crm_tasks',
  modifier_tache: 'bg_module_crm_tasks',
  ajouter_contact: 'bg_module_crm_contacts',
  modifier_contact: 'bg_module_crm_contacts',
  enregistrer_interaction: 'bg_module_crm_activities',
  planifier_rendez_vous: 'bg2_appointments',
  creer_opportunite: 'bg_module_crm_opportunities',
  enregistrer_mouvement_stock: 'bg_module_stock_movements',
  ouvrir_litige: 'bg_module_receivable_disputes',
  enregistrer_paiement: 'bg_module_receivable_payments',
  preparer_message: 'bg_module_receivable_reminders',
};

/** Outils génériques (Lot 8) : catégorie choisie dans cette liste blanche. */
export const OUTILS_GENERIQUES_MODULES: readonly string[] = [
  'creer_enregistrement_module', 'modifier_enregistrement_module',
];

export const CATEGORIES_ECRIVABLES_EDGE: readonly string[] = [
  'bg_module_sales_invoices', 'bg_module_sales_quotes',
  'bg_module_receivable_reminders', 'bg_module_crm_tasks', 'bg_module_crm_contacts',
  'bg_module_crm_activities', 'bg_module_crm_opportunities', 'bg_module_crm_segments',
  'bg_module_catalog_products', 'bg_module_catalog_movements', 'bg_module_stock_movements',
  'bg_module_suppliers', 'bg_module_purchase_orders', 'bg_module_goods_receipts',
  'bg_module_sales_orders', 'bg_module_receivables', 'bg_module_receivable_payments',
  'bg_module_cash_expenses', 'bg_module_payment_promises', 'bg_module_marketing_campaigns',
  'bg_module_automation_runs', 'bg_module_storefront_requests', 'bg_module_receivable_disputes',
  'bg2_tour_visits', 'bg2_appointments', 'bg2_referrals', 'bg2_incoming_requests',
  'bg2_production_days', 'bg2_cash_closings', 'bg2_proofs', 'bg2_vehicle_logs',
  'bg2_payment_schedules', 'bg2_social_posts', 'bg2_message_templates',
  'bg2_document_events', 'bg2_competitors', 'bg2_competitor_signals',
  'bg2_competitor_reference', 'bg2_compliance_profile', 'bg2_compliance_obligations',
  'bg2_compliance_actions',
];
const CATEGORIES_ECRIVABLES_SET = new Set(CATEGORIES_ECRIVABLES_EDGE);

/** Borne un objet de données de module : profondeur, taille, clés dangereuses. */
function bornerDonneesModule(valeur: unknown): Record<string, unknown> {
  const INTERDITES = new Set(['__proto__', 'constructor', 'prototype']);
  let budget = 8000;
  const nettoyer = (v: unknown, profondeur: number): unknown => {
    if (profondeur > 4) return '[tronqué]';
    if (typeof v === 'string') { budget -= v.length; return budget < 0 ? v.slice(0, 2000) : v.trim().slice(0, 2000); }
    if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
    if (typeof v === 'boolean' || v === null) return v;
    if (Array.isArray(v)) return v.slice(0, 60).map((e) => nettoyer(e, profondeur + 1));
    if (v && typeof v === 'object') {
      const entree = v as Record<string, unknown>;
      const sortie: Record<string, unknown> = {};
      for (const cle of Object.keys(entree).slice(0, 40)) {
        if (INTERDITES.has(cle)) continue;
        sortie[cle] = nettoyer(entree[cle], profondeur + 1);
      }
      return sortie;
    }
    return undefined;
  };
  if (!valeur || typeof valeur !== 'object' || Array.isArray(valeur)) return {};
  const nettoye = nettoyer(valeur, 0);
  return nettoye && typeof nettoye === 'object' && !Array.isArray(nettoye)
    ? nettoye as Record<string, unknown>
    : {};
}

/** Connecteurs dont la synchronisation est réellement implémentée (sonde + lecture fournisseur). */
const CONNECTEURS_SYNCHRONISABLES = ['woocommerce', 'prestashop', 'shopify', 'chariow', 'jumia', 'takealot'] as const;

/** Plateformes sociales connectables (reddit/snapchat exclus : indisponibles côté fournisseur, refusés aussi côté serveur). */
const PLATEFORMES_SOCIALES_CONNECTABLES = [
  'facebook', 'instagram', 'tiktok', 'linkedin', 'youtube', 'twitter',
  'pinterest', 'threads', 'bluesky', 'googlebusiness', 'whatsapp', 'telegram', 'discord', 'slack',
] as const;

function cleanOptString(value: unknown, maxLen: number): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, maxLen) : undefined;
}

export function normalizeToolProposalArguments(
  toolName: BusinessToolName,
  rawArgs: Record<string, unknown>,
  fallbackSummary = '',
): Record<string, unknown> {
  if (toolName === 'propose_business_action') {
    /*
     * Normalisation stricte : on ne laisse passer que ce que l'écran sait
     * afficher. Un outil inconnu, une catégorie inventée ou un résumé vide
     * feraient échouer la proposition côté SQL — autant les corriger ici, où
     * l'erreur est visible, plutôt que de produire une carte « Valider »
     * inutilisable.
     */
    const outilBrut = typeof rawArgs.outil === 'string' ? rawArgs.outil.trim() : '';
    const outil = NOMS_OUTILS_METIER.includes(outilBrut)
      ? outilBrut
      : (NOMS_OUTILS_METIER.includes(typeof rawArgs.tool === 'string' ? rawArgs.tool.trim() : '')
        ? String(rawArgs.tool).trim() : '');
    const resume = cleanOptString(rawArgs.resume, 400)
      ?? cleanOptString(rawArgs.summary, 400)
      ?? cleanOptString(fallbackSummary, 400)
      ?? '';
    const donneesSource = rawArgs.donnees ?? rawArgs.arguments ?? rawArgs.data;
    const donnees = donneesSource && typeof donneesSource === 'object' && !Array.isArray(donneesSource)
      ? donneesSource as Record<string, unknown>
      : {};
    if (OUTILS_GENERIQUES_MODULES.includes(outil)) {
      const categorieBrute = typeof donnees.categorie === 'string' ? donnees.categorie.trim() : '';
      const categorie = CATEGORIES_ECRIVABLES_SET.has(categorieBrute) ? categorieBrute : '';
      const interne = donnees.donnees && typeof donnees.donnees === 'object' && !Array.isArray(donnees.donnees)
        ? donnees.donnees as Record<string, unknown>
        : donnees;
      const { categorie: _ignoreCat, donnees: _ignoreDonnees, ...reste } = interne as Record<string, unknown>;
      const plat = bornerDonneesModule(reste);
      const enregistrementId = typeof donnees.enregistrementId === 'string'
        ? donnees.enregistrementId.trim().slice(0, 64)
        : '';
      return {
        outil,
        resume,
        donnees: outil === 'modifier_enregistrement_module'
          ? { ...(enregistrementId ? { enregistrementId } : {}), ...plat }
          : plat,
        categorie,
        execute: false,
      };
    }
    return {
      outil,
      resume,
      donnees,
      categorie: outil ? CATEGORIE_PAR_OUTIL[outil] ?? '' : '',
      // Une proposition ne s'exécute jamais : ce drapeau est redondant avec le
      // statut SQL, et c'est voulu — deux barrières valent mieux qu'une.
      execute: false,
    };
  }

  if (toolName === 'handoff_ugc_brief') {
    const product = cleanOptString(rawArgs.product, 160)
      ?? cleanOptString(rawArgs.productName, 160)
      ?? cleanOptString(rawArgs.produit, 160)
      ?? cleanOptString(fallbackSummary, 160)
      ?? '';
    const angle = cleanOptString(rawArgs.angle, 400)
      ?? cleanOptString(rawArgs.campaignAngle, 400)
      ?? cleanOptString(rawArgs.creativeAngle, 400)
      ?? cleanOptString(rawArgs.summary, 400)
      ?? cleanOptString(fallbackSummary, 400)
      ?? '';
    const hook = cleanOptString(rawArgs.hook, 300)
      ?? cleanOptString(rawArgs.accroche, 300)
      ?? '';
    const targetAudience = cleanOptString(rawArgs.targetAudience, 300)
      ?? cleanOptString(rawArgs.audience, 300)
      ?? cleanOptString(rawArgs.cible, 300)
      ?? '';
    const cta = cleanOptString(rawArgs.cta, 200)
      ?? cleanOptString(rawArgs.callToAction, 200);
    const ratioRaw = rawArgs.preferredRatio ?? rawArgs.ratio;
    const preferredRatio = ratioRaw === '9:16' || ratioRaw === '1:1' || ratioRaw === '16:9'
      ? ratioRaw
      : undefined;

    return {
      ...rawArgs,
      product,
      angle,
      hook,
      targetAudience,
      ...(cta ? { cta } : {}),
      ...(preferredRatio ? { preferredRatio } : {}),
      consumesStudioCredits: false,
    };
  }

  if (toolName === 'propose_memory_save') {
    const category = cleanOptString(rawArgs.category, 80) ?? 'business_context';
    const summary = cleanOptString(rawArgs.summary, 1000)
      ?? cleanOptString(rawArgs.text, 1000)
      ?? cleanOptString(fallbackSummary, 1000);
    return {
      ...rawArgs,
      category,
      ...(summary ? { summary } : {}),
    };
  }

  if (toolName === 'lister_connexions') {
    const summary = cleanOptString(rawArgs.summary, 400)
      ?? cleanOptString(fallbackSummary, 400) ?? '';
    return { summary };
  }

  if (toolName === 'synchroniser_connecteur') {
    const providerRaw = typeof rawArgs.provider === 'string' ? rawArgs.provider.trim().toLowerCase() : '';
    const provider = (CONNECTEURS_SYNCHRONISABLES as readonly string[]).includes(providerRaw) ? providerRaw : '';
    const summary = cleanOptString(rawArgs.summary, 400)
      ?? cleanOptString(fallbackSummary, 400) ?? '';
    return { provider, summary };
  }

  if (toolName === 'publier_contenu_social') {
    const platformRaw = typeof rawArgs.platform === 'string' ? rawArgs.platform.trim().toLowerCase() : '';
    const platform = (PLATEFORMES_SOCIALES_CONNECTABLES as readonly string[]).includes(platformRaw) ? platformRaw : '';
    const accountId = cleanOptString(rawArgs.accountId, 120) ?? '';
    const content = cleanOptString(rawArgs.content ?? rawArgs.texte ?? rawArgs.text, 2000) ?? '';
    const summary = cleanOptString(rawArgs.summary, 400)
      ?? cleanOptString(fallbackSummary, 400) ?? '';
    return { platform, ...(accountId ? { accountId } : {}), content, summary };
  }

  if (toolName === 'generer_video_studio') {
    const product = cleanOptString(rawArgs.product, 160)
      ?? cleanOptString(rawArgs.productName, 160)
      ?? cleanOptString(fallbackSummary, 160) ?? '';
    const angle = cleanOptString(rawArgs.angle, 400)
      ?? cleanOptString(rawArgs.summary, 400)
      ?? cleanOptString(fallbackSummary, 400) ?? '';
    const hook = cleanOptString(rawArgs.hook, 300) ?? '';
    const modeleId = cleanOptString(rawArgs.modeleId ?? rawArgs.model_id ?? rawArgs.modelId, 160) ?? '';
    const ratioRaw = rawArgs.preferredRatio ?? rawArgs.ratio;
    const preferredRatio = ratioRaw === '9:16' || ratioRaw === '1:1' || ratioRaw === '16:9' ? ratioRaw : undefined;
    const summary = cleanOptString(rawArgs.summary, 400)
      ?? cleanOptString(fallbackSummary, 400) ?? '';
    return {
      product, angle,
      ...(hook ? { hook } : {}),
      ...(modeleId ? { modeleId } : {}),
      ...(preferredRatio ? { preferredRatio } : {}),
      summary,
    };
  }

  return rawArgs;
}

