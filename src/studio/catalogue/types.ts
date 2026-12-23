/** Types du catalogue du monteur de création SORAHNEX. */

export type ParamType = 'text' | 'int' | 'number' | 'boolean' | 'enum' | 'array' | 'object';
export type EnumOption = string | number;

export interface CatalogueParam {
  key: string;
  label: string;
  type: ParamType;
  required: boolean;
  options?: EnumOption[];
  min?: number;
  max?: number;
  step?: number;
  default?: unknown;
  itemType?: ParamType;
  format?: string;
  description?: string;
  /** Champ obligatoire annoncé sans type par la fiche : saisie libre. */
  synthetic?: boolean;
}

export interface CatalogueDuration {
  field: string;
  kind: 'range' | 'select';
  label: string;
  min?: number;
  max?: number;
  step?: number;
  options?: number[];
  default: number;
  required: boolean;
  unit: 'secondes' | 'images';
}

export type AvailabilityStatus = 'public' | 'coming_soon' | 'disabled' | 'unverified';

/**
 * Statut commercial lisible d'un modèle du Studio.
 * - available : vérifié et opérationnel (liste publiée du serveur) ;
 * - verification : intégration préparée, fonctionnement réel non confirmé ;
 * - soon : conservé dans le catalogue, pas encore publiable ;
 * - unavailable : bloqué ou mal configuré.
 */
export type ModelStatus = 'available' | 'verification' | 'soon' | 'unavailable';

export interface CatalogueAvailability {
  status: AvailabilityStatus;
  reason: string;
}

export interface CatalogueModel {
  id: string;
  name: string;
  description: string;
  category: string;
  group: string | null;
  domain: string | null;
  family: string | null;
  categories: string[];
  availability: CatalogueAvailability;
  duration: CatalogueDuration | null;
  required: string[];
  params: CatalogueParam[];
  outputs: string[];
  /** Statut commercial ajouté par la sélection (jamais déclaré par le fournisseur). */
  commercialStatus?: ModelStatus;
}

export interface CatalogueFile {
  models: CatalogueModel[];
}

export interface CatalogueCoherence {
  generated_at: string;
  totalMuapi: number;
  totalStored: number;
  totalClassified: number;
  totalAutres: number;
  withDurationRange: number;
  withDurationSelect: number;
  withoutDuration: number;
  modelsWithoutRequiredField: number;
  syntheticRequiredFields: number;
  arrayParams: number;
  intParams: number;
  byCategory: Record<string, number>;
}

export interface TaxonomyEntry {
  id: string;
  label: string;
  description: string;
  icon?: string;
  owner?: boolean;
}

/** Un modèle de la sélection commerciale (identifiant réel du fournisseur). */
export interface SelectionModel {
  id: string;
  category: string;
  order: number;
  status: ModelStatus;
  visibility?: string;
}

/** Audit et état d'une catégorie commerciale. */
export interface SelectionCategory {
  key: string;
  label: string;
  description: string;
  icon?: string;
  total: number;
  prepared: number;
  priced: number;
  configured: number;
  verified: number;
  published: number;
  blocked: number;
  duplicates: number;
  selected: number;
  minimum: number;
  maximum: number;
  state: 'complete' | 'preparing';
}

/**
 * Sélection commerciale du Studio : 10 à 20 modèles réels par catégorie.
 * Aucun modèle fictif : chaque identifiant existe dans l'inventaire Supabase.
 */
export interface SelectionFile {
  generated_at: string;
  source: Record<string, unknown>;
  categories: SelectionCategory[];
  models: SelectionModel[];
  /** Fiches réelles absentes du catalogue statique (nouveaux modèles publiés). */
  catalogue_complements?: CatalogueModel[];
}
