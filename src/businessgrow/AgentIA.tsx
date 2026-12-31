/**
 * Business Grow 2 — Espace A : Agent IA.
 *
 * Interface conversationnelle dédiée (référence : capture du 28 déc. 2026 —
 * fond sombre, conversations à gauche, fil central, saisie arrondie en bas).
 * L'agent lit les données de l'entreprise via le socle existant et prépare
 * des actions métier confirmables ; l'exécution passe par `construireFiche`
 * (aucun outil financier n'écrit depuis l'agent).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUp, Check, FileText, Film, ImagePlus, Loader2, MessageSquarePlus, Mic, Paperclip, RefreshCw, Sparkles, Square, Trash2, X } from 'lucide-react';
import { businessGrowApi, type BusinessConversation, type BusinessMessage, type BusinessToolExecution } from '../business/api';
import { extraireTexteDocument, type DocumentJoint } from './documentsJointes';
import { AssistantVideoStudio } from './AssistantVideo';
import { OUTILS_ACCEPTATION_SEULE, OUTILS_FICHE } from '../business/agent/executer';
import { executerPropositionOutil } from '../business/agent/execution';
import { lireJournal } from '../business/agent/journalApi';
import type { EntreeJournal } from '../business/agent/socle/journal';
import type { NomOutil } from '../business/agent/socle/outils';
import { analyserQuestion, type DonneesAgent } from '../business/agent/moteurLocal';
import { btnGhost } from './ui';
import { HelpHint } from '../components/HelpHint';
import { createStudioContentRequest, listStudioContentRequests, promptForContentRequest, updateStudioContentRequest, type StudioContentRequest } from '../studio/runtime/contentRequests';
import {
  isTerminalRuntimeStatus, listRuntimeJobs, loadRuntimeModel, loadRuntimeModels, newRuntimeRequestKey,
  readRuntimeJob, requestRuntimeQuote, runtimeOutputUrl, runtimeOutputsOf, startRuntimeJob,
} from '../studio/runtime/client';
import { runtimeInitialValues, runtimeInputSchema, runtimeMissing, runtimeParams } from '../studio/runtime/schema';
import { appelerEdgeConnect } from './Connect';
import { CONNECT_CATEGORIES, connectionFromRecord, texteClientSansNomFournisseur } from '../connect/model';
import { useRecords } from '../business/records/useRecords';
import { buildStudioLocationStateFromBrief } from '../contracts/business-grow';
import { CRM_CATEGORIES } from '../business/records/useRecords';
import type { BGCharge } from './data';
import { todayIso } from '../business/crm/model';
import { BG2_CATEGORIES, normaliserTelephone } from './model';
import { cn } from '../components/ui';
import { dateFr } from './ui';

interface Proposition {
  id: string;
  outil: string;
  resume: string;
  arguments: Record<string, unknown>;
  statut: 'en_attente' | 'executee' | 'acceptee' | 'rejetee' | 'echouee';
  message?: string;
}


/** Opérations des fonctions Business Grow 2 que l'agent peut préparer puis exécuter après confirmation. */
function argStr(a: Record<string, unknown>, ...cles: string[]): string {
  for (const cle of cles) { const v = a[cle]; if (typeof v === 'string' && v.trim()) return v.trim(); }
  return '';
}
function argNum(a: Record<string, unknown>, ...cles: string[]): number | null {
  for (const cle of cles) { const v = a[cle]; const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v.replace(',', '.')) : NaN; if (Number.isFinite(n)) return n; }
  return null;
}
interface FicheBg2 { categorie: string; data: Record<string, unknown>; message: string }
const HANDLERS_BG2: Record<string, (a: Record<string, unknown>) => FicheBg2> = {
  capturer_demande: (a) => ({ categorie: BG2_CATEGORIES.demandes, message: "Demande capturée dans Répondre d'abord.", data: {
    nom: argStr(a, 'nom', 'client', 'nomClient'), telephone: normaliserTelephone(argStr(a, 'telephone', 'tel', 'phone')), canal: argStr(a, 'canal') || 'Agent IA', piecesJointes: [],
    message: argStr(a, 'message', 'motif', 'description'), statut: 'en_traitement', resultat: '',
    creeLe: new Date().toISOString(), reponduLe: '', contactId: argStr(a, 'contactId') } }),
  creer_demande: (a) => HANDLERS_BG2.capturer_demande(a),
  planifier_rendez_vous: (a) => ({ categorie: BG2_CATEGORIES.rendezVous, message: 'Rendez-vous planifié.', data: {
    contactId: argStr(a, 'contactId', 'clientId'), nom: argStr(a, 'nom', 'client'), date: argStr(a, 'date', 'jour') || todayIso(),
    heure: argStr(a, 'heure'), motif: argStr(a, 'motif', 'objet'), statut: 'prevu', rappeleLe: '' } }),
  creer_rendez_vous: (a) => HANDLERS_BG2.planifier_rendez_vous(a),
  planifier_visite: (a) => ({ categorie: BG2_CATEGORIES.visites, message: 'Visite ajoutée à la tournée commerciale.', data: {
    jour: argStr(a, 'jour', 'date') || todayIso(), contactId: argStr(a, 'contactId'), nom: argStr(a, 'nom', 'client'),
    zone: argStr(a, 'zone'), repere: argStr(a, 'repere', 'adresse'), ville: argStr(a, 'ville'), statut: 'planifiee',
    commandeRef: argStr(a, 'commandeRef'), encaissement: argNum(a, 'encaissement'), note: argStr(a, 'note') } }),
  ajouter_visite_tournee: (a) => HANDLERS_BG2.planifier_visite(a),
  enregistrer_production: (a) => ({ categorie: BG2_CATEGORIES.production, message: 'Journée de production enregistrée.', data: {
    date: argStr(a, 'date') || todayIso(), mode: argStr(a, 'mode') === 'cuisine' ? 'cuisine' : 'atelier',
    produit: argStr(a, 'produit', 'nom'), fabriquee: argNum(a, 'fabriquee', 'quantite') ?? 0,
    pertes: argNum(a, 'pertes') ?? 0, motifPertes: argStr(a, 'motifPertes', 'motif'), note: '' } }),
  archiver_preuve: (a) => ({ categorie: BG2_CATEGORIES.preuves, message: 'Preuve archivée dans le coffre-fort.', data: {
    type: argStr(a, 'type') || 'document', reference: argStr(a, 'reference'), montant: argNum(a, 'montant'),
    devise: argStr(a, 'devise') || 'XOF', expediteur: argStr(a, 'expediteur'), destinataire: argStr(a, 'destinataire'),
    description: argStr(a, 'description'), datePreuve: argStr(a, 'datePreuve', 'date') || todayIso(), creeLe: new Date().toISOString() } }),
  enregistrer_preuve: (a) => HANDLERS_BG2.archiver_preuve(a),
  cloturer_caisse: (a) => ({ categorie: BG2_CATEGORIES.clotures, message: 'Clôture de caisse enregistrée.', data: {
    date: argStr(a, 'date') || todayIso(), employe: argStr(a, 'employe', 'caissier'), attendu: argNum(a, 'attendu'),
    declare: argNum(a, 'declare', 'declaree'), devise: argStr(a, 'devise') || 'XOF', note: argStr(a, 'note'), creeLe: new Date().toISOString() } }),
  enregistrer_cloture: (a) => HANDLERS_BG2.cloturer_caisse(a),
  enregistrer_trajet: (a) => ({ categorie: BG2_CATEGORIES.carnet, message: 'Trajet enregistré au carnet véhicule.', data: {
    vehicule: argStr(a, 'vehicule'), conducteur: argStr(a, 'conducteur'), date: argStr(a, 'date') || todayIso(),
    kmDepart: argNum(a, 'kmDepart'), kmArrivee: argNum(a, 'kmArrivee'), carburantLitres: argNum(a, 'carburantLitres', 'litres', 'carburant'),
    carburantCout: argNum(a, 'carburantCout', 'cout'), motif: argStr(a, 'motif'), note: '' } }),
  // Préparation uniquement : l'agent ne publie JAMAIS. Le brouillon est
  // relisé et confirmé par l'utilisateur dans Connect → Réseaux sociaux.
  preparer_publication_sociale: (a) => ({ categorie: BG2_CATEGORIES.socialPosts, message: 'Publication préparée en brouillon : confirmez l’envoi dans SORAHNEX Connect → Réseaux sociaux.', data: {
    texte: argStr(a, 'texte', 'contenu', 'message'), plateformes: argStr(a, 'plateformes', 'reseaux'),
    dateSouhaitee: argStr(a, 'date', 'dateSouhaitee'), mediaUrl: argStr(a, 'mediaUrl', 'media', 'lien'),
    statut: 'brouillon', status: 'brouillon', source: 'agent', creeLe: new Date().toISOString() } }),
  enregistrer_observation_veille: (a) => {
    const kinds = ['produit', 'publicite', 'contenu', 'tendance'];
    const kind = argStr(a, 'kind', 'type');
    return { categorie: BG2_CATEGORIES.signaux, message: 'Observation enregistrée dans la veille concurrentielle.', data: {
      competitorId: argStr(a, 'competitorId', 'concurrentId'), title: argStr(a, 'titre', 'title'),
      kind: kinds.includes(kind) ? kind : 'produit', platform: 'Agent IA', url: '',
      metricLabel: 'Prix relevé', metricValue: argNum(a, 'metricValue', 'montant', 'prix'),
      observedAt: argStr(a, 'date', 'observedAt') || todayIso(),
      notes: 'Observation préparée par l’agent, confirmée par l’utilisateur.', source: 'manuel',
      updatedAt: new Date().toISOString() } };
  },
  noter_parrainage: (a) => ({ categorie: BG2_CATEGORIES.parrainages, message: 'Parrainage enregistré.', data: {
    prescripteurId: argStr(a, 'prescripteurId'), prescripteurNom: argStr(a, 'prescripteur', 'prescripteurNom'),
    filleulId: argStr(a, 'filleulId'), filleulNom: argStr(a, 'filleul', 'filleulNom'), statut: 'nouveau',
    montant: argNum(a, 'montant'), devise: argStr(a, 'devise') || 'XOF', date: argStr(a, 'date') || todayIso() } }),
};

/**
 * Dépose le brouillon préparé par l'agent dans le compositeur Connect
 * (même clé `localStorage` que le handoff Studio) : à l'ouverture de
 * Connect → Réseaux sociaux, le texte (et le média HTTPS éventuel) est
 * prérempli et l'utilisateur confirme — l'agent n'envoie jamais rien.
 * Le brouillon reste aussi dans le sélecteur de brouillons du panneau.
 */
function deposerBrouillonCompositeur(data: Record<string, unknown>): void {
  try {
    const texte = typeof data.texte === 'string' ? data.texte : '';
    const mediaUrl = typeof data.mediaUrl === 'string' && data.mediaUrl ? data.mediaUrl : undefined;
    localStorage.setItem('sorahnex.socialDraft', JSON.stringify({
      texte: texte.slice(0, 5000), mediaUrl, source: 'agent', at: Date.now(),
    }));
  } catch { /* stockage indisponible : le brouillon reste accessible dans le panneau */ }
}

/**
 * Outils que l'Edge déployé accepte dans le journal (`NOMS_OUTILS_AGENT`).
 * Les outils bg2_* n'y figurent pas encore côté serveur : pour eux, le
 * journal garde résumé + catégorie + enregistrement écrit — trace complète,
 * sans envoyer un nom d'outil que le serveur rejetterait (400).
 */
const OUTILS_JOURNAL_CONNUS: ReadonlySet<string> = new Set<string>([...OUTILS_FICHE, ...OUTILS_ACCEPTATION_SEULE]);

interface Journalisation {
  outil?: string; statut: string; resume: string;
  enregistrementId?: string; categorie?: string; source: string;
}

/**
 * Journal best-effort : ne fait jamais échouer l'action déjà réalisée.
 * L'Edge exige `enregistrementId` pour un statut « executee » et refuse tout
 * statut hors enum (proposee/validee/refusee/executee/echouee/annulee) —
 * les valeurs sont donc construites ici, jamais recopiées de l'UI.
 */
async function journaliser(workspaceId: string, e: Journalisation): Promise<void> {
  try {
    await businessGrowApi.appendAgentJournal(workspaceId, {
      ...(e.outil && OUTILS_JOURNAL_CONNUS.has(e.outil) ? { outil: e.outil } : {}),
      statut: e.statut, resume: e.resume, source: e.source,
      ...(e.enregistrementId ? { enregistrementId: e.enregistrementId } : {}),
      ...(e.categorie ? { categorie: e.categorie } : {}),
    });
  } catch { /* journal best-effort : jamais bloquant */ }
}

const LIBELLES_STATUT_JOURNAL: Record<string, string> = {
  executee: 'Exécutée', validee: 'Validée', refusee: 'Refusée',
  proposee: 'Proposée', echouee: 'Échouée', annulee: 'Annulée',
};

const OPS_RAPIDES: Array<{
  cle: string; label: string; outil: keyof typeof HANDLERS_BG2 | 'analyser_reseaux_sociaux';
  champs: Array<{ cle: string; label: string; type?: string; requis?: boolean }>;
}> = [
  { cle: 'demande', label: 'Capturer une demande entrante', outil: 'capturer_demande', champs: [
    { cle: 'nom', label: 'Nom du client', requis: true }, { cle: 'telephone', label: 'Téléphone / WhatsApp' }, { cle: 'canal', label: 'Canal' }, { cle: 'message', label: "Ce qu'il demande" }] },
  { cle: 'rdv', label: 'Planifier un rendez-vous', outil: 'planifier_rendez_vous', champs: [
    { cle: 'nom', label: 'Client', requis: true }, { cle: 'date', label: 'Date', type: 'date' }, { cle: 'heure', label: 'Heure', type: 'time' }, { cle: 'motif', label: 'Motif' }] },
  { cle: 'production', label: 'Enregistrer la production du jour', outil: 'enregistrer_production', champs: [
    { cle: 'produit', label: 'Produit fabriqué', requis: true }, { cle: 'fabriquee', label: 'Quantité fabriquée' }, { cle: 'pertes', label: 'Pertes / invendus' }, { cle: 'motifPertes', label: 'Motif des pertes' }] },
  { cle: 'preuve', label: 'Archiver une preuve', outil: 'archiver_preuve', champs: [
    { cle: 'reference', label: 'Référence (transaction, reçu)', requis: true }, { cle: 'montant', label: 'Montant' }, { cle: 'expediteur', label: 'Expéditeur (qui a payé)' }, { cle: 'destinataire', label: 'Destinataire (qui a reçu)' }] },
  { cle: 'publication', label: 'Préparer une publication sociale', outil: 'preparer_publication_sociale', champs: [
    { cle: 'texte', label: 'Texte de la publication', requis: true }, { cle: 'plateformes', label: 'Réseaux souhaités (ex. Instagram, TikTok)' }, { cle: 'date', label: 'Date souhaitée', type: 'date' }, { cle: 'mediaUrl', label: 'Lien du média (optionnel)' }] },
  { cle: 'analyse-sociale', label: 'Analyser mes réseaux sociaux (lecture seule)', outil: 'analyser_reseaux_sociaux', champs: [] },
  { cle: 'cloture', label: 'Clôturer la caisse du jour', outil: 'cloturer_caisse', champs: [
    { cle: 'employe', label: 'Employé de caisse', requis: true }, { cle: 'attendu', label: 'Attendu (théorique)' }, { cle: 'declare', label: 'Déclaré (compté)' }] },
];

function OperationsRapides({ workspaceId, apresAction }: { workspaceId: string; apresAction?: () => void }) {
  const [choix, setChoix] = useState(OPS_RAPIDES[0].cle);
  const [valeurs, setValeurs] = useState<Record<string, string>>({});
  const [retour, setRetour] = useState('');
  const [enCours, setEnCours] = useState(false);
  const op = OPS_RAPIDES.find((o) => o.cle === choix) ?? OPS_RAPIDES[0];

  const executer = async () => {
    setEnCours(true); setRetour('');
    try {
      if (op.outil === 'analyser_reseaux_sociaux') {
        // Lecture seule (Phase 4) : aucun enregistrement créé, aucune
        // publication envoyée — l'agent résume vos publications sociales
        // enregistrées (brouillons préparés + publications liées via le
        // miroir SORAHNEX), jamais de métriques inventées.
        const liste = await businessGrowApi.listModuleRecords(BG2_CATEGORIES.socialPosts, workspaceId);
        const lignes = (liste.records ?? []) as Array<{ data?: Record<string, unknown> }>;
        const statuts = new Map<string, number>();
        let avecMedia = 0;
        for (const l of lignes) {
          const d = (l.data ?? {}) as Record<string, unknown>;
          const st = String(d.statut ?? d.status ?? 'brouillon');
          statuts.set(st, (statuts.get(st) ?? 0) + 1);
          if (d.mediaUrl) avecMedia++;
        }
        const detail = [...statuts.entries()].map(([s, n]) => `${s} : ${n}`).join(', ') || 'aucun';
        setRetour(lignes.length === 0
          ? 'Aucune publication sociale enregistrée pour le moment. Préparez un brouillon avec « Préparer une publication sociale », puis les publications liées apparaîtront ici et en section D de Connect → Réseaux sociaux.'
          : `Analyse de vos enregistrements réseaux sociaux : ${lignes.length} publication(s) au total (${detail}), dont ${avecMedia} avec média. Détail par compte et métriques des plateformes : Connect → Réseaux sociaux (section D). L’agent ne publie jamais : chaque envoi reste confirmé par vous.`);
        await journaliser(workspaceId, { statut: 'validee', resume: 'Analyse réseaux sociaux (lecture seule)', source: 'operations-rapides-agent' });
        apresAction?.();
        return;
      }
      const fiche = HANDLERS_BG2[op.outil](valeurs);
      const cree = await businessGrowApi.createModuleRecord(fiche.categorie, fiche.data, null, workspaceId);
      if (op.outil === 'preparer_publication_sociale') deposerBrouillonCompositeur(fiche.data);
      await journaliser(workspaceId, { statut: 'executee', enregistrementId: cree.recordId, resume: op.label, categorie: fiche.categorie, source: 'operations-rapides-agent' });
      setRetour(fiche.message);
      setValeurs({});
      apresAction?.();
    } catch (e) {
      setRetour(e instanceof Error ? e.message : "Échec de l'opération.");
    } finally { setEnCours(false); }
  };

  const inputCls = 'w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-white placeholder:text-slate-500 outline-none focus:border-cyan-400/60';
  return (
    <details className="mb-3 rounded-2xl border border-white/10 bg-white/[0.02]">
      <summary className="cursor-pointer px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-slate-300">
        Opérations rapides dans vos fonctions — l'agent exécute, vous gardez la main
      </summary>
      <div className="space-y-3 px-4 pb-4">
        <select className={inputCls} value={choix} onChange={(e) => { setChoix(e.target.value); setValeurs({}); setRetour(''); }} aria-label="Type d'opération">
          {OPS_RAPIDES.map((o) => <option key={o.cle} value={o.cle}>{o.label}</option>)}
        </select>
        <div className="grid gap-2 sm:grid-cols-2">
          {op.champs.map((champ) => (
            <label key={champ.cle} className="block">
              <span className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-slate-400">{champ.label}{champ.requis ? ' *' : ''}</span>
              <input type={champ.type ?? 'text'} required={champ.requis} className={inputCls}
                value={valeurs[champ.cle] ?? ''} onChange={(e) => setValeurs({ ...valeurs, [champ.cle]: e.target.value })} />
            </label>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" disabled={enCours} onClick={() => void executer()}
            className="inline-flex items-center gap-2 rounded-xl bg-cyan-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:opacity-50">
            {enCours ? 'Exécution…' : 'Exécuter maintenant'}
          </button>
          {retour && <span className="text-xs font-medium text-emerald-300">{retour}</span>}
        </div>
      </div>
    </details>
  );
}

const COMMANDES_RAPIDES = [
  'Analyse mes ventes de cette semaine.',
  'Quels clients dois-je relancer aujourd\'hui ?',
  'Pourquoi ma trésorerie diminue-t-elle ?',
  'Identifie les produits qui me font perdre de l\'argent.',
  'Prépare mon programme commercial de demain.',
  'Quels sont les trois problèmes les plus urgents de mon entreprise ?',
  'Prépare une relance pour mes clients qui n\'ont pas payé.',
  'Analyse mes marges et les ventes à perte.',
  'Quels produits risquent une rupture de stock ?',
  'Quelles échéances et obligations sont en retard ?',
  'Que disent mes observations sur mes concurrents ?',
  'Quels clients risquent de devenir inactifs ?',
  'Prépare une vidéo Studio pour mon produit le plus vendu.',
  'Prépare un rapport de situation.',
];

export function libelleStatutDemandeStudio(status: string): string {
  switch (status) {
    case 'submitted': return 'Envoyée à Studio';
    case 'accepted': return 'Acceptée par Studio';
    case 'in_progress': return 'Génération en cours dans Studio';
    case 'completed': return 'Vidéo terminée dans Studio';
    case 'cancelled': return 'Annulée';
    default: return status;
  }
}

/** Premier média exploitable d'une demande terminée ; jamais d'URL inventée. */
export function mediaDepuisDemande(demande: StudioContentRequest): { url: string; nom: string } {
  const sorties = Array.isArray(demande.linked_outputs) ? demande.linked_outputs : [];
  for (const sortie of sorties) {
    if (sortie && typeof sortie === 'object') {
      const r = sortie as Record<string, unknown>;
      const url = [r.url, r.file_url, r.mediaUrl, r.signedUrl, r.publicUrl]
        .find((v) => typeof v === 'string' && v.trim().length > 0);
      if (url) return { url: String(url), nom: String(r.name ?? r.file_name ?? r.filename ?? r.id ?? 'vidéo Studio') };
    }
  }
  const premierFichier = demande.linked_file_ids?.[0];
  return { url: '', nom: premierFichier ? `fichier Studio ${premierFichier}` : '' };
}

function texteCampagneDepuisBrief(brief: Record<string, unknown>): string {
  const parties = [brief.hook, brief.angle, brief.cta]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim());
  return parties.join('\n');
}

/**
 * Suivi des demandes vidéo Studio depuis Business Grow : statuts réels lus
 * par RPC, et pour les créations terminées, rattachement à un brouillon de
 * campagne (bg2_social_posts, relu dans Connect) ou à un modèle de message.
 * Aucune génération n'est lancée depuis ce panneau.
 */
function SuiviStudio({ workspaceId, apresAction, cleRechargement = 0 }: { workspaceId: string | null; apresAction: () => void; cleRechargement?: number }) {
  const navigate = useNavigate();
  const [demandes, setDemandes] = useState<StudioContentRequest[]>([]);
  const [chargement, setChargement] = useState(false);
  const [erreur, setErreur] = useState('');
  const [message, setMessage] = useState('');

  const recharger = useCallback(async () => {
    setChargement(true);
    try {
      setDemandes(await listStudioContentRequests(20));
    } catch {
      setErreur('Suivi Studio indisponible pour le moment (connexion).');
    } finally { setChargement(false); }
  }, []);
  useEffect(() => { void recharger(); }, [recharger, cleRechargement]);

  const preparerCampagne = async (demande: StudioContentRequest) => {
    if (!workspaceId) return;
    setErreur(''); setMessage('');
    const brief = (demande.brief ?? {}) as Record<string, unknown>;
    const media = mediaDepuisDemande(demande);
    const texte = texteCampagneDepuisBrief(brief) || String(brief.summary ?? '') || 'Vidéo Studio terminée';
    try {
      const cree = await businessGrowApi.createModuleRecord(BG2_CATEGORIES.socialPosts, {
        texte, plateformes: '', dateSouhaitee: '', mediaUrl: media.url,
        statut: 'brouillon', status: 'brouillon', source: 'studio-handoff',
        creeLe: new Date().toISOString(),
        note: `Création Studio récupérée (demande ${demande.id.slice(0, 8)}${media.nom ? `, ${media.nom}` : ''}). Relisez et confirmez l’envoi dans Connect.`,
      }, null, workspaceId);
      await journaliser(workspaceId, {
        outil: 'preparer_publication_sociale', resume: `Campagne préparée depuis la vidéo Studio « ${String(brief.product ?? 'terminée')} »`,
        source: 'suivi-studio', statut: 'executee', enregistrementId: cree.recordId, categorie: BG2_CATEGORIES.socialPosts,
      });
      apresAction();
      setMessage('Brouillon de campagne créé avec la vidéo Studio : relisez-le dans SORAHNEX Connect → Réseaux sociaux avant tout envoi.');
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Création du brouillon de campagne impossible.');
    }
  };

  if (!chargement && !demandes.length && !erreur) {
    return (
      <p className="pb-2 text-center text-[11px] text-slate-600">
        Aucune demande vidéo Studio pour le moment — ouvrez « Créer une vidéo Studio » ci-dessus (brief, coût réel en crédits, confirmation explicite), ou demandez-moi : « Prépare une vidéo Studio pour mon produit le plus vendu ».
      </p>
    );
  }

  return (
    <div className="mb-2 rounded-2xl border border-white/[0.08] bg-white/[0.02] px-3.5 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          <Film size={13} className="text-cyan-300" /> Vidéos Studio — suivi des demandes
        </p>
        <button type="button" className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-cyan-300"
          onClick={() => void recharger()} disabled={chargement}>
          <RefreshCw size={12} className={chargement ? 'animate-spin' : ''} /> Actualiser
        </button>
      </div>
      {erreur && <p className="mt-1.5 text-xs text-rose-300">{erreur}</p>}
      {message && <p className="mt-1.5 text-xs text-emerald-300">{message}</p>}
      <ul className="mt-2 space-y-2">
        {demandes.map((d) => {
          const brief = (d.brief ?? {}) as Record<string, unknown>;
          const produit = typeof brief.product === 'string' && brief.product.trim() ? brief.product : 'Produit (voir le brief dans Studio)';
          const media = mediaDepuisDemande(d);
          return (
            <li key={d.id} className="rounded-xl border border-white/[0.06] bg-black/30 px-3 py-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold text-white">{produit}</span>
                <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-semibold',
                  d.status === 'completed' ? 'bg-emerald-400/15 text-emerald-200'
                  : d.status === 'cancelled' ? 'bg-rose-400/15 text-rose-200'
                  : 'bg-cyan-400/15 text-cyan-200')}>
                  {libelleStatutDemandeStudio(d.status)}{d.linked_job_status ? ` · ${d.linked_job_status}` : ''}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Demande du {dateFr(d.created_at)} · source {d.source}{typeof brief.modeleNom === 'string' && brief.modeleNom ? ` · ${brief.modeleNom}` : ''}
                {d.status === 'completed' ? ` · ${d.linked_file_ids?.length ?? 0} fichier(s) produit(s)` : ''}
              </p>
              {d.status === 'completed' && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <button type="button" className={btnGhost} onClick={() => void preparerCampagne(d)}>
                    Préparer une campagne avec cette vidéo
                  </button>
                  <button type="button" className={btnGhost}
                    onClick={() => navigate('/app/business/messages', { state: { produit: typeof brief.product === 'string' ? brief.product : '' } })}>
                    Utiliser dans un message
                  </button>
                </div>
              )}
              {d.status === 'completed' && media.url && (
                <div className="mt-2.5 space-y-2">
                  <video controls preload="metadata" src={media.url} className="max-h-64 w-full rounded-xl bg-black" />
                  <div className="flex flex-wrap gap-1.5">
                    <a href={media.url} download className={btnGhost}>Télécharger la vidéo</a>
                    <a href={media.url} target="_blank" rel="noreferrer" className={btnGhost}>Ouvrir le fichier vidéo</a>
                  </div>
                </div>
              )}
              {d.status === 'completed' && !media.url && (
                <p className="mt-1.5 text-[11px] text-slate-500">
                  Vidéo produite dans Studio{media.nom ? ` (${media.nom})` : ''} : l’aperçu direct n’est pas disponible ici — retrouvez-la dans Studio.
                </p>
              )}
              {d.status !== 'completed' && d.status !== 'cancelled' && (
                <p className="mt-1 text-[11px] text-slate-500">La génération et son devis en crédits se confirment dans Studio — rien n’est débité depuis Grow.</p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Rendu structuré sûr (aucun HTML injecté) : titres `##`, puces `-`, **gras**, liens cliquables (sources web citées par l'agent). */
function RenduTexte({ texte }: { texte: string }) {
  const lignes = texte.split('\n');
  const liens = (morceau: string, cle: string) => morceau.split(/(https?:\/\/[^\s)]+)/g).map((part, i) => (
    /^https?:\/\//.test(part)
      ? <a key={`${cle}-${i}`} href={part} target="_blank" rel="noreferrer noopener" className="text-cyan-300 underline decoration-cyan-300/40 hover:text-cyan-200">{part}</a>
      : <span key={`${cle}-${i}`}>{part}</span>
  ));
  const gras = (ligne: string, cle: string) => ligne.split('**').map((morceau, i) => (
    i % 2 === 1
      ? <strong key={`${cle}-${i}`} className="font-semibold text-white">{liens(morceau, `${cle}g${i}`)}</strong>
      : <span key={`${cle}-${i}`}>{liens(morceau, `${cle}s${i}`)}</span>
  ));
  return (
    <div className="space-y-1.5">
      {lignes.map((ligne, i) => {
        const t = ligne.trim();
        if (!t) return null;
        if (t.startsWith('## ')) return <h3 key={i} className="pt-2 text-sm font-bold text-white first:pt-0">{gras(t.slice(3), `h${i}`)}</h3>;
        if (t.startsWith('- ')) {
          return (
            <p key={i} className="flex gap-2">
              <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-300" />
              <span className="min-w-0">{gras(t.slice(2), `b${i}`)}</span>
            </p>
          );
        }
        return <p key={i}>{gras(t, `p${i}`)}</p>;
      })}
    </div>
  );
}

/**
 * Étapes visibles de la tâche en cours (Lot 1). Chaque transition est pilotée
 * par un événement réel (envoi, réponse du fournisseur, réponse relue) —
 * jamais une animation décorative qui simulerait un travail absent.
 */
const ETAPES_AGENT = ['Demande envoyée à l’agent', 'Réflexion du modèle', 'Réception et vérification de la réponse'] as const;

interface ImageJointe {
  nom: string;
  apercu: string;
  mimeType: string;
  dataBase64: string;
}

/**
 * Compresse une photo choisie (max 1024 px, JPEG) pour le modèle vision :
 * limites serveur connues (5 images, ~1M de caractères base64 chacune).
 * L'aperçu local sert à l'affichage immédiat ; il n'est pas conservé dans
 * l'historique du message côté serveur.
 */
function compresserImage(fichier: File): Promise<ImageJointe> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(fichier);
    const img = new Image();
    img.onload = () => {
      try {
        const max = 1024;
        const echelle = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * echelle));
        canvas.height = Math.max(1, Math.round(img.height * echelle));
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Impossible de préparer l’image dans ce navigateur.');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        const dataBase64 = dataUrl.split(',')[1] ?? '';
        if (!dataBase64 || dataBase64.length > 950_000) {
          throw new Error('Image trop volumineuse après compression pour le modèle vision (limite serveur).');
        }
        resolve({ nom: fichier.name, apercu: dataUrl, mimeType: 'image/jpeg', dataBase64 });
      } catch (e) {
        reject(e instanceof Error ? e : new Error('Image illisible.'));
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Image illisible dans ce navigateur.'));
    };
    img.src = url;
  });
}

function libelleExecution(e: BusinessToolExecution): { texte: string; ton: string } {
  switch (e.status) {
    case 'pending_approval': return { texte: 'En attente de validation', ton: 'border-amber-400/30 bg-amber-400/10 text-amber-200' };
    case 'approved': return { texte: 'Approuvée', ton: 'border-cyan-400/30 bg-cyan-400/10 text-cyan-200' };
    case 'executed': return { texte: 'Exécutée', ton: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200' };
    case 'rejected': return { texte: 'Refusée', ton: 'border-white/10 bg-white/[0.04] text-slate-400' };
    case 'failed': return { texte: 'Échec', ton: 'border-rose-400/30 bg-rose-400/10 text-rose-200' };
    default: return { texte: e.status, ton: 'border-white/10 bg-white/[0.04] text-slate-300' };
  }
}

/** Vue minimale d'un compte social relu côté serveur (même forme que l'écran Connect). */
export interface CompteSocialVue {
  id: string;
  platform: string;
  status?: string;
  needsReconnection?: boolean;
  username?: string;
  displayName?: string;
}

/** Même règle que l'écran Réseaux sociaux : connecté et sans reconnexion requise. */
export function compteUtilisableAgent(c: CompteSocialVue): boolean {
  return c.status !== 'disconnected' && c.status !== 'parked'
    && c.needsReconnection !== true && c.status !== 'needs_reconnection';
}

/**
 * Compte de destination d'une publication demandée à l'agent : plateforme
 * imposée, compte précis si l'agent en désigne un, sinon le premier compte
 * utilisable. `null` = rien ne peut être envoyé (jamais de compte deviné).
 */
export function choisirComptePublication(
  comptes: readonly CompteSocialVue[],
  platform: string,
  accountId?: string,
): CompteSocialVue | null {
  const candidats = comptes.filter((c) => c.platform === platform && compteUtilisableAgent(c));
  if (accountId) return candidats.find((c) => c.id === accountId) ?? null;
  return candidats[0] ?? null;
}

/** Libellé factuel d'un devis Studio réel (montants lus, jamais inventés). */
export function libelleDevisStudio(q: { credits: number; balance: number; pricing?: { price_xof?: number } | null }): string {
  const prix = q.pricing?.price_xof != null ? `, soit ${q.pricing.price_xof} FCFA` : '';
  return `Devis Studio : ${q.credits} crédit(s)${prix} — solde actuel ${q.balance} crédits, solde après génération ${q.balance - q.credits} crédits.`;
}

export function AgentIA({ workspaceId, questionInitiale, onQuestionConsommee, bg }: {
  workspaceId: string | null;
  questionInitiale?: string;
  onQuestionConsommee?: () => void;
  /** Données réelles des modules (même workspace) pour le moteur local. */
  bg?: BGCharge | null;
}) {
  const navigate = useNavigate();
  const connexionsStore = useRecords(CONNECT_CATEGORIES.connections, workspaceId);
  const montageRef = useRef(true);
  const [cleSuiviStudio, setCleSuiviStudio] = useState(0);
  useEffect(() => {
    montageRef.current = true;
    return () => { montageRef.current = false; };
  }, []);
  const [conversations, setConversations] = useState<BusinessConversation[]>([]);
  const [selectionnee, setSelectionnee] = useState<string | null>(null);
  const [messages, setMessages] = useState<BusinessMessage[]>([]);
  const [messagesLocaux, setMessagesLocaux] = useState<BusinessMessage[]>([]);
  const [modeLocal, setModeLocal] = useState(false);
  const [convLocaleId, setConvLocaleId] = useState<string | null>(null);
  const [saisie, setSaisie] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState('');
  const [propositions, setPropositions] = useState<Proposition[]>([]);
  const [etape, setEtape] = useState(0);
  const [imagesJointes, setImagesJointes] = useState<ImageJointe[]>([]);
  const [documentsJoints, setDocumentsJoints] = useState<DocumentJoint[]>([]);
  const fichierDocRef = useRef<HTMLInputElement | null>(null);
  const docsParMessage = useRef<Map<string, string[]>>(new Map());
  const [etatVocal, setEtatVocal] = useState<'inactif' | 'enregistrement' | 'transcription'>('inactif');
  const [dureeVocale, setDureeVocale] = useState(0);
  const [noteVocale, setNoteVocale] = useState('');
  const enregistreurRef = useRef<MediaRecorder | null>(null);
  const fluxVocalRef = useRef<MediaStream | null>(null);
  const morceauxVocalRef = useRef<Blob[]>([]);
  const minuteurVocalRef = useRef<number | null>(null);
  const [executions, setExecutions] = useState<BusinessToolExecution[]>([]);
  const aperusParMessage = useRef<Map<string, string[]>>(new Map());
  const fichierPhotoRef = useRef<HTMLInputElement | null>(null);
  const [journal, setJournal] = useState<EntreeJournal[]>([]);
  const filRef = useRef<HTMLDivElement>(null);

  const donneesAgent = useMemo<DonneesAgent | null>(() => {
    if (!bg || bg.loading) return null;
    const aujourd = todayIso();
    const deviseDefaut = bg.invoices[0]?.currency || 'XOF';
    const brutLitiges = new Map((bg.storesCommuns.disputes?.records ?? []).map((r) => [r.id, r.data]));
    return {
      aujourdHui: aujourd,
      contacts: bg.contacts, taches: bg.tasks, opportunites: bg.opportunities,
      factures: bg.invoices, produits: bg.products, mouvements: bg.movements,
      creances: bg.receivables, paiements: bg.payments, relances: bg.reminders,
      litigesChiffres: (bg.disputes ?? []).flatMap((d) => {
        const data = brutLitiges.get(d.id) ?? {};
        const montant = typeof data.montant === 'number' ? data.montant : null;
        if (montant === null) return [];
        return [{
          id: d.id, creanceId: d.receivableId, montant,
          devise: typeof data.devise === 'string' ? data.devise : deviseDefaut,
          echeance: typeof data.echeance === 'string' ? data.echeance : '', statut: d.status,
        }];
      }),
      depenses: bg.expenses, obligations: bg.obligations ?? [], actionsConformite: bg.actionsConformite ?? [],
      concurrents: bg.competitors ?? [], signaux: bg.signals ?? [], prevision: bg.prevision,
    };
  }, [bg]);

  const chargerConversations = useCallback(async () => {
    if (!workspaceId) return;
    try {
      const res = await businessGrowApi.listConversations(workspaceId);
      setConversations(res.conversations ?? []);
    } catch { /* l'erreur s'affichera à l'envoi */ }
  }, [workspaceId]);

  const chargerJournal = useCallback(async () => {
    if (!workspaceId) return;
    try {
      const page = await lireJournal(workspaceId, 12);
      setJournal(page.entrees);
    } catch { setJournal([]); }
  }, [workspaceId]);

  const chargerMessages = useCallback(async (id: string) => {
    try {
      const res = await businessGrowApi.listMessages(id, workspaceId ?? undefined);
      setMessages(res.messages ?? []);
    } catch { setMessages([]); }
  }, [workspaceId]);

  useEffect(() => { void chargerConversations(); }, [chargerConversations]);
  useEffect(() => { void chargerJournal(); }, [chargerJournal]);

  const chargerExecutions = useCallback(async (conversationId?: string | null) => {
    const cible = conversationId ?? selectionnee;
    if (!cible) { setExecutions([]); return; }
    try {
      const resultat = await businessGrowApi.listTools(cible, workspaceId ?? undefined);
      setExecutions(resultat.tools ?? []);
    } catch { /* le journal d'exécutions ne bloque jamais la conversation */ }
  }, [selectionnee, workspaceId]);

  useEffect(() => { void chargerExecutions(); }, [chargerExecutions]);

  // Lot 5 : pendant qu’une tâche attend une décision, le journal se
  // rafraîchit seul — la progression reste visible sans rechargement.
  useEffect(() => {
    if (!executions.some((e) => e.status === 'pending_approval')) return;
    const minuteur = window.setInterval(() => { void chargerExecutions(); }, 6000);
    return () => window.clearInterval(minuteur);
  }, [executions, chargerExecutions]);

  const [refusArme, setRefusArme] = useState<string | null>(null);
  /** Interrompre une tâche en attente : refus enregistré côté serveur. */
  const refuserExecution = async (e: BusinessToolExecution) => {
    try {
      await businessGrowApi.resolveTool(e.id, 'rejected', workspaceId ?? undefined);
      setPropositions((ps) => ps.map((x) => (x.id === e.id ? { ...x, statut: 'rejetee' as const } : x)));
      setRefusArme(null);
      await chargerExecutions();
    } catch (err) {
      setErreur(err instanceof Error ? err.message : 'Refus de la tâche impossible.');
    }
  };
  useEffect(() => { void chargerExecutions(); }, [propositions, chargerExecutions]);

  const joindrePhotos = async (fichiers: FileList | null) => {
    if (!fichiers?.length) return;
    setErreur('');
    for (const fichier of Array.from(fichiers).slice(0, 3)) {
      if (!fichier.type.startsWith('image/')) {
        setErreur(`« ${fichier.name} » n’est pas une image : seuls les formats image sont admis ici pour le moment.`);
        continue;
      }
      try {
        const compressee = await compresserImage(fichier);
        setImagesJointes((courantes) => (courantes.length >= 3 ? courantes : [...courantes, compressee]));
      } catch (e) {
        setErreur(e instanceof Error ? e.message : 'Image illisible.');
      }
    }
  };
  const joindreDocuments = async (fichiers: FileList | null) => {
    if (!fichiers?.length) return;
    setErreur('');
    let places = documentsJoints.length;
    for (const fichier of Array.from(fichiers)) {
      if (places >= 3) {
        setErreur('Au plus 3 documents joints par message : retirez-en un pour en joindre un autre.');
        break;
      }
      const extrait = await extraireTexteDocument(fichier);
      if (extrait.erreur || !extrait.document) {
        setErreur(extrait.erreur ?? `« ${fichier.name} » n’a pas pu être joint.`);
        continue;
      }
      setDocumentsJoints((courants) => (courants.length >= 3 ? courants : [...courants, extrait.document as DocumentJoint]));
      places += 1;
    }
  };

  const arreterFluxVocal = () => {
    if (minuteurVocalRef.current) { window.clearInterval(minuteurVocalRef.current); minuteurVocalRef.current = null; }
    fluxVocalRef.current?.getTracks().forEach((piste) => piste.stop());
    fluxVocalRef.current = null;
  };

  const terminerVocal = async (mimeTypeRecu: string) => {
    arreterFluxVocal();
    enregistreurRef.current = null;
    setEtatVocal('transcription');
    const typeAudio = mimeTypeRecu.split(';')[0] || 'audio/webm';
    const blob = new Blob(morceauxVocalRef.current, { type: typeAudio });
    morceauxVocalRef.current = [];
    if (!blob.size) {
      setEtatVocal('inactif');
      setErreur('Enregistrement vide : aucune parole n’a été captée. Parlez après le départ de l’enregistrement, puis arrêtez-le.');
      return;
    }
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const lecteur = new FileReader();
        lecteur.onload = () => resolve(String(lecteur.result).split(',', 2)[1] ?? '');
        lecteur.onerror = () => reject(new Error('Lecture de l’enregistrement impossible.'));
        lecteur.readAsDataURL(blob);
      });
      const res = await businessGrowApi.transcribeAudio(base64, typeAudio, 'fr');
      const texte = (res.text ?? '').trim();
      if (!texte) {
        setErreur('La transcription n’a produit aucun texte (parole inaudible ou silence ?). Réessayez, ou saisissez votre message au clavier.');
        return;
      }
      setSaisie((courante) => (courante.trim() ? `${courante.trim()} ${texte}` : texte));
      setNoteVocale(`Transcription reçue (${res.model}) : elle est dans la zone de saisie — vérifiez-la, puis envoyez.`);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Transcription impossible.');
    } finally {
      setEtatVocal('inactif');
    }
  };

  const demarrerVocal = async () => {
    setErreur('');
    setNoteVocale('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErreur('Microphone non pris en charge par ce navigateur : saisissez votre message au clavier.');
      return;
    }
    try {
      const flux = await navigator.mediaDevices.getUserMedia({ audio: true });
      const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const mimeType = types.find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
      const recorder = mimeType ? new MediaRecorder(flux, { mimeType }) : new MediaRecorder(flux);
      morceauxVocalRef.current = [];
      recorder.ondataavailable = (e) => { if (e.data.size > 0) morceauxVocalRef.current.push(e.data); };
      recorder.onstop = () => { void terminerVocal(recorder.mimeType); };
      enregistreurRef.current = recorder;
      fluxVocalRef.current = flux;
      recorder.start();
      setEtatVocal('enregistrement');
      setDureeVocale(0);
      minuteurVocalRef.current = window.setInterval(() => setDureeVocale((d) => d + 1), 1000);
    } catch {
      setErreur('Accès au microphone refusé ou indisponible. Autorisez le micro dans votre navigateur, ou saisissez votre message au clavier.');
    }
  };

  const arreterVocal = () => {
    const recorder = enregistreurRef.current;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    else { arreterFluxVocal(); setEtatVocal('inactif'); }
  };

  useEffect(() => { if (selectionnee) void chargerMessages(selectionnee); }, [selectionnee, chargerMessages]);
  useEffect(() => { const el = filRef.current; if (el && typeof el.scrollTo === 'function') el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }); }, [messages, messagesLocaux, propositions]);

  const nouvelleConversation = async () => {
    if (!workspaceId) return;
    try {
      const res = await businessGrowApi.createConversation('Nouvelle conversation', workspaceId);
      setSelectionnee(res.conversationId);
      setMessages([]);
      setMessagesLocaux([]);
      setPropositions([]);
      await chargerConversations();
    } catch (e) { setErreur(e instanceof Error ? e.message : 'Impossible de créer la conversation.'); }
  };

  /**
   * Repli local déterministe : quand le fournisseur distant est indisponible
   * (ou l'envoi échoue), l'agent répond depuis les données réelles déjà
   * chargées des modules — jamais une réponse inventée, jamais un blocage.
   */
  const repondreLocal = (contenu: string, optimiste: BusinessMessage, conversationId: string): boolean => {
    if (!donneesAgent) return false;
    const rep = analyserQuestion(contenu, donneesAgent);
    const assistant: BusinessMessage = {
      id: `locale-assist-${Date.now()}`, author_role: 'assistant', content: rep.texte, created_at: new Date().toISOString(),
    };
    setMessagesLocaux((m) => [...m, optimiste, assistant]);
    setConvLocaleId(conversationId);
    setModeLocal(true);
    if (rep.propositions.length) {
      setPropositions((ps) => [...ps, ...rep.propositions.map((p) => ({
        id: p.id, outil: p.outil, resume: p.resume, arguments: p.arguments, statut: 'en_attente' as const,
      }))]);
    }
    return true;
  };

  const envoyer = async (texte: string, imagesEnvoyees?: ImageJointe[], documentsEnvoyes?: DocumentJoint[]) => {
    const contenuSaisi = texte.trim();
    const avecPieces = Boolean(imagesEnvoyees?.length || documentsEnvoyes?.length);
    if ((!contenuSaisi && !avecPieces) || envoi) return;
    const contenu = contenuSaisi || 'Analysez les pièces jointes.';
    setErreur(''); setSaisie(''); setEnvoi(true); setEtape(1);
    if (imagesEnvoyees?.length) setImagesJointes([]);
    if (documentsEnvoyes?.length) setDocumentsJoints([]);
    setNoteVocale('');
    const optimiste: BusinessMessage = {
      id: `local-${Date.now()}`, author_role: 'user', content: contenu, created_at: new Date().toISOString(),
    };
    setMessages((m) => [...m, optimiste]);
    if (imagesEnvoyees?.length) aperusParMessage.current.set(optimiste.id, imagesEnvoyees.map((i) => i.apercu));
    if (documentsEnvoyes?.length) docsParMessage.current.set(optimiste.id, documentsEnvoyes.map((d) => d.nom));
    let conversationId: string | null = selectionnee;
    try {
      if (!conversationId) {
        if (!workspaceId) throw new Error('Aucune entreprise active.');
        const creee = await businessGrowApi.createConversation(contenu.slice(0, 60), workspaceId);
        conversationId = creee.conversationId;
        setSelectionnee(conversationId);
      }
      const reponse = await businessGrowApi.sendMessage(conversationId!, contenu, `bg2-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, {
        workspaceId: workspaceId ?? undefined,
        ...(imagesEnvoyees?.length ? { images: imagesEnvoyees.map((i) => ({ mimeType: i.mimeType, dataBase64: i.dataBase64 })) } : {}),
        ...(documentsEnvoyes?.length ? { documents: documentsEnvoyes.map((d) => ({ nom: d.nom, mimeType: d.mimeType, texte: d.texte })) } : {}),
      });
      if (reponse.providerAvailable) setEtape(2);
      if (reponse.documentsIgnores?.length) {
        setErreur(`Documents ignorés par le serveur (vides ou au-delà des plafonds) : ${reponse.documentsIgnores.join(', ')}.`);
      }
      if (reponse.toolProposals?.length) {
        setPropositions(reponse.toolProposals.map((p, i) => ({
          id: p.id ?? `prop-${Date.now()}-${i}`, outil: p.toolName, resume: p.summary,
          arguments: p.arguments ?? {}, statut: 'en_attente' as const,
        })));
      }
      // La réponse de l'agent arrive de façon asynchrone : on relit le fil.
      for (let tentative = 0; tentative < 4; tentative++) {
        await new Promise((r) => setTimeout(r, 900));
        await chargerMessages(conversationId!);
        if (tentative === 3) await chargerConversations();
      }
      if (reponse.providerAvailable) {
        setModeLocal(false);
        setEtape(3);
      } else if (!repondreLocal(contenu, optimiste, conversationId!)) {
        setErreur('Aucun fournisseur IA n\'est actuellement disponible : votre message est enregistré, l\'agent répondra dès sa reconnexion.');
      }
    } catch (e) {
      if (!(conversationId && repondreLocal(contenu, optimiste, conversationId))) {
        setErreur(e instanceof Error ? e.message : 'Échec de l\'envoi.');
      }
    } finally {
      setEnvoi(false);
      if (etape > 0) { setEtape(3); }
      void chargerExecutions(conversationId);
      window.setTimeout(() => setEtape(0), 3000);
    }
  };

  useEffect(() => {
    if (questionInitiale && workspaceId) {
      const q = questionInitiale;
      onQuestionConsommee?.();
      void envoyer(q);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [questionInitiale, workspaceId]);

  /** Suivi d'une génération Studio lancée depuis l'agent : statut réel
   *  interrogé jusqu'à livraison, vidéo présentée dans la conversation. */
  const suivreGenerationVideo = async (propositionId: string, requestId: string, jobId: string) => {
    const majProposition = (message: string) =>
      setPropositions((ps) => ps.map((x) => (x.id === propositionId ? { ...x, message } : x)));
    const pousserMessage = (content: string) => {
      if (!montageRef.current) return;
      setMessagesLocaux((m) => [...m, { id: `video-studio-${Date.now()}`, author_role: 'assistant', content, created_at: new Date().toISOString() }]);
    };
    for (let tentative = 0; tentative < 80; tentative += 1) {
      if (!montageRef.current) return;
      await new Promise((r) => setTimeout(r, tentative === 0 ? 4000 : 15000));
      let etat: Awaited<ReturnType<typeof readRuntimeJob>>;
      try { etat = await readRuntimeJob(jobId); } catch { continue; }
      if (etat.status === 'succeeded') {
        let urls: string[] = [];
        let fileIds: string[] = [];
        try {
          const jobs = await listRuntimeJobs();
          const job = jobs.find((j) => j.id === jobId || (j as unknown as { job_id?: string }).job_id === jobId);
          const sorties = runtimeOutputsOf(job);
          urls = (await Promise.all(sorties.map(async (o) => o.url ?? (o.path ? await runtimeOutputUrl(o.path) : '')))).filter(Boolean);
          fileIds = sorties.flatMap((o) => (o.file_id ? [o.file_id] : []));
        } catch { /* le panneau Studio montre aussi le résultat */ }
        if (requestId) {
          await updateStudioContentRequest(requestId, 'completed', { jobId, fileIds: fileIds.length ? fileIds : null }).catch(() => null);
          setCleSuiviStudio((c) => c + 1);
        }
        majProposition(`Vidéo Studio terminée.${urls.length ? ` Lien(s) : ${urls.join(' · ')}` : ' Retrouvez-la dans le panneau de suivi Studio ci-dessous.'}`);
        pousserMessage(urls.length
          ? `Votre vidéo Studio est terminée :\n${urls.join('\n')}\nVous pouvez la réutiliser dans Business Grow ou la publier sur un réseau connecté depuis le panneau de suivi Studio (bouton « Préparer une campagne » sur la demande terminée).`
          : 'Votre vidéo Studio est terminée. Retrouvez-la dans le panneau de suivi Studio ci-dessous pour la réutiliser ou la publier sur un réseau connecté.');
        return;
      }
      if (isTerminalRuntimeStatus(etat.status)) {
        majProposition(`La génération Studio s’est terminée sans vidéo (statut : ${etat.status}${etat.error_code ? `, code ${etat.error_code}` : ''}). Aucun nouveau débit n’a eu lieu.`);
        pousserMessage(`La génération vidéo Studio n’a pas abouti (statut : ${etat.status}). Vous pouvez relancer une demande depuis Studio.`);
        return;
      }
      majProposition(`Génération Studio en cours (statut : ${etat.status})…`);
    }
    majProposition('Génération Studio toujours en cours : suivez-la dans Studio (Projets → Générations).');
  };

  /**
   * Génération vidéo Studio en deux temps, sur les mécanismes existants du
   * Studio (aucun système parallèle) : 1) modèle opérationnel résolu, demande
   * de contenu créée (suivi), devis réel présenté dans la carte ; 2) seconde
   * confirmation → devis frais revérifié (le coût ne doit pas avoir changé),
   * puis lancement unique. Retourne `'devis'` quand seul le devis est présenté.
   */
  const confirmerGenerationVideo = async (p: Proposition): Promise<'devis' | { enregistrementId: string } | undefined> => {
    if (!workspaceId) return undefined;
    const a = p.arguments;
    const majProposition = (patch: Partial<Proposition>) =>
      setPropositions((ps) => ps.map((x) => (x.id === p.id ? { ...x, ...patch } : x)));
    if (typeof a.quoteId !== 'string' || !a.quoteId) {
      const modeleIdArg = String(a.modeleId ?? '').trim();
      let modeleId = modeleIdArg;
      if (!modeleId) {
        const page = await loadRuntimeModels({ category: 'video' });
        const premier = (page.items ?? []).find((m) => m.operational && (m.blockers ?? []).length === 0);
        if (!premier) throw new Error('Aucun modèle vidéo Studio opérationnel pour le moment : génération impossible (rien n’a été débité).');
        modeleId = premier.model_id;
      }
      const modele = await loadRuntimeModel(modeleId);
      if (!modele || !modele.operational || (modele.blockers ?? []).length > 0) {
        throw new Error(`Le modèle vidéo « ${modeleId} » n’est pas opérationnel : aucune génération n’a été lancée.`);
      }
      const schema = runtimeInputSchema(modele.schema);
      if (!schema) throw new Error('Le schéma du modèle vidéo est illisible : génération impossible depuis l’agent (ouvrez Studio).');
      const brief: Record<string, unknown> = {
        product: String(a.product ?? 'Produit'),
        angle: String(a.angle ?? ''),
        ...(a.hook ? { hook: String(a.hook) } : {}),
        ...(a.preferredRatio ? { preferredRatio: String(a.preferredRatio) } : {}),
      };
      const requete = await createStudioContentRequest('business_grow', brief);
      const prompt = promptForContentRequest(requete)
        || `Vidéo publicitaire pour ${String(a.product ?? 'le produit')} : ${String(a.angle ?? '')}`.trim();
      const valeurs = runtimeInitialValues(schema);
      let promptPose = false;
      for (const field of schema.fields) {
        if (/prompt/i.test(field.key)) { valeurs[field.key] = prompt; promptPose = true; }
      }
      if (!promptPose) {
        const champTexte = schema.fields.find((f) => f.required && f.type === 'string');
        if (champTexte) valeurs[champTexte.key] = prompt;
      }
      const ratio = String(a.preferredRatio ?? '');
      if (ratio) {
        for (const field of schema.fields) {
          if (/ratio|aspect/i.test(field.key) && field.enumValues?.includes(ratio)) valeurs[field.key] = ratio;
        }
      }
      const manquants = runtimeMissing(schema.fields, valeurs);
      if (manquants.length) {
        throw new Error(`Ce modèle exige encore : ${manquants.map((f) => f.label).join(', ')}. Ouvrez Studio pour compléter (rien n’a été débité).`);
      }
      const params = runtimeParams(schema.fields, valeurs);
      const devis = await requestRuntimeQuote(modeleId, params);
      const insuffisant = devis.balance < devis.credits;
      majProposition({
        message: `${libelleDevisStudio(devis)} Modèle : ${modeleId}.${insuffisant ? ' Solde insuffisant : rechargez vos crédits, puis confirmez à nouveau.' : ' Confirmez à nouveau pour lancer la génération.'}`,
        arguments: { ...a, quoteId: devis.quote_id, quoteCredits: devis.credits, modeleId, requestId: requete.id, params },
      });
      return 'devis';
    }
    const modeleId = String(a.modeleId ?? '');
    const params = (a.params ?? {}) as Record<string, unknown>;
    const frais = await requestRuntimeQuote(modeleId, params, true);
    const ancien = Number(a.quoteCredits ?? 0);
    if ((ancien && frais.credits !== ancien) || frais.balance < frais.credits) {
      majProposition({
        message: `${libelleDevisStudio(frais)}${frais.balance < frais.credits ? ' Solde insuffisant : rechargez vos crédits, puis confirmez à nouveau.' : ' Le coût a changé : confirmez à nouveau pour lancer au nouveau tarif.'}`,
        arguments: { ...a, quoteId: frais.quote_id, quoteCredits: frais.credits },
      });
      return 'devis';
    }
    const lance = await startRuntimeJob(frais.quote_id, newRuntimeRequestKey());
    majProposition({ message: `Génération lancée (modèle ${modeleId}, ${frais.credits} crédits débités). Suivi en cours…`, statut: 'executee' });
    const requestId = String(a.requestId ?? '');
    void suivreGenerationVideo(p.id, requestId, lance.job_id);
    return requestId ? { enregistrementId: requestId } : undefined;
  };

  /**
   * Résolution côté serveur d'une proposition PERSISTÉE (id = uuid
   * d'exécution retourné par le backend). Les propositions à id local
   * (« prop-… », créées quand la persistance a échoué en best-effort) ne
   * sont jamais résolues : il n'y a aucune ligne à marquer. Best-effort :
   * un échec de résolution ne remet jamais en cause l'action déjà faite.
   */
  const resoudrePropositionServeur = async (p: Proposition, decision: 'approved' | 'rejected') => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(p.id)) return;
    try { await businessGrowApi.resolveTool(p.id, decision, workspaceId ?? undefined); } catch { /* best-effort */ }
  };

  const confirmerProposition = async (p: Proposition) => {
    if (!workspaceId) return;
    let enregistrementId: string | null = null;
    let categorieJournal: string | undefined;
    try {
      const handlerBg2 = HANDLERS_BG2[p.outil];
      if (handlerBg2) {
        const ficheBg2 = handlerBg2(p.arguments);
        const cree = await businessGrowApi.createModuleRecord(ficheBg2.categorie, ficheBg2.data, null, workspaceId);
        if (p.outil === 'preparer_publication_sociale') deposerBrouillonCompositeur(ficheBg2.data);
        enregistrementId = cree.recordId; categorieJournal = ficheBg2.categorie;
        setPropositions((ps) => ps.map((x) => (x.id === p.id ? { ...x, statut: 'executee', message: ficheBg2.message } : x)));
      } else if (p.outil === 'lister_connexions') {
        // Inventaire réel : mêmes enregistrements que l'écran Connect, plus
        // les comptes sociaux relus côté serveur. Rien n'est inventé.
        const lignes: string[] = [];
        for (const rec of connexionsStore.records) {
          const d = connectionFromRecord(rec.data);
          lignes.push(`${d.label} (${d.provider}) : ${d.status}`);
        }
        const comptesRes = await appelerEdgeConnect('zernio.accounts.list', { workspaceId });
        const comptes = (Array.isArray(comptesRes.body.accounts) ? comptesRes.body.accounts : []) as CompteSocialVue[];
        const parPlateforme = new Map<string, number>();
        for (const c of comptes) parPlateforme.set(c.platform, (parPlateforme.get(c.platform) ?? 0) + 1);
        for (const [slug, nb] of parPlateforme) lignes.push(`Réseau social ${slug} : ${nb} compte(s)`);
        const texte = lignes.length
          ? `Connexions de l’entreprise — ${lignes.join(' · ')}`
          : 'Aucune connexion enregistrée pour cette entreprise. Ouvrez Connect pour connecter une boutique ou un réseau social.';
        setPropositions((ps) => ps.map((x) => (x.id === p.id ? { ...x, statut: 'acceptee', message: texte } : x)));
      } else if (p.outil === 'synchroniser_connecteur') {
        const provider = String(p.arguments.provider ?? '').trim();
        if (!provider) throw new Error('Précisez le connecteur à synchroniser (woocommerce, prestashop, shopify, chariow, jumia ou takealot).');
        const res = await appelerEdgeConnect('connector.sync', { workspaceId, provider });
        if (!res.ok) throw new Error(texteClientSansNomFournisseur((res.body as { error?: { message?: string } }).error?.message) || `La synchronisation ${provider} a échoué (HTTP ${res.status}).`);
        const nb = typeof res.body.records === 'number' ? res.body.records : null;
        const msgSrv = texteClientSansNomFournisseur(res.body.message);
        setPropositions((ps) => ps.map((x) => (x.id === p.id ? { ...x, statut: 'executee', message: `Synchronisation ${provider} terminée${nb !== null ? ` : ${nb} enregistrement(s) lu(s)` : ''}${msgSrv ? ` — ${msgSrv}` : ''}. Les données sont relisables par vos modules.` } : x)));
      } else if (p.outil === 'publier_contenu_social') {
        const platform = String(p.arguments.platform ?? '').trim().toLowerCase();
        const content = String(p.arguments.content ?? '').trim();
        if (!platform || !content) throw new Error('Plateforme et contenu de la publication sont requis.');
        const comptesRes = await appelerEdgeConnect('zernio.accounts.list', { workspaceId });
        if (!comptesRes.ok) throw new Error('Impossible de relire les comptes sociaux connectés (réseau). Réessayez dans un instant — rien n’a été envoyé.');
        const comptes = (Array.isArray(comptesRes.body.accounts) ? comptesRes.body.accounts : []) as CompteSocialVue[];
        const compte = choisirComptePublication(comptes, platform, String(p.arguments.accountId ?? '') || undefined);
        if (!compte) throw new Error(`Aucun compte ${platform} connecté et utilisable dans cette entreprise. Connectez-le dans Connect → Réseaux sociaux, puis redemandez.`);
        const dests = [{ platform: compte.platform, accountId: compte.id }];
        const validation = await appelerEdgeConnect('zernio.posts.validate', { workspaceId, content, mediaItems: [], destinations: dests, mode: 'now' });
        if (validation.ok && validation.body.valid === false) {
          const issues = (Array.isArray(validation.body.issues) ? validation.body.issues : []).map((i) => String((i as { message?: unknown })?.message ?? '')).filter(Boolean);
          throw new Error(`Publication refusée à la vérification : ${issues.join(' ') || 'contenu invalide pour cette destination.'}`);
        }
        const res = await appelerEdgeConnect('zernio.posts.create', {
          workspaceId, confirmed: true, idempotencyKey: crypto.randomUUID(),
          content, mediaItems: [], destinations: dests, mode: 'now', source: 'connect',
        });
        if (!res.ok) throw new Error(texteClientSansNomFournisseur((res.body as { error?: { message?: string } }).error?.message) || `L’envoi sur ${platform} a échoué (HTTP ${res.status}).`);
        setPropositions((ps) => ps.map((x) => (x.id === p.id ? { ...x, statut: 'executee', message: `Publication envoyée sur ${platform}${res.body.duplicate ? ' (publication déjà existante : doublon évité)' : ''}. Son statut se mettra à jour dès que le réseau le signalera.` } : x)));
      } else if (p.outil === 'generer_video_studio') {
        const retourVideo = await confirmerGenerationVideo(p);
        if (retourVideo === 'devis') return; // devis présenté : rien à journaliser avant le lancement réel
        if (retourVideo?.enregistrementId) enregistrementId = retourVideo.enregistrementId;
      } else if (p.outil === 'preparer_video_studio') {
        // « Du chiffre à la vidéo » : on prépare la DEMANDE dans Studio.
        // Aucune génération payante n'est lancée ici — le devis et la
        // confirmation restent dans Studio, comme le handoff existant.
        const brief = (p.arguments.brief ?? {}) as Record<string, unknown>;
        const requete = await createStudioContentRequest('business_grow', brief);
        enregistrementId = requete?.id ?? null;
        setPropositions((ps) => ps.map((x) => (x.id === p.id
          ? { ...x, statut: 'executee', message: 'Demande de création vidéo préparée dans Studio (aucune génération lancée — choisissez le devis dans Studio).' }
          : x)));
        navigate('/app/studio', { state: buildStudioLocationStateFromBrief(brief) ?? { fromBusinessGrow: true } });
      } else if (p.outil === 'planifier_action_crm') {
        const contactId = String(p.arguments.contactId ?? '');
        if (!contactId) throw new Error('Contact introuvable pour cette action.');
        await businessGrowApi.updateModuleRecord(CRM_CATEGORIES.contacts, contactId, {
          nextAction: String(p.arguments.action ?? 'Rappeler le client'),
          nextActionAt: String(p.arguments.date ?? todayIso()),
        }, workspaceId);
        enregistrementId = contactId; categorieJournal = CRM_CATEGORIES.contacts;
        setPropositions((ps) => ps.map((x) => (x.id === p.id
          ? { ...x, statut: 'executee', message: 'Prochaine action inscrite sur la fiche du contact (aucun message envoyé).' }
          : x)));
      } else if (p.outil === 'preparer_rapport') {
        // Le rapport vit dans le fil + le journal de l'agent ; rien d'autre
        // n'est écrit — le statut « validee » (sans enregistrement) le dit.
        setPropositions((ps) => ps.map((x) => (x.id === p.id
          ? { ...x, statut: 'acceptee', message: 'Rapport de situation enregistré dans l\'historique de l\'agent.' }
          : x)));
      } else if ((OUTILS_FICHE as readonly string[]).includes(p.outil)) {
        // Exécution réelle et vérifiée (Lot 7) : les garde-fous métier sont
        // appliqués au moment de l'écriture ; un refus lève une erreur et
        // n'écrit rien. Le statut « executee » n'est posé qu'avec la preuve
        // (enregistrement réellement écrit ou modifié).
        const resultat = await executerPropositionOutil(p.outil as NomOutil, p.arguments, workspaceId, { today: todayIso() });
        enregistrementId = resultat.recordId; categorieJournal = resultat.categorie;
        setPropositions((ps) => ps.map((x) => (x.id === p.id ? { ...x, statut: 'executee', message: resultat.message } : x)));
      } else if ((OUTILS_ACCEPTATION_SEULE as readonly string[]).includes(p.outil)) {
        setPropositions((ps) => ps.map((x) => (x.id === p.id ? { ...x, statut: 'acceptee', message: 'Accepté — réalisez cette action dans l\'écran dédié (facture, message, paiement).' } : x)));
      } else {
        setPropositions((ps) => ps.map((x) => (x.id === p.id ? { ...x, statut: 'acceptee', message: 'Proposition enregistrée.' } : x)));
      }
    } catch (e) {
      const messageErreur = e instanceof Error ? e.message : 'Échec de l\'exécution.';
      setErreur(messageErreur);
      setPropositions((ps) => ps.map((x) => (x.id === p.id ? { ...x, statut: 'echouee', message: messageErreur } : x)));
      await journaliser(workspaceId, { outil: p.outil, resume: p.resume, source: 'espace-agent-ia', statut: 'echouee' });
      void chargerJournal();
      return;
    }
    // « executee » seulement si un enregistrement a réellement été écrit ;
    // sinon « validee » : l'Edge refuse une exécution sans preuve
    // (enregistrementId) et le journal ne doit pas prétendre plus que fait.
    await journaliser(workspaceId, {
      outil: p.outil, resume: p.resume, source: 'espace-agent-ia',
      statut: enregistrementId ? 'executee' : 'validee',
      ...(enregistrementId ? { enregistrementId } : {}),
      ...(categorieJournal ? { categorie: categorieJournal } : {}),
    });
    void chargerJournal();
    await resoudrePropositionServeur(p, 'approved');
  };

  const rejeterProposition = async (p: Proposition) => {
    setPropositions((ps) => ps.map((x) => (x.id === p.id ? { ...x, statut: 'rejetee' } : x)));
    if (workspaceId) {
      await journaliser(workspaceId, { outil: p.outil, statut: 'refusee', resume: p.resume, source: 'espace-agent-ia' });
      void chargerJournal();
      await resoudrePropositionServeur(p, 'rejected');
    }
  };

  const supprimerConversation = async (id: string) => {
    try {
      await businessGrowApi.deleteConversation(id, workspaceId ?? undefined);
      if (selectionnee === id) { setSelectionnee(null); setMessages([]); }
      await chargerConversations();
    } catch (e) { setErreur(e instanceof Error ? e.message : 'Suppression impossible.'); }
  };

  if (!workspaceId) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-center text-sm text-slate-400">
        Aucune entreprise active : reconnectez-vous pour retrouver votre agent.
      </div>
    );
  }

  const filLocalActif = modeLocal && convLocaleId !== null && convLocaleId === selectionnee;
  const filAffiche = filLocalActif ? messagesLocaux : messages;

  return (
    <div className="flex h-full min-h-0">
      {/* Barre latérale des conversations */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-white/[0.06] bg-black/40 md:flex">
        <div className="p-3">
          <button type="button" onClick={() => void nouvelleConversation()}
            className="flex w-full items-center gap-2 rounded-xl border border-white/10 px-3 py-2.5 text-sm font-medium text-white transition hover:border-cyan-400/40">
            <MessageSquarePlus size={16} className="text-cyan-300" /> Nouvelle conversation
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          <p className="px-2 pb-1 text-[11px] font-medium uppercase tracking-wider text-slate-500">Conversations</p>
          {conversations.map((c) => (
            <div key={c.id} className={cn('group flex items-center gap-1 rounded-lg px-2 py-1.5', selectionnee === c.id && 'bg-white/[0.06]')}>
              <button type="button" onClick={() => setSelectionnee(c.id)} className="min-w-0 flex-1 truncate text-left text-sm text-slate-200">
                {c.title || 'Conversation'}
                <span className="block text-[11px] text-slate-500">{dateFr(c.updated_at)}</span>
              </button>
              <button type="button" aria-label="Supprimer la conversation" onClick={() => void supprimerConversation(c.id)}
                className="rounded p-1 text-slate-500 opacity-0 transition hover:text-rose-300 group-hover:opacity-100">
                <Trash2 size={13} />
              </button>
            </div>
          ))}
          {!conversations.length && <p className="px-2 py-3 text-xs leading-relaxed text-slate-500">Aucune conversation pour l'instant. Posez votre première question ci-contre.</p>}
        </div>
        <div className="max-h-72 overflow-y-auto border-t border-white/[0.06] p-3">
          <p className="pb-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-500">Historique de l'agent</p>
          {journal.length ? (
            <ul className="space-y-1.5">
              {journal.map((e) => (
                <li key={e.id} className="rounded-lg bg-white/[0.03] px-2.5 py-2">
                  <p className="text-xs leading-snug text-slate-200">{e.resume}</p>
                  <p className="pt-0.5 text-[11px] text-slate-500">{LIBELLES_STATUT_JOURNAL[e.statut] ?? e.statut} · {dateFr(e.horodatage)}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs leading-relaxed text-slate-500">Aucune action confirmée ou refusée pour l'instant. Vos confirmations apparaîtront ici.</p>
          )}
        </div>
      </aside>

      {/* Fil de conversation */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div ref={filRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-8">
          <div className="mx-auto max-w-3xl space-y-5">
            {!filAffiche.length && !envoi && (
              <div className="pt-10 text-center">
                <Sparkles size={28} className="mx-auto text-cyan-300" />
                <h2 className="mt-3 text-xl font-bold text-white">Que puis-je faire pour votre entreprise ?</h2>
                <p className="mx-auto mt-2 max-w-md text-sm text-slate-400">
                  Posez une question sur vos ventes, vos clients, votre trésorerie… L'agent lit vos données réelles et prépare les actions — vous confirmez toujours avant exécution.
                </p>
                <div className="mx-auto mt-6 flex max-w-lg flex-wrap justify-center gap-2">
                  {COMMANDES_RAPIDES.map((c) => (
                    <button key={c} type="button" onClick={() => void envoyer(c)}
                      className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs text-slate-200 transition hover:border-cyan-400/40 hover:text-white">
                      {c}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {filAffiche.map((m) => (
              m.author_role === 'user' ? (
                <div key={m.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-3xl bg-cyan-400 px-4 py-3 text-sm font-medium text-slate-950">
                    {m.content && <div className="whitespace-pre-wrap">{m.content}</div>}
                    {(docsParMessage.current.get(m.id) ?? []).length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {(docsParMessage.current.get(m.id) ?? []).map((nom, i) => (
                          <span key={`${nom}-${i}`} className="inline-flex items-center gap-1 rounded-lg bg-slate-950/15 px-2 py-1 text-[11px] font-semibold">
                            <FileText size={11} /> {nom}
                          </span>
                        ))}
                      </div>
                    )}
                    {(aperusParMessage.current.get(m.id) ?? []).length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {(aperusParMessage.current.get(m.id) ?? []).map((src, i) => (
                          <img key={i} src={src} alt="Photo jointe" className="h-16 w-16 rounded-xl border border-slate-950/20 object-cover" />
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div key={m.id} className="flex gap-3">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-cyan-400/15 text-cyan-300"><Sparkles size={14} /></span>
                  <div className="min-w-0 text-sm leading-relaxed text-slate-200">
                    <RenduTexte texte={m.content} />
                    <span className="block pt-1 text-[11px] text-slate-600">{dateFr(m.created_at)}</span>
                  </div>
                </div>
              )
            ))}
            {propositions.filter((p) => p.statut === 'en_attente').map((p) => (
              <div key={p.id} className="rounded-2xl border border-cyan-400/25 bg-cyan-400/[0.06] p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300">Action préparée par l'agent · {p.outil}</p>
                <p className="mt-1 text-sm text-slate-100">{p.resume}</p>
                {p.message && <p className="mt-2 whitespace-pre-wrap rounded-xl border border-cyan-300/20 bg-cyan-300/[0.05] px-3 py-2 text-xs leading-relaxed text-cyan-100">{p.message}</p>}
                <div className="mt-3 flex gap-2">
                  <button type="button" className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-400 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-300"
                    onClick={() => void confirmerProposition(p)}><Check size={13} /> Confirmer</button>
                  <button type="button" className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 px-3 py-1.5 text-xs text-slate-300 hover:border-rose-400/40 hover:text-rose-200"
                    onClick={() => void rejeterProposition(p)}><X size={13} /> Refuser</button>
                </div>
              </div>
            ))}
            {propositions.filter((p) => p.statut !== 'en_attente').map((p) => (
              <p key={p.id} className={cn('rounded-xl border px-3 py-2 text-xs',
                p.statut === 'rejetee' || p.statut === 'echouee' ? 'border-rose-400/20 bg-rose-400/[0.05] text-rose-200' : 'border-emerald-400/20 bg-emerald-400/[0.05] text-emerald-200')}>
                {p.statut === 'rejetee' ? 'Refusé : ' : p.statut === 'echouee' ? 'Échec : ' : 'Fait : '}{p.resume}{p.message ? ` — ${p.message}` : ''}
              </p>
            ))}
            {etape > 0 && (
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5" aria-live="polite">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-cyan-300">Progression de la tâche</p>
                <ol className="space-y-1.5">
                  {ETAPES_AGENT.map((libelle, i) => {
                    const numero = i + 1;
                    const fait = etape > numero;
                    const actif = etape === numero;
                    return (
                      <li key={libelle} className={`flex items-center gap-2 text-sm ${fait ? 'text-emerald-300' : actif ? 'text-slate-100' : 'text-slate-500'}`}>
                        {fait
                          ? <Check size={14} className="shrink-0" />
                          : actif
                            ? <Loader2 size={14} className="shrink-0 animate-spin text-cyan-300" />
                            : <span className="h-[14px] w-[14px] shrink-0 rounded-full border border-white/20" />}
                        {libelle}
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}
            {filLocalActif && (
              <p className="rounded-xl border border-cyan-400/25 bg-cyan-400/[0.06] px-4 py-2 text-xs text-cyan-100">
                Mode local actif : le fournisseur IA est indisponible, ces réponses sont calculées directement depuis vos données Business Grow (modules réels, datées du jour). Les actions préparées restent soumises à votre confirmation.
              </p>
            )}
            {erreur && <p className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-2 text-sm text-amber-100">{erreur}</p>}
          </div>
        </div>

        <div className="shrink-0 px-4 pb-4 sm:px-8">
          <div className="mx-auto max-w-3xl">
            <OperationsRapides workspaceId={workspaceId} apresAction={() => void chargerJournal()} />
            <AssistantVideoStudio
              invoices={bg && !bg.loading ? bg.invoices : []}
              produits={bg && !bg.loading ? bg.products : []}
              apresAction={() => void chargerJournal()}
              journaliserAction={(resume, enregistrementId) => {
                if (!workspaceId) return;
                void journaliser(workspaceId, {
                  resume, source: 'assistant-video-studio',
                  statut: enregistrementId ? 'executee' : 'proposee',
                  ...(enregistrementId ? { enregistrementId } : {}),
                });
              }}
            />
            <SuiviStudio workspaceId={workspaceId} apresAction={() => void chargerJournal()} cleRechargement={cleSuiviStudio} />
            {executions.length > 0 && (
              <div className="mb-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300">Tâches et exécutions de l’agent</p>
                  <button type="button" onClick={() => void chargerExecutions()} aria-label="Actualiser les exécutions"
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2 py-1 text-[11px] text-slate-300 hover:border-cyan-400/40">
                    <RefreshCw size={11} /> Actualiser
                  </button>
                </div>
                <ul className="space-y-2">
                  {executions.slice(0, 8).map((e) => {
                    const lib = libelleExecution(e);
                    const resume = typeof e.input_args?.summary === 'string' && e.input_args.summary.trim()
                      ? e.input_args.summary.trim()
                      : e.tool_name;
                    return (
                      <li key={e.id} className="text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="min-w-0">
                            <span className="block truncate font-medium text-slate-200">{resume}</span>
                            <span className="text-[11px] text-slate-500">{e.tool_name} · {dateFr(e.created_at)}</span>
                          </span>
                          <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] ${lib.ton}`}>{lib.texte}</span>
                        </div>
                        {e.status === 'failed' && e.error_message && (
                          <p className="pt-0.5 text-[11px] text-rose-300">{e.error_message}</p>
                        )}
                        {e.status === 'pending_approval' && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <span className="text-[11px] text-slate-500">En attente : confirmez ou refusez dans la carte de la conversation.</span>
                            {refusArme === e.id ? (
                              <button type="button" onClick={() => void refuserExecution(e)}
                                className="rounded-lg border border-rose-400/40 px-2 py-0.5 text-[11px] font-semibold text-rose-200 hover:bg-rose-400/10">
                                Confirmer le refus
                              </button>
                            ) : (
                              <button type="button" onClick={() => setRefusArme(e.id)}
                                className="rounded-lg border border-white/15 px-2 py-0.5 text-[11px] font-semibold text-slate-300 hover:border-rose-400/40 hover:text-rose-200">
                                Refuser (interrompre)
                              </button>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-1.5 text-[11px] text-slate-500">Journal réel et durable des lectures et propositions de l’agent sur cette conversation : les lectures s’exécutent seules, les écritures attendent votre validation dans les cartes. Le journal se ré-actualise seul tant qu’une tâche attend votre décision.</p>
              </div>
            )}
            {documentsJoints.length > 0 && (
              <div className="mb-2">
                <div className="flex flex-wrap gap-2">
                  {documentsJoints.map((doc, i) => (
                    <span key={`${doc.nom}-${i}`} className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-2.5 py-1.5 text-xs text-slate-200">
                      <FileText size={13} className="text-cyan-300" />
                      <span className="max-w-[180px] truncate">{doc.nom}</span>
                      <span className="text-slate-500">{doc.texte.length.toLocaleString('fr-FR')} car.</span>
                      <button type="button" aria-label={`Retirer ${doc.nom}`}
                        onClick={() => setDocumentsJoints((courants) => courants.filter((_, j) => j !== i))}
                        className="flex h-4 w-4 items-center justify-center rounded-full bg-white/10 text-white">
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                </div>
                <p className="pt-1 text-[11px] text-slate-500">Le texte extrait de ces documents est transmis à l’agent avec votre message. Les fichiers eux-mêmes ne sont pas conservés dans l’historique.</p>
              </div>
            )}
            {imagesJointes.length > 0 && (
              <div className="mb-2">
                <div className="flex flex-wrap gap-2">
                  {imagesJointes.map((im, i) => (
                    <span key={`${im.nom}-${i}`} className="relative h-14 w-14 overflow-hidden rounded-xl border border-white/15">
                      <img src={im.apercu} alt={im.nom} className="h-full w-full object-cover" />
                      <button type="button" aria-label={`Retirer ${im.nom}`}
                        onClick={() => setImagesJointes((courantes) => courantes.filter((_, j) => j !== i))}
                        className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-slate-950/70 text-white">
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                </div>
                <p className="pt-1 text-[11px] text-slate-500">Photos jointes : analysées par le modèle vision. Elles ne sont pas conservées dans l’historique du message.</p>
              </div>
            )}
            <div className="mb-2">
              <HelpHint title="Comment fonctionne l’agent">
                <p>L’agent lit vos données Business Grow (clients, créances, stock, tâches…) pour répondre et analyser. Quand il propose une action — relance, création de fiche, document, demande vidéo Studio — elle apparaît en <strong className="text-white">proposition</strong> : rien n’est exécuté sans votre confirmation.</p>
                <p className="mt-2">Vous pouvez joindre une photo ou un document (PDF, Word, Excel, CSV, texte) pour l’analyser avec votre demande. Les photos jointes sont analysées mais ne sont pas conservées dans l’historique du message.</p>
              </HelpHint>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); void envoyer(saisie, imagesJointes, documentsJoints); }}
              className="flex items-end gap-2 rounded-[26px] border border-white/10 bg-white/[0.04] p-2 pl-4 focus-within:border-cyan-400/50">
              <input ref={fichierPhotoRef} type="file" accept="image/*" multiple className="hidden"
                onChange={(e) => { void joindrePhotos(e.target.files); e.target.value = ''; }} />
              <button type="button" onClick={() => fichierPhotoRef.current?.click()} aria-label="Joindre une photo"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 text-slate-300 transition hover:border-cyan-400/50 hover:text-cyan-200">
                <ImagePlus size={17} />
              </button>
              <input ref={fichierDocRef} type="file" accept=".pdf,.docx,.xlsx,.csv,.tsv,.txt,.md,.json" multiple className="hidden"
                onChange={(e) => { void joindreDocuments(e.target.files); e.target.value = ''; }} />
              <button type="button" onClick={() => fichierDocRef.current?.click()} aria-label="Joindre un document (PDF, Word, Excel, CSV ou texte)"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 text-slate-300 transition hover:border-cyan-400/50 hover:text-cyan-200">
                <Paperclip size={17} />
              </button>
              <textarea value={saisie} onChange={(e) => setSaisie(e.target.value)} rows={1}
                placeholder="Demandez à votre agent… (relances, analyse, programme de demain)"
                className="max-h-28 min-w-0 flex-1 resize-none bg-transparent py-2 text-sm text-white outline-none placeholder:text-slate-500"
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void envoyer(saisie, imagesJointes, documentsJoints); } }} />
              {etatVocal === 'enregistrement' && (
                <span className="shrink-0 text-xs font-semibold text-red-300" aria-live="polite">
                  {Math.floor(dureeVocale / 60)}:{String(dureeVocale % 60).padStart(2, '0')}
                </span>
              )}
              <button type="button" onClick={() => (etatVocal === 'enregistrement' ? arreterVocal() : void demarrerVocal())}
                disabled={etatVocal === 'transcription' || envoi}
                aria-label={etatVocal === 'enregistrement' ? 'Arrêter l’enregistrement et transcrire' : 'Enregistrer un message vocal (dictée)'}
                className={etatVocal === 'enregistrement'
                  ? 'flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-500 text-white transition hover:bg-red-400'
                  : 'flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 text-slate-300 transition hover:border-cyan-400/50 hover:text-cyan-200 disabled:opacity-40'}>
                {etatVocal === 'transcription'
                  ? <Loader2 size={17} className="animate-spin" />
                  : etatVocal === 'enregistrement' ? <Square size={14} /> : <Mic size={17} />}
              </button>
              <button type="submit" disabled={envoi || (!saisie.trim() && !imagesJointes.length && !documentsJoints.length)} aria-label="Envoyer"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-cyan-400 text-slate-950 transition hover:bg-cyan-300 disabled:opacity-40">
                <ArrowUp size={17} />
              </button>
            </form>
            {noteVocale && <p className="pt-1.5 text-center text-[11px] text-cyan-300" aria-live="polite">{noteVocale}</p>}
            <p className="pt-2 text-center text-[11px] text-slate-600">
              L'agent travaille sur les données de votre entreprise, avec vos permissions. Vérifiez les montants avant de confirmer une action.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
