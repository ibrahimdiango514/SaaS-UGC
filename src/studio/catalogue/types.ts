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
  owner: boolean;
}
