/**
 * Business Grow 2 — modèle métier pur des 18 fonctionnalités.
 *
 * Aucune dépendance React ni Supabase. Les calculs réutilisent les modèles
 * existants (CRM, ventes, finance, stock, trésorerie, fournisseurs) et
 * n'inventent jamais un chiffre : sans donnée, le résultat le dit (« — »,
 * coût inconnu, prévision vide) au lieu d'afficher un zéro trompeur.
 */

import { dateOnly, daysBetween, todayIso } from '../business/crm/model';
import type { Contact, CrmTask, Opportunity } from '../business/crm/model';
import type { Invoice, Quote, SalesOrder } from '../business/sales/model';
import { computeTotals, quoteIsExpired } from '../business/sales/model';
import type { Payment, PaymentPromise, Receivable } from '../business/finance/model';
import { computeReceivableView } from '../business/finance/model';
import type { Product, StockMovement } from '../business/catalog/model';
import { stockLevel, stockOf } from '../business/catalog/model';
import type { Expense } from '../business/cash/model';
import type { Prevision } from '../business/cash/prevision';
import { actionsContreTrouDeCash, type ActionChiffree, type EntreePrevision } from '../business/cash/prevision';
import type { CanalMessage, ModelePersonnalise, ScenarioMessage } from '../business/growth/messages';
import { SCENARIOS_MESSAGE, CANAUX_MESSAGE } from '../business/growth/messages';
import { lignesFacturees, rapportRentabilite, type RapportRentabilite } from '../business/catalog/rentabilite';
import type { GoodsReceipt, PurchaseOrder, Supplier } from '../business/suppliers/model';

/** Clés des 18 fonctionnalités + les deux écrans du centre de pilotage. */
export type FeatureKey =
  | 'repondre' | 'sentinelle' | 'caisse' | 'preuves' | 'tournee'
  | 'rupture' | 'accords' | 'prix-revient' | 'dossier' | 'rendez-vous'
  | 'destockage' | 'production' | 'carnet' | 'parrainage' | 'fournisseurs'
  | 'crm' | 'briefing' | 'bi' | 'litiges' | 'veille' | 'conformite' | 'documents' | 'messages';

import type { ActionConformite, Cadence, ObligationReglementaire, StatutAction } from '../business/finance/conformite';

export const BG2_CATEGORIES = {
  demandes: 'bg2_incoming_requests',
  preuves: 'bg2_proofs',
  clotures: 'bg2_cash_closings',
  visites: 'bg2_tour_visits',
  rendezVous: 'bg2_appointments',
  production: 'bg2_production_days',
  carnet: 'bg2_vehicle_logs',
  parrainages: 'bg2_referrals',
  accords: 'bg2_payment_schedules',
  socialPosts: 'bg2_social_posts',
  concurrents: 'bg2_competitors',
  signaux: 'bg2_competitor_signals',
  referenceVeille: 'bg2_competitor_reference',
  profilConformite: 'bg2_compliance_profile',
  obligations: 'bg2_compliance_obligations',
  actionsConformite: 'bg2_compliance_actions',
  documentEvents: 'bg2_document_events',
  documentShares: 'bg2_document_shares',
  messageTemplates: 'bg2_message_templates',
} as const;

export function formatMontant(montant: number | null | undefined, devise = ''): string {
  if (montant === null || montant === undefined || !Number.isFinite(montant)) return '—';
  const texte = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(Math.round(montant));
  return devise ? `${texte} ${devise}` : texte;
}

/* ------------------------------------------------------------------ */
/* Nouveaux dossiers (enregistrements module_records de catégories bg2) */
/* ------------------------------------------------------------------ */

function str(value: unknown, max = 500): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}
function numOrNull(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number(value.replace(',', '.')) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
}
function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

/** Identifiants de pièces jointes (fichiers `vyora_files`) rattachées à la fiche. */
export function listePiecesJointes(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const vus = new Set<string>();
  const ids: string[] = [];
  for (const v of value) {
    if (typeof v !== 'string') continue;
    const id = v.trim();
    if (!id || vus.has(id)) continue;
    vus.add(id);
    ids.push(id);
    if (ids.length >= 20) break;
  }
  return ids;
}

/**
 * Normalise un numéro de téléphone saisi : on retire espaces, points, tirets
 * et parenthèses ; le préfixe international `00` devient `+`. Un numéro local
 * (sans indicatif) reste tel quel — on n'invente pas d'indicatif pays.
 * La forme stockée est donc comparable et retrouvable après reconnexion.
 */
export function normaliserTelephone(brut: string): string {
  const propre = (brut ?? '').trim().replace(/[\s.\-()]/g, '');
  if (!propre) return '';
  if (propre.startsWith('00')) return `+${propre.slice(2).replace(/\D/g, '')}`;
  if (propre.startsWith('+')) return `+${propre.slice(1).replace(/\D/g, '')}`;
  return propre.replace(/\D/g, '');
}

/** Chiffres significatifs d'un numéro normalisé (sans le `+`). */
export function chiffresTelephone(brut: string): string {
  return normaliserTelephone(brut).replace(/^\+/, '');
}

/** Un numéro est exploitable (appel, SMS, WhatsApp) entre 8 et 15 chiffres. */
export function telephoneValide(brut: string): boolean {
  const n = chiffresTelephone(brut).length;
  return n >= 8 && n <= 15;
}

/**
 * Deux numéros désignent la même ligne si leurs chiffres se recouvrent :
 * égalité stricte, ou le plus court (local, ex. 8 chiffres) est le suffixe
 * du plus long (avec indicatif pays).
 */
export function memeTelephone(a: string, b: string): boolean {
  const ca = chiffresTelephone(a);
  const cb = chiffresTelephone(b);
  if (!ca || !cb) return false;
  if (ca === cb) return true;
  const [court, long] = ca.length <= cb.length ? [ca, cb] : [cb, ca];
  return court.length >= 8 && long.endsWith(court);
}

export type DemandeStatut = 'en_attente' | 'en_traitement' | 'repondu' | 'conclu' | 'perdu';
export interface DemandeEntrante {
  id: string; nom: string; telephone: string; canal: string; message: string;
  statut: DemandeStatut; resultat: string; creeLe: string; reponduLe: string; contactId: string;
  piecesJointes: string[];
}
export function demandeFromRecord(r: { id: string; data: Record<string, unknown>; created_at?: string }): DemandeEntrante {
  const d = r.data ?? {};
  return {
    id: r.id, nom: str(d.nom, 120), telephone: str(d.telephone, 60), canal: str(d.canal, 40) || 'Autre',
    message: str(d.message, 4000), statut: oneOf<DemandeStatut>(d.statut, ['en_attente', 'en_traitement', 'repondu', 'conclu', 'perdu'], 'en_attente'),
    resultat: str(d.resultat, 1000), creeLe: str(d.creeLe, 40) || r.created_at || '', reponduLe: str(d.reponduLe, 40), contactId: str(d.contactId, 80),
    piecesJointes: listePiecesJointes(d.piecesJointes),
  };
}
export function demandeToData(d: Omit<DemandeEntrante, 'id'>): Record<string, unknown> { return { ...d }; }

export interface AnalyseDemandes { enAttente: DemandeEntrante[]; delaiMedianMinutes: number | null; total: number }
export function analyserDemandes(demandes: readonly DemandeEntrante[], now = new Date()): AnalyseDemandes {
  const enAttente = demandes
    .filter((d) => d.statut === 'en_attente' || d.statut === 'en_traitement')
    .sort((a, b) => (a.creeLe < b.creeLe ? -1 : 1));
  const delais = demandes
    .filter((d) => d.reponduLe && d.creeLe)
    .map((d) => (Date.parse(d.reponduLe) - Date.parse(d.creeLe)) / 60_000)
    .filter((v) => Number.isFinite(v) && v >= 0)
    .sort((a, b) => a - b);
  const median = !delais.length ? null
    : delais.length % 2 === 1 ? delais[Math.floor(delais.length / 2)]
    : Math.round(((delais[delais.length / 2 - 1] + delais[delais.length / 2]) / 2) * 10) / 10;
  void now;
  return { enAttente, delaiMedianMinutes: median, total: demandes.length };
}
export function attenteMinutes(demande: DemandeEntrante, nowIso = new Date().toISOString()): number | null {
  const debut = Date.parse(demande.creeLe);
  if (!Number.isFinite(debut)) return null;
  return Math.max(0, Math.round((Date.parse(nowIso) - debut) / 60_000));
}

export type PreuveType = 'paiement' | 'livraison' | 'remise' | 'document';
export interface Preuve {
  id: string; type: PreuveType; reference: string; montant: number | null; devise: string;
  expediteur: string; destinataire: string; description: string; datePreuve: string; creeLe: string;
  piecesJointes: string[];
}
export function preuveFromRecord(r: { id: string; data: Record<string, unknown>; created_at?: string }): Preuve {
  const d = r.data ?? {};
  return {
    id: r.id, type: oneOf<PreuveType>(d.type, ['paiement', 'livraison', 'remise', 'document'], 'document'),
    reference: str(d.reference, 120), montant: numOrNull(d.montant), devise: str(d.devise, 10),
    expediteur: str(d.expediteur, 120), destinataire: str(d.destinataire, 120), description: str(d.description, 4000),
    datePreuve: dateOnly(d.datePreuve), creeLe: str(d.creeLe, 40) || r.created_at || '',
    piecesJointes: listePiecesJointes(d.piecesJointes),
  };
}
export function preuveToData(p: Omit<Preuve, 'id'>): Record<string, unknown> { return { ...p }; }

/** Concordance déclarative : les trois champs saisis se recoupent-ils ? Aucune vérification opérateur n'est prétendue. */
export function concordancePreuve(preuve: Preuve): { niveau: 'complete' | 'partielle' | 'incomplete'; manquants: string[] } {
  const manquants: string[] = [];
  if (!preuve.reference) manquants.push('référence');
  if (preuve.montant === null) manquants.push('montant');
  if (!preuve.expediteur) manquants.push('expéditeur');
  if (!preuve.destinataire) manquants.push('destinataire');
  const niveau = manquants.length === 0 ? 'complete' : manquants.length <= 2 ? 'partielle' : 'incomplete';
  return { niveau, manquants };
}

export interface ClotureCaisse {
  id: string; date: string; employe: string; attendu: number | null; declare: number | null;
  devise: string; note: string; creeLe: string; piecesJointes: string[];
}
export function clotureFromRecord(r: { id: string; data: Record<string, unknown>; created_at?: string }): ClotureCaisse {
  const d = r.data ?? {};
  return {
    id: r.id, date: dateOnly(d.date) || todayIso(), employe: str(d.employe, 120),
    attendu: numOrNull(d.attendu), declare: numOrNull(d.declare), devise: str(d.devise, 10),
    note: str(d.note, 4000), creeLe: str(d.creeLe, 40) || r.created_at || '',
    piecesJointes: listePiecesJointes(d.piecesJointes),
  };
}
export function ecartCloture(c: ClotureCaisse): number | null {
  return c.attendu !== null && c.declare !== null ? Math.round((c.declare - c.attendu) * 100) / 100 : null;
}

export type VisiteStatut = 'planifiee' | 'faite' | 'annulee';
export interface VisiteTournee {
  id: string; jour: string; contactId: string; nom: string; zone: string; repere: string; ville: string;
  statut: VisiteStatut; commandeRef: string; encaissement: number | null; note: string; piecesJointes: string[];
}
export function visiteFromRecord(r: { id: string; data: Record<string, unknown> }): VisiteTournee {
  const d = r.data ?? {};
  return {
    id: r.id, jour: dateOnly(d.jour) || todayIso(), contactId: str(d.contactId, 80), nom: str(d.nom, 120),
    zone: str(d.zone, 80), repere: str(d.repere, 1000), ville: str(d.ville, 80),
    statut: oneOf<VisiteStatut>(d.statut, ['planifiee', 'faite', 'annulee'], 'planifiee'),
    commandeRef: str(d.commandeRef, 120), encaissement: numOrNull(d.encassement), note: str(d.note, 3000),
    piecesJointes: listePiecesJointes(d.piecesJointes),
  };
}
/** Tri d'une tournée : d'abord la zone, puis les visites non faites. Aucun routage n'est prétendu. */
export function trierTournee(visites: readonly VisiteTournee[]): VisiteTournee[] {
  return [...visites].sort((a, b) => {
    const zone = a.zone.localeCompare(b.zone, 'fr');
    if (zone !== 0) return zone;
    const statut = (a.statut === 'faite' ? 1 : 0) - (b.statut === 'faite' ? 1 : 0);
    return statut;
  });
}

export type RendezVousStatut = 'prevu' | 'confirme' | 'honore' | 'absent' | 'annule';
export interface RendezVous {
  id: string; contactId: string; nom: string; date: string; heure: string; motif: string;
  statut: RendezVousStatut; rappeleLe: string; piecesJointes: string[];
}
export function rendezVousFromRecord(r: { id: string; data: Record<string, unknown> }): RendezVous {
  const d = r.data ?? {};
  return {
    id: r.id, contactId: str(d.contactId, 80), nom: str(d.nom, 120), date: dateOnly(d.date),
    heure: str(d.heure, 10), motif: str(d.motif, 1000),
    statut: oneOf<RendezVousStatut>(d.statut, ['prevu', 'confirme', 'honore', 'absent', 'annule'], 'prevu'),
    rappeleLe: str(d.rappeleLe, 40), piecesJointes: listePiecesJointes(d.piecesJointes),
  };
}
export function absencesRepetees(rendezVous: readonly RendezVous[]): Array<{ nom: string; absences: number }> {
  const compte = new Map<string, number>();
  for (const rdv of rendezVous) if (rdv.statut === 'absent') compte.set(rdv.nom || rdv.contactId, (compte.get(rdv.nom || rdv.contactId) ?? 0) + 1);
  return [...compte.entries()].filter(([, n]) => n >= 2).map(([nom, absences]) => ({ nom, absences })).sort((a, b) => b.absences - a.absences);
}

export interface JourProduction {
  id: string; date: string; mode: 'atelier' | 'cuisine'; produit: string;
  fabriquee: number; pertes: number; motifPertes: string; note: string; piecesJointes: string[];
}
export function productionFromRecord(r: { id: string; data: Record<string, unknown> }): JourProduction {
  const d = r.data ?? {};
  return {
    id: r.id, date: dateOnly(d.date) || todayIso(), mode: oneOf<'atelier' | 'cuisine'>(d.mode, ['atelier', 'cuisine'], 'atelier'),
    produit: str(d.produit, 160), fabriquee: numOrNull(d.fabriquee) ?? 0, pertes: numOrNull(d.pertes) ?? 0,
    motifPertes: str(d.motifPertes, 1000), note: str(d.note, 3000), piecesJointes: listePiecesJointes(d.piecesJointes),
  };
}
export function resumeProduction(jours: readonly JourProduction[]): Array<{ produit: string; fabriquee: number; pertes: number; tauxPerte: number | null }> {
  const parProduit = new Map<string, { fabriquee: number; pertes: number }>();
  for (const j of jours) {
    const actuel = parProduit.get(j.produit) ?? { fabriquee: 0, pertes: 0 };
    actuel.fabriquee += j.fabriquee; actuel.pertes += j.pertes;
    parProduit.set(j.produit, actuel);
  }
  return [...parProduit.entries()]
    .map(([produit, v]) => ({ produit, ...v, tauxPerte: v.fabriquee > 0 ? Math.round((v.pertes / v.fabriquee) * 1000) / 10 : null }))
    .sort((a, b) => b.pertes - a.pertes);
}

export interface EntreeCarnet {
  id: string; vehicule: string; conducteur: string; date: string;
  kmDepart: number | null; kmArrivee: number | null; carburantLitres: number | null;
  carburantCout: number | null; motif: string; note: string; piecesJointes: string[];
}
export function carnetFromRecord(r: { id: string; data: Record<string, unknown> }): EntreeCarnet {
  const d = r.data ?? {};
  return {
    id: r.id, vehicule: str(d.vehicule, 120), conducteur: str(d.conducteur, 120), date: dateOnly(d.date) || todayIso(),
    kmDepart: numOrNull(d.kmDepart), kmArrivee: numOrNull(d.kmArrivee),
    carburantLitres: numOrNull(d.carburantLitres), carburantCout: numOrNull(d.carburantCout),
    motif: str(d.motif, 1000), note: str(d.note, 3000), piecesJointes: listePiecesJointes(d.piecesJointes),
  };
}
export function consommationVehicule(entrees: readonly EntreeCarnet[]): Array<{ vehicule: string; km: number; litres: number; litresPour100: number | null; cout: number }> {
  const parVehicule = new Map<string, { km: number; litres: number; cout: number }>();
  for (const e of entrees) {
    const actuel = parVehicule.get(e.vehicule) ?? { km: 0, litres: 0, cout: 0 };
    if (e.kmDepart !== null && e.kmArrivee !== null && e.kmArrivee >= e.kmDepart) actuel.km += e.kmArrivee - e.kmDepart;
    actuel.litres += e.carburantLitres ?? 0;
    actuel.cout += e.carburantCout ?? 0;
    parVehicule.set(e.vehicule, actuel);
  }
  return [...parVehicule.entries()].map(([vehicule, v]) => ({
    vehicule, ...v, litresPour100: v.km > 0 ? Math.round((v.litres / v.km) * 1000) / 10 : null,
  }));
}

export type ParrainageStatut = 'nouveau' | 'converti' | 'client';
export interface Parrainage {
  id: string; prescripteurId: string; prescripteurNom: string; filleulId: string; filleulNom: string;
  statut: ParrainageStatut; montant: number | null; devise: string; date: string; piecesJointes: string[];
}
export function parrainageFromRecord(r: { id: string; data: Record<string, unknown> }): Parrainage {
  const d = r.data ?? {};
  return {
    id: r.id, prescripteurId: str(d.prescripteurId, 80), prescripteurNom: str(d.prescripteurNom, 120),
    filleulId: str(d.filleulId, 80), filleulNom: str(d.filleulNom, 120),
    statut: oneOf<ParrainageStatut>(d.statut, ['nouveau', 'converti', 'client'], 'nouveau'),
    montant: numOrNull(d.montant), devise: str(d.devise, 10), date: dateOnly(d.date) || todayIso(),
    piecesJointes: listePiecesJointes(d.piecesJointes),
  };
}
export function resumeParrainages(parrainages: readonly Parrainage[]): Array<{ prescripteur: string; filleuls: number; convertis: number; montant: number }> {
  const par = new Map<string, { prescripteur: string; filleuls: number; convertis: number; montant: number }>();
  for (const p of parrainages) {
    const cle = p.prescripteurId || p.prescripteurNom;
    const actuel = par.get(cle) ?? { prescripteur: p.prescripteurNom || '—', filleuls: 0, convertis: 0, montant: 0 };
    actuel.filleuls += 1;
    if (p.statut === 'converti' || p.statut === 'client') actuel.convertis += 1;
    actuel.montant += p.montant ?? 0;
    par.set(cle, actuel);
  }
  return [...par.values()].sort((a, b) => b.convertis - a.convertis || b.montant - a.montant);
}

export interface EcheanceAccord { date: string; montant: number; statut: 'prevue' | 'payee' | 'en_retard' }
export interface AccordEchelonne {
  id: string; contactId: string; contactNom: string; receivableId: string;
  montantTotal: number; devise: string; echeances: EcheanceAccord[]; statut: string; note: string;
  piecesJointes: string[];
}
export function accordFromRecord(r: { id: string; data: Record<string, unknown> }): AccordEchelonne {
  const d = r.data ?? {};
  const brutes = Array.isArray(d.echeances) ? d.echeances : [];
  return {
    id: r.id, contactId: str(d.contactId, 80), contactNom: str(d.contactNom, 120), receivableId: str(d.receivableId, 80),
    montantTotal: numOrNull(d.montantTotal) ?? 0, devise: str(d.devise, 10) || 'XOF',
    echeances: brutes.map((e) => {
      const ligne = (e && typeof e === 'object' ? e : {}) as Record<string, unknown>;
      return {
        date: dateOnly(ligne.date), montant: numOrNull(ligne.montant) ?? 0,
        statut: oneOf<EcheanceAccord['statut']>(ligne.statut, ['prevue', 'payee', 'en_retard'], 'prevue'),
      };
    }),
    statut: str(d.statut, 40) || 'actif', note: str(d.note, 3000), piecesJointes: listePiecesJointes(d.piecesJointes),
  };
}
export function soldeAccord(accord: AccordEchelonne): number {
  const paye = accord.echeances.filter((e) => e.statut === 'payee').reduce((s, e) => s + e.montant, 0);
  return Math.round((accord.montantTotal - paye) * 100) / 100;
}

/* ------------------------------------------------------------------ */
/* Veille concurrentielle                                              */
/* ------------------------------------------------------------------ */

export type SourceVeille = 'manuel' | 'import_csv';

export interface VeilleConcurrent {
  id: string;
  name: string; url: string; positioning: string; strengths: string; weaknesses: string; notes: string;
  /** Dernier prix relevé (manuel ou import CSV), `null` si inconnu — jamais inventé. */
  prix: number | null;
  devise: string;
  releveLe: string;
  source: SourceVeille;
  updatedAt: string;
}

export interface VeilleSignal {
  id: string;
  /** Concurrent concerné ; `''` = signal de marché général (sans concurrent rattaché). */
  competitorId: string;
  title: string;
  kind: 'tendance' | 'contenu' | 'produit' | 'publicite';
  platform: string; url: string;
  metricLabel: string; metricValue: number | null;
  observedAt: string; notes: string;
  source: SourceVeille;
  updatedAt: string;
}

export function concurrentFromRecord(r: { id: string; data: Record<string, unknown> }): VeilleConcurrent {
  const d = r.data ?? {};
  return {
    id: r.id,
    name: str(d.name, 160), url: str(d.url, 500), positioning: str(d.positioning, 2000),
    strengths: str(d.strengths, 3000), weaknesses: str(d.weaknesses, 3000), notes: str(d.notes, 4000),
    prix: numOrNull(d.prix), devise: str(d.devise, 10), releveLe: dateOnly(d.releveLe),
    source: oneOf<SourceVeille>(d.source, ['manuel', 'import_csv'], 'manuel'),
    updatedAt: str(d.updatedAt, 40),
  };
}

export function signalVeilleFromRecord(r: { id: string; data: Record<string, unknown> }): VeilleSignal {
  const d = r.data ?? {};
  return {
    id: r.id, competitorId: str(d.competitorId, 80),
    title: str(d.title, 200),
    kind: oneOf<VeilleSignal['kind']>(d.kind, ['tendance', 'contenu', 'produit', 'publicite'], 'produit'),
    platform: str(d.platform, 80), url: str(d.url, 500),
    metricLabel: str(d.metricLabel, 80), metricValue: numOrNull(d.metricValue),
    observedAt: dateOnly(d.observedAt), notes: str(d.notes, 4000),
    source: oneOf<SourceVeille>(d.source, ['manuel', 'import_csv'], 'manuel'),
    updatedAt: str(d.updatedAt, 40),
  };
}

/* ------------------------------------------------------------------ */
/* Échéances et conformité                                             */
/* ------------------------------------------------------------------ */

export function obligationFromRecord(r: { id: string; data: Record<string, unknown> }): ObligationReglementaire {
  const d = r.data ?? {};
  return {
    id: r.id,
    libelle: str(d.libelle, 200), organisme: str(d.organisme, 160), pays: str(d.pays, 120),
    cadence: oneOf<Cadence>(d.cadence, ['ponctuelle', 'mensuelle', 'trimestrielle', 'annuelle'], 'ponctuelle'),
    jourDuMois: numOrNull(d.jourDuMois), moisDepart: numOrNull(d.moisDepart), moisAnnuel: numOrNull(d.moisAnnuel),
    dateUnique: dateOnly(d.dateUnique), source: str(d.source, 2000), verifieLe: dateOnly(d.verifieLe),
    suspendue: d.suspendue === true, notes: str(d.notes, 4000), updatedAt: str(d.updatedAt, 40),
  };
}

export function actionConformiteFromRecord(r: { id: string; data: Record<string, unknown> }): ActionConformite {
  const d = r.data ?? {};
  return {
    id: r.id, obligationId: str(d.obligationId, 80), datePrevue: dateOnly(d.datePrevue),
    statut: oneOf<StatutAction>(d.statut, ['effectue', 'en_cours', 'annule'], 'en_cours'),
    dateRealisation: dateOnly(d.dateRealisation), reference: str(d.reference, 120),
    notes: str(d.notes, 4000), piecesJointes: listePiecesJointes(d.piecesJointes), updatedAt: str(d.updatedAt, 40),
  };
}

/* ------------------------------------------------------------------ */
/* Sentinelle trésorerie                                              */
/* ------------------------------------------------------------------ */

export type NiveauSentinelle = 'critique' | 'alerte' | 'ok' | 'sans_donnees';
export interface Sentinelle {
  niveau: NiveauSentinelle; joursEstimes: number | null; libelle: string;
  actions: ActionChiffree[]; prevision: Prevision;
}
export function calculerSentinelle(prevision: Prevision, entree: EntreePrevision): Sentinelle {
  const actions = actionsContreTrouDeCash(prevision, entree);
  if (prevision.vide) return { niveau: 'sans_donnees', joursEstimes: null, libelle: 'Pas encore de données de trésorerie', actions, prevision };
  if (prevision.premiereSemaineNegative !== null) {
    const jours = Math.max(0, (prevision.premiereSemaineNegative - 1) * 7);
    return {
      niveau: jours <= 7 ? 'critique' : 'alerte',
      joursEstimes: jours,
      libelle: `Trou de trésorerie estimé dans ~${jours} jours (semaine ${prevision.premiereSemaineNegative})`,
      actions, prevision,
    };
  }
  return {
    niveau: 'ok', joursEstimes: prevision.horizon * 7,
    libelle: `Aucun trou sur les ${prevision.horizon} prochaines semaines`,
    actions, prevision,
  };
}

/* ------------------------------------------------------------------ */
/* Stock : ruptures et dormants                                       */
/* ------------------------------------------------------------------ */

export interface ProduitSousSeuil { produit: Product; stock: number; niveau: 'rupture' | 'faible' }
export function produitsSousSeuil(products: readonly Product[], movements: readonly StockMovement[]): ProduitSousSeuil[] {
  const sortie: ProduitSousSeuil[] = [];
  for (const produit of products) {
    if (!produit.active || !produit.trackStock) continue;
    const stock = stockOf(produit, movements);
    const niveau = stockLevel(produit, stock);
    if (niveau === 'rupture' || niveau === 'faible') sortie.push({ produit, stock, niveau });
  }
  return sortie.sort((a, b) => (a.niveau === b.niveau ? a.stock - b.stock : a.niveau === 'rupture' ? -1 : 1));
}

export interface Dormant {
  produit: Product; stock: number; dernierMouvement: string | null; joursSansVente: number | null;
  valeurImmobilisee: number | null;
}
export function produitsDormants(
  products: readonly Product[], movements: readonly StockMovement[], factures: readonly Invoice[],
  seuilJours = 60, today = todayIso(),
): Dormant[] {
  const derniereVente = new Map<string, string>();
  for (const f of factures) {
    if (f.status === 'brouillon' || f.status === 'annulee') continue;
    for (const ligne of f.lines) {
      if (!ligne.productId) continue;
      const d = dateOnly(f.issuedAt);
      if (d && (!derniereVente.has(ligne.productId) || d > (derniereVente.get(ligne.productId) ?? ''))) derniereVente.set(ligne.productId, d);
    }
  }
  const sortie: Dormant[] = [];
  for (const produit of products) {
    if (!produit.active || !produit.trackStock) continue;
    const stock = stockOf(produit, movements);
    if (stock <= 0) continue;
    const dernier = derniereVente.get(produit.id) ?? null;
    const jours = dernier ? daysBetween(dernier, today) : daysBetween(dateOnly(produit.createdAt), today);
    if (jours === null || jours < seuilJours) continue;
    sortie.push({
      produit, stock, dernierMouvement: dernier, joursSansVente: jours,
      valeurImmobilisee: produit.cost !== null ? Math.round(stock * produit.cost * 100) / 100 : null,
    });
  }
  return sortie.sort((a, b) => (b.valeurImmobilisee ?? 0) - (a.valeurImmobilisee ?? 0));
}

/* ------------------------------------------------------------------ */
/* Fournisseurs                                                       */
/* ------------------------------------------------------------------ */

export interface FiabiliteFournisseur {
  fournisseur: Supplier; commandes: number; recues: number; partielles: number; enRetard: number; delaiMoyenJours: number | null;
}
export function fiabiliteFournisseurs(
  suppliers: readonly Supplier[], achats: readonly PurchaseOrder[], today = todayIso(),
): FiabiliteFournisseur[] {
  return suppliers.map((fournisseur) => {
    const commandes = achats.filter((a) => a.supplierId === fournisseur.id && a.status !== 'brouillon' && a.status !== 'annule');
    let recues = 0; let partielles = 0; let enRetard = 0; const delais: number[] = [];
    for (const cmd of commandes) {
      if (cmd.status === 'recu') recues += 1;
      if (cmd.status === 'recu_partiel') partielles += 1;
      const reference = dateOnly(cmd.receivedAt) || (cmd.status !== 'recu' && cmd.status !== 'recu_partiel' ? today : '');
      const attendu = dateOnly(cmd.expectedAt);
      if (attendu && reference && reference > attendu) enRetard += 1;
      const recuLe = dateOnly(cmd.receivedAt);
      const commandeLe = dateOnly(cmd.orderedAt);
      if (recuLe && commandeLe) { const d = daysBetween(commandeLe, recuLe); if (d !== null && d >= 0) delais.push(d); }
    }
    return {
      fournisseur, commandes: commandes.length, recues, partielles, enRetard,
      delaiMoyenJours: delais.length ? Math.round((delais.reduce((s, v) => s + v, 0) / delais.length) * 10) / 10 : null,
    };
  }).sort((a, b) => b.enRetard - a.enRetard || b.commandes - a.commandes);
}

/* ------------------------------------------------------------------ */
/* Centre de pilotage : briefing + KPI                                */
/* ------------------------------------------------------------------ */

export interface BGData {
  contacts: readonly Contact[];
  opportunities: readonly Opportunity[];
  tasks: readonly CrmTask[];
  invoices: readonly Invoice[];
  orders: readonly SalesOrder[];
  receivables: readonly Receivable[];
  payments: readonly Payment[];
  promises: readonly PaymentPromise[];
  expenses: readonly Expense[];
  products: readonly Product[];
  movements: readonly StockMovement[];
  suppliers: readonly Supplier[];
  purchases: readonly PurchaseOrder[];
  receipts: readonly GoodsReceipt[];
  demandes: readonly DemandeEntrante[];
  rendezVous: readonly RendezVous[];
  production: readonly JourProduction[];
  accords: readonly AccordEchelonne[];
  clotures: readonly ClotureCaisse[];
  parrainages: readonly Parrainage[];
}

export interface BriefingItem {
  id: string; priorite: 1 | 2 | 3; titre: string; detail: string; feature: FeatureKey; valeur: string;
}

export function construireBriefing(data: BGData, prevision: Prevision | null, today = todayIso()): BriefingItem[] {
  const items: BriefingItem[] = [];
  const demandes = analyserDemandes(data.demandes);
  if (demandes.enAttente.length) {
    items.push({
      id: 'demandes', priorite: 1, feature: 'repondre', valeur: formatMontant(null),
      titre: `${demandes.enAttente.length} demande(s) en attente de réponse`,
      detail: demandes.delaiMedianMinutes !== null
        ? `Délai médian de réponse constaté : ${Math.round(demandes.delaiMedianMinutes)} min. La plus ancienne attend depuis ${attenteMinutes(demandes.enAttente[0]) ?? '—'} min.`
        : 'Répondez à la plus ancienne en premier — chaque minute compte.',
    });
  }
  const enRetard = data.receivables
    .map((r) => computeReceivableView(r, data.payments))
    .filter((v) => v.balance > 0 && v.daysOverdue > 0);
  if (enRetard.length) {
    const total = enRetard.reduce((s, v) => s + v.balance, 0);
    items.push({
      id: 'retards', priorite: 1, feature: 'accords', valeur: formatMontant(total),
      titre: `${enRetard.length} créance(s) en retard`,
      detail: 'Proposez un accord échelonné ou relancez avant que les retards ne s\'installent.',
    });
  }
  if (prevision && !prevision.vide && prevision.premiereSemaineNegative !== null) {
    items.push({
      id: 'tresorerie', priorite: 1, feature: 'sentinelle', valeur: formatMontant(prevision.tresorerieFin, prevision.devise),
      titre: `Trésorerie négative prévue semaine ${prevision.premiereSemaineNegative}`,
      detail: 'La Sentinelle propose des leviers chiffrés à exécuter dès aujourd\'hui.',
    });
  }
  const ruptures = produitsSousSeuil(data.products, data.movements);
  if (ruptures.length) {
    items.push({
      id: 'ruptures', priorite: 1, feature: 'rupture', valeur: String(ruptures.length),
      titre: `${ruptures.length} produit(s) en rupture ou sous le seuil`,
      detail: `Premier concerné : ${ruptures[0].produit.name} (stock ${ruptures[0].stock}).`,
    });
  }
  const rdvJour = data.rendezVous.filter((r) => r.date === today && (r.statut === 'prevu' || r.statut === 'confirme'));
  if (rdvJour.length) {
    items.push({
      id: 'rdv', priorite: 2, feature: 'rendez-vous', valeur: String(rdvJour.length),
      titre: `${rdvJour.length} rendez-vous aujourd'hui`,
      detail: rdvJour.slice(0, 3).map((r) => `${r.heure || '?'} ${r.nom}`).join(' · '),
    });
  }
  const echeancesEchues = data.accords.flatMap((a) => a.echeances.filter((e) => e.statut === 'prevue' && dateOnly(e.date) && dateOnly(e.date) <= today));
  if (echeancesEchues.length) {
    items.push({
      id: 'accords', priorite: 2, feature: 'accords', valeur: formatMontant(echeancesEchues.reduce((s, e) => s + e.montant, 0)),
      titre: `${echeancesEchues.length} échéance(s) d'accord à recouvrer`,
      detail: 'Échéances échues ou dues aujourd\'hui dans vos accords échelonnés.',
    });
  }
  const tachesUrgentes = data.tasks.filter((t) => t.status === 'a_faire' && (t.priority === 'urgente' || t.priority === 'elevee') && dateOnly(t.dueDate) && dateOnly(t.dueDate) <= today);
  if (tachesUrgentes.length) {
    items.push({
      id: 'taches', priorite: 2, feature: 'crm', valeur: String(tachesUrgentes.length),
      titre: `${tachesUrgentes.length} tâche(s) urgente(s) échue(s)`,
      detail: tachesUrgentes[0].title,
    });
  }
  const commandesAttente = data.orders.filter((o) => ['confirme', 'en_preparation'].includes(o.status));
  if (commandesAttente.length) {
    items.push({
      id: 'commandes', priorite: 3, feature: 'tournee', valeur: String(commandesAttente.length),
      titre: `${commandesAttente.length} commande(s) en attente`,
      detail: 'À intégrer à la tournée du jour.',
    });
  }
  const dormants = produitsDormants(data.products, data.movements, data.invoices, 90, today);
  const valeurDormante = dormants.reduce((s, d) => s + (d.valeurImmobilisee ?? 0), 0);
  if (dormants.length) {
    items.push({
      id: 'dormants', priorite: 3, feature: 'destockage', valeur: formatMontant(valeurDormante),
      titre: `${dormants.length} produit(s) dormant(s) (90 j+)`,
      detail: 'De la trésorerie immobilisée sur vos étagères.',
    });
  }
  if (!items.length) {
    items.push({
      id: 'calme', priorite: 3, feature: 'bi', valeur: '',
      titre: 'Aucune urgence détectée',
      detail: 'Vos indicateurs sont au vert. Jetez un œil au pilotage pour préparer la suite.',
    });
  }
  return items.sort((a, b) => a.priorite - b.priorite);
}

export interface Kpis {
  devise: string; from: string; to: string;
  chiffreAffaires: number; encaissements: number; depensesPayees: number;
  marge: RapportRentabilite | null;
  topProduits: Array<{ nom: string; quantite: number; revenu: number }>;
  produitsEnBaisse: Array<{ nom: string; ramen: number; precedent: number }>;
  topClients: Array<{ nom: string; chiffreAffaires: number }>;
  clientsInactifs: Contact[];
  commerciaux: Array<{ owner: string; gagnees: number; montant: number }>;
  serie: Array<{ label: string; valeur: number }>;
  facturesEnRetard: number; montantEnRetard: number;
  derniereMaj: string;
}

function dansPeriode(dateIso: string, from: string, to: string): boolean {
  const d = dateOnly(dateIso);
  return Boolean(d) && d >= from && d <= to;
}

export function calculerKpis(data: BGData, from: string, to: string, devisePreferee?: string, nowIso = new Date().toISOString()): Kpis {
  const devises = new Map<string, number>();
  for (const f of data.invoices) if (f.status !== 'brouillon' && f.status !== 'annulee') devises.set(f.currency, (devises.get(f.currency) ?? 0) + 1);
  const devise = (devisePreferee && devises.has(devisePreferee) ? devisePreferee : [...devises.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]) || 'XOF';

  const factures = data.invoices.filter((f) => f.status !== 'brouillon' && f.status !== 'annulee'
    && f.currency.toUpperCase() === devise.toUpperCase() && dansPeriode(f.issuedAt, from, to));
  const chiffreAffaires = factures.reduce((s, f) => s + computeTotals(f.lines).total, 0);
  const encaissements = data.payments
    .filter((p) => !p.cancelled && dansPeriode(p.paidAt, from, to))
    .reduce((s, p) => s + p.amount, 0);
  const depensesPayees = data.expenses
    .filter((e) => e.status === 'payee' && dansPeriode(e.paidAt || e.incurredAt, from, to))
    .reduce((s, e) => s + e.amount, 0);

  const lignes = lignesFacturees(factures, devise);
  const marge = rapportRentabilite(data.products, lignes, devise);

  const produitsMap = new Map<string, { nom: string; quantite: number; revenu: number }>();
  const nomProduit = (id: string) => data.products.find((p) => p.id === id)?.name ?? id;
  for (const l of lignes) {
    const actuel = produitsMap.get(l.productId) ?? { nom: nomProduit(l.productId), quantite: 0, revenu: 0 };
    actuel.quantite += l.quantite;
    actuel.revenu += l.quantite * (l.prixUnitaire / (1 + l.taxePct / 100)) * (1 - l.remisePct / 100);
    produitsMap.set(l.productId, actuel);
  }

  // Comparaison période précédente de même durée, pour les produits en baisse.
  const debut = Date.parse(`${from}T00:00:00Z`); const fin = Date.parse(`${to}T00:00:00Z`);
  const duree = fin - debut;
  const fromPrec = new Date(debut - duree - 86_400_000).toISOString().slice(0, 10);
  const toPrec = new Date(debut - 86_400_000).toISOString().slice(0, 10);
  const facturesPrec = data.invoices.filter((f) => f.status !== 'brouillon' && f.status !== 'annulee'
    && f.currency.toUpperCase() === devise.toUpperCase() && dansPeriode(f.issuedAt, fromPrec, toPrec));
  const precMap = new Map<string, number>();
  for (const l of lignesFacturees(facturesPrec, devise)) precMap.set(l.productId, (precMap.get(l.productId) ?? 0) + l.quantite);
  const produitsEnBaisse = [...produitsMap.entries()]
    .map(([id, v]) => ({ nom: v.nom, ramen: v.quantite, precedent: precMap.get(id) ?? 0 }))
    .filter((v) => v.precedent > 0 && v.ramen < v.precedent)
    .sort((_avant, apres) => apres.precedent - apres.ramen)
    .slice(0, 5);

  const clientsMap = new Map<string, { nom: string; ca: number }>();
  const nomContact = (id: string) => { const c = data.contacts.find((x) => x.id === id); return c ? `${c.firstName} ${c.lastName}`.trim() || c.company : id; };
  for (const f of factures) {
    const actuel = clientsMap.get(f.contactId) ?? { nom: nomContact(f.contactId), ca: 0 };
    actuel.ca += computeTotals(f.lines).total;
    clientsMap.set(f.contactId, actuel);
  }

  const acheteursRecents = new Set(factures.map((f) => f.contactId));
  const clientsInactifs = data.contacts.filter((c) => (c.type === 'client') && (c.status === 'actif')
    && !acheteursRecents.has(c.id)
    && (daysBetween(c.lastContactAt || c.createdAt, to) ?? 0) >= 60);

  const commerciauxMap = new Map<string, { owner: string; gagnees: number; montant: number }>();
  for (const opp of data.opportunities.filter((o) => o.stage === 'gagne' && dansPeriode(o.updatedAt || o.createdAt, from, to))) {
    const owner = opp.owner || 'Sans responsable';
    const actuel = commerciauxMap.get(owner) ?? { owner, gagnees: 0, montant: 0 };
    actuel.gagnees += 1; actuel.montant += opp.amount ?? 0;
    commerciauxMap.set(owner, actuel);
  }

  // Série temporelle du CA : par jour si <= 62 jours, sinon par mois.
  const jours = Math.round((fin - debut) / 86_400_000) + 1;
  const serieMap = new Map<string, number>();
  const cleBucket = (d: string) => (jours <= 62 ? d : d.slice(0, 7));
  // Buckets complets sur toute la période (zéros inclus) : le graphique garde
  // son échelle temporelle et la comparaison période précédente s'aligne par index.
  {
    const curseur = new Date(debut);
    let garde = 0;
    while (curseur.getTime() <= fin && garde < 400) {
      const iso = curseur.toISOString().slice(0, 10);
      const cle = cleBucket(iso);
      if (!serieMap.has(cle)) serieMap.set(cle, 0);
      if (jours <= 62) curseur.setUTCDate(curseur.getUTCDate() + 1);
      else curseur.setUTCMonth(curseur.getUTCMonth() + 1, 1);
      garde += 1;
    }
  }
  for (const f of factures) {
    const d = dateOnly(f.issuedAt);
    const cle = cleBucket(d);
    serieMap.set(cle, (serieMap.get(cle) ?? 0) + computeTotals(f.lines).total);
  }
  const serie = [...serieMap.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([label, valeur]) => ({ label, valeur }));

  const vues = data.receivables.map((r) => computeReceivableView(r, data.payments));
  const enRetard = vues.filter((v) => v.balance > 0 && v.daysOverdue > 0);

  return {
    devise, from, to,
    chiffreAffaires: Math.round(chiffreAffaires * 100) / 100,
    encaissements: Math.round(encaissements * 100) / 100,
    depensesPayees: Math.round(depensesPayees * 100) / 100,
    marge,
    topProduits: [...produitsMap.values()].sort((a, b) => b.revenu - a.revenu).slice(0, 8),
    produitsEnBaisse,
    topClients: [...clientsMap.values()].map((c) => ({ nom: c.nom, chiffreAffaires: c.ca })).sort((a, b) => b.chiffreAffaires - a.chiffreAffaires).slice(0, 8),
    clientsInactifs,
    commerciaux: [...commerciauxMap.values()].sort((a, b) => b.montant - a.montant),
    serie,
    facturesEnRetard: enRetard.length,
    montantEnRetard: Math.round(enRetard.reduce((s, v) => s + v.balance, 0) * 100) / 100,
    derniereMaj: nowIso,
  };
}

/* ------------------------------------------------------------------ */
/* Documents commerciaux : historique et partages                      */
/* ------------------------------------------------------------------ */

export type TypeEvenementDocument =
  | 'cree' | 'modifie' | 'emis' | 'envoye' | 'lien_partage' | 'consulte'
  | 'accepte' | 'refuse' | 'paiement' | 'converti' | 'statut' | 'relance';

export interface EvenementDocument {
  id: string;
  documentKind: 'devis' | 'facture' | 'commande';
  documentId: string;
  documentNumber: string;
  type: TypeEvenementDocument;
  detail: string;
  date: string;
  auteur: string;
}

const TYPES_EVENEMENT_DOCUMENT: readonly TypeEvenementDocument[] = [
  'cree', 'modifie', 'emis', 'envoye', 'lien_partage', 'consulte',
  'accepte', 'refuse', 'paiement', 'converti', 'statut', 'relance',
];

export const LIBELLES_EVENEMENT_DOCUMENT: Record<TypeEvenementDocument, string> = {
  cree: 'Créé', modifie: 'Modifié', emis: 'Émis', envoye: 'Marqué envoyé',
  lien_partage: 'Lien de partage créé', consulte: 'Consulté par le client',
  accepte: 'Accepté', refuse: 'Refusé', paiement: 'Paiement enregistré',
  converti: 'Converti', statut: 'Statut mis à jour', relance: 'Relance préparée',
};

export function evenementDocumentFromRecord(r: { id: string; data: Record<string, unknown> }): EvenementDocument {
  const d = r.data ?? {};
  return {
    id: r.id,
    documentKind: oneOf<EvenementDocument['documentKind']>(d.documentKind, ['devis', 'facture', 'commande'], 'devis'),
    documentId: str(d.documentId, 80),
    documentNumber: str(d.documentNumber, 60),
    type: oneOf<TypeEvenementDocument>(d.type, TYPES_EVENEMENT_DOCUMENT, 'statut'),
    detail: str(d.detail, 3000),
    date: str(d.date, 40),
    auteur: str(d.auteur, 120),
  };
}

export function evenementDocumentToData(e: Omit<EvenementDocument, 'id'>): Record<string, unknown> {
  return {
    documentKind: e.documentKind, documentId: e.documentId, documentNumber: e.documentNumber,
    type: e.type, detail: e.detail, date: e.date, auteur: e.auteur,
  };
}

/**
 * Enregistrement de partage côté vendeur (miroir). Le mode « securise »
 * repose sur la migration `bg_document_shares` (RPC) : ses statistiques de
 * consultation sont réelles. Le mode « fragment » est l'ancien lien stateless :
 * il est journalisé mais ne prouve AUCUNE consultation.
 */
export interface EnregistrementPartage {
  id: string;
  documentKind: 'devis' | 'facture' | 'commande';
  documentId: string;
  documentNumber: string;
  mode: 'securise' | 'fragment';
  /** Identifiant du partage sécurisé côté serveur (mode securise uniquement). */
  shareId: string;
  creeLe: string;
  vues: number | null;
  premierApercuLe: string;
  dernierApercuLe: string;
  reponse: 'accepte' | 'refuse' | '';
  reponduLe: string;
}

export function partageFromRecord(r: { id: string; data: Record<string, unknown> }): EnregistrementPartage {
  const d = r.data ?? {};
  return {
    id: r.id,
    documentKind: oneOf<EnregistrementPartage['documentKind']>(d.documentKind, ['devis', 'facture', 'commande'], 'devis'),
    documentId: str(d.documentId, 80),
    documentNumber: str(d.documentNumber, 60),
    mode: oneOf<EnregistrementPartage['mode']>(d.mode, ['securise', 'fragment'], 'fragment'),
    shareId: str(d.shareId, 80),
    creeLe: str(d.creeLe, 40),
    vues: numOrNull(d.vues),
    premierApercuLe: str(d.premierApercuLe, 40),
    dernierApercuLe: str(d.dernierApercuLe, 40),
    reponse: oneOf<EnregistrementPartage['reponse']>(d.reponse, ['accepte', 'refuse', ''], ''),
    reponduLe: str(d.reponduLe, 40),
  };
}

export function partageToData(p: Omit<EnregistrementPartage, 'id'>): Record<string, unknown> {
  return {
    documentKind: p.documentKind, documentId: p.documentId, documentNumber: p.documentNumber,
    mode: p.mode, shareId: p.shareId, creeLe: p.creeLe, vues: p.vues,
    premierApercuLe: p.premierApercuLe, dernierApercuLe: p.dernierApercuLe,
    reponse: p.reponse, reponduLe: p.reponduLe,
  };
}

export function evenementsPourDocument(
  evenements: readonly EvenementDocument[],
  documentKind: EvenementDocument['documentKind'],
  documentId: string,
): EvenementDocument[] {
  return evenements
    .filter((e) => e.documentKind === documentKind && e.documentId === documentId)
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
}

export function partagesPourDocument(
  partages: readonly EnregistrementPartage[],
  documentKind: EnregistrementPartage['documentKind'],
  documentId: string,
): EnregistrementPartage[] {
  return partages
    .filter((p) => p.documentKind === documentKind && p.documentId === documentId)
    .sort((a, b) => (b.creeLe || '').localeCompare(a.creeLe || ''));
}

/* ------------------------------------------------------------------ */
/* Suivi des devis envoyés sans réponse                               */
/* ------------------------------------------------------------------ */

/**
 * Seuil (en jours) au-delà duquel un devis envoyé sans réponse est proposé
 * en relance prioritaire. En dessous, il reste simplement « en attente ».
 */
export const SEUIL_RELANCE_DEVIS_JOURS = 3;

export type CategorieSuiviDevis =
  | 'brouillon' | 'en_attente' | 'a_relancer' | 'accepte' | 'refuse' | 'expire';

export const LIBELLES_SUIVI_DEVIS: Record<Exclude<CategorieSuiviDevis, 'brouillon'>, string> = {
  en_attente: 'En attente de réponse',
  a_relancer: 'À relancer',
  accepte: 'Accepté',
  refuse: 'Refusé',
  expire: 'Expiré',
};

/**
 * Jours écoulés depuis le marquage « envoyé » du devis. La date de référence
 * est `updatedAt` (le marquage envoyé le met à jour), repli sur `issuedAt`.
 * C'est une mesure d'ancienneté du statut, jamais une preuve de consultation.
 */
export function joursSansReponseDevis(quote: Quote, today = todayIso()): number | null {
  const base = dateOnly(quote.updatedAt) || dateOnly(quote.issuedAt);
  if (!base) return null;
  const jours = daysBetween(base, today);
  return jours === null ? null : Math.max(0, jours);
}

/**
 * Catégorie de suivi d'un devis, déduite de SON statut réel et de sa date de
 * validité uniquement. Un devis converti a nécessairement été accepté avant
 * conversion : il est rangé avec les acceptés. L'expiration reprend la règle
 * du modèle ventes (`quoteIsExpired` : envoyé et date de validité dépassée).
 */
export function categorieSuiviDevis(quote: Quote, today = todayIso()): CategorieSuiviDevis {
  if (quote.status === 'brouillon') return 'brouillon';
  if (quote.status === 'expire' || quoteIsExpired(quote, today)) return 'expire';
  if (quote.status === 'accepte' || quote.status === 'converti') return 'accepte';
  if (quote.status === 'refuse') return 'refuse';
  const jours = joursSansReponseDevis(quote, today) ?? 0;
  return jours >= SEUIL_RELANCE_DEVIS_JOURS ? 'a_relancer' : 'en_attente';
}

export interface LigneSuiviDevis {
  quote: Quote;
  /** Total TTC du devis, calculé depuis ses lignes réelles. */
  total: number;
  joursSansReponse: number | null;
  categorie: CategorieSuiviDevis;
}

/**
 * Lignes du panneau de suivi : tous les devis, brouillons inclus (le panneau
 * les écarte de l'affichage suivi mais peut les compter honnêtement), triés
 * pour la relance : à relancer d'abord (plus anciens en tête), puis en
 * attente, expirés, acceptés, refusés, brouillons.
 */
export function lignesSuiviDevis(quotes: readonly Quote[], today = todayIso()): LigneSuiviDevis[] {
  const ordre: Record<CategorieSuiviDevis, number> = {
    a_relancer: 0, en_attente: 1, expire: 2, accepte: 3, refuse: 4, brouillon: 5,
  };
  return quotes
    .map((quote) => ({
      quote,
      total: computeTotals(quote.lines).total,
      joursSansReponse: joursSansReponseDevis(quote, today),
      categorie: categorieSuiviDevis(quote, today),
    }))
    .sort((a, b) =>
      ordre[a.categorie] - ordre[b.categorie]
      || (b.joursSansReponse ?? -1) - (a.joursSansReponse ?? -1)
      || (b.quote.updatedAt || '').localeCompare(a.quote.updatedAt || ''));
}

/**
 * Consultation RÉELLE : seulement un partage sécurisé avec premier aperçu
 * horodaté côté serveur. Un lien fragment ne produit jamais ce statut.
 */
export function consultationReelle(
  partages: readonly EnregistrementPartage[],
  documentKind: EnregistrementPartage['documentKind'],
  documentId: string,
): { consulte: boolean; dernierApercuLe: string; vues: number } {
  const securises = partagesPourDocument(partages, documentKind, documentId)
    .filter((p) => p.mode === 'securise' && p.premierApercuLe);
  if (!securises.length) return { consulte: false, dernierApercuLe: '', vues: 0 };
  return {
    consulte: true,
    dernierApercuLe: securises.map((p) => p.dernierApercuLe || p.premierApercuLe).sort().pop() ?? '',
    vues: securises.reduce((s, p) => s + (p.vues ?? 0), 0),
  };
}

/* ------------------------------------------------------------------ */
/* Modèles de messages commerciaux personnalisés                       */
/* ------------------------------------------------------------------ */

export function modeleMessageFromRecord(r: { id: string; data: Record<string, unknown> }): ModelePersonnalise {
  const d = r.data ?? {};
  return {
    id: r.id,
    scenario: oneOf<ScenarioMessage>(d.scenario, SCENARIOS_MESSAGE.map((s) => s.value), 'premier_contact'),
    canal: oneOf<CanalMessage>(d.canal, CANAUX_MESSAGE.map((c) => c.value), 'whatsapp'),
    nom: str(d.nom, 120),
    objet: str(d.objet, 200),
    texte: str(d.texte, 4000),
    updatedAt: str(d.updatedAt, 40),
  };
}

export function modeleMessageToData(m: Omit<ModelePersonnalise, 'id'>): Record<string, unknown> {
  return {
    scenario: m.scenario, canal: m.canal, nom: m.nom, objet: m.objet,
    texte: m.texte, updatedAt: m.updatedAt,
  };
}

export function periodePreset(preset: '7j' | '30j' | '90j' | '12m', today = todayIso()): { from: string; to: string } {
  const to = dateOnly(today) || todayIso();
  const fin = new Date(`${to}T00:00:00Z`);
  const debut = new Date(fin);
  if (preset === '12m') debut.setUTCMonth(debut.getUTCMonth() - 11, 1);
  else debut.setUTCDate(debut.getUTCDate() - ({ '7j': 6, '30j': 29, '90j': 89 }[preset]));
  return { from: debut.toISOString().slice(0, 10), to };
}
