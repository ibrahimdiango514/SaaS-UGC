/**
 * SORAHNEX Connect — espace Réseaux sociaux, structuré en
 * sections A–E :
 *   A. Découvrir            — catalogue complet des plateformes (inventaire
 *                             `src/connect/social-platforms.ts`), recherche
 *                             et filtres par catégorie ;
 *   B. Mes comptes connectés — identité, état, reconnexion, déconnexion,
 *                             multi-comptes par plateforme ;
 *   C. Publications          — compositeur multi-réseaux, brouillons,
 *                             calendrier éditorial, historique, relances ;
 *   D. Statistiques          — performances de vos publications + métriques
 *                             des plateformes, filtrées (compte / réseau / période) ;
 *   E. Messages              — boîte de réception centralisée + réponses.
 *
 * Tout passe par l'Edge Function `sorahnex-connect` (clé plateforme
 * `ZERNIO_API_KEY` côté serveur uniquement — jamais ici). Si la clé ou le
 * service ne sont pas encore en place, le panneau l'affiche honnêtement
 * et ne simule rien : aucun compte « connecté » fictif, aucune publication
 * simulée, aucun chiffre inventé.
 *
 * Règles de confirmation : publier, programmer et répondre à un message
 * exigent une confirmation explicite dans l'interface, et l'Edge refuse
 * (`confirmed:true` obligatoire côté serveur). L'Agent IA et Studio ne
 * font que préparer des brouillons — jamais d'envoi automatique.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HelpHint } from '../components/HelpHint';
import {
  BarChart3, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, LayoutGrid,
  Link2, Loader2, MessageSquare, PenLine, RefreshCw, Search, Send, ShieldCheck,
  TriangleAlert, Users, XCircle,
} from 'lucide-react';
import { useRecords } from '../business/records/useRecords';
import { CONNECT_CATEGORIES, SOCIAL_CATEGORIES, connectionToData, texteClientSansNomFournisseur } from '../connect/model';
import {
  SOCIAL_CATEGORY_LIBELLES, SOCIAL_FAMILLE_LIBELLES, SOCIAL_PLATFORMS, plateformeParSlug,
  type SocialPlatformCategory,
} from '../connect/social-platforms';
import type { BGCharge } from './data';
import { BadgeStatut, Champ, Panneau, Vide, btnCyan, btnGhost, inputCls, ZoneTexte } from './ui';
import { cn } from '../components/ui';
import { appelerEdgeConnect, type ResultatEdge } from './Connect';
import { LogoReseau } from './social-logos';

type SectionSociale = 'A' | 'B' | 'C' | 'D' | 'E';

const SECTIONS: Array<{ cle: SectionSociale; libelle: string; icone: typeof LayoutGrid }> = [
  { cle: 'A', libelle: 'Découvrir', icone: LayoutGrid },
  { cle: 'B', libelle: 'Mes comptes', icone: Users },
  { cle: 'C', libelle: 'Publications', icone: PenLine },
  { cle: 'D', libelle: 'Statistiques', icone: BarChart3 },
  { cle: 'E', libelle: 'Messages', icone: MessageSquare },
];

interface CompteSocial {
  id: string;
  platform: string;
  username?: string;
  displayName?: string;
  status?: string;
  needsReconnection?: boolean;
  avatarUrl?: string;
  connectedAt?: string;
  createdAt?: string;
  created_at?: string;
  lastSyncedAt?: string;
  last_synced_at?: string;
}

interface PostServeur {
  id: string;
  zernio_post_id: string | null;
  external_id: string;
  source: string;
  content: string;
  media: Array<{ type: string; url: string }>;
  destinations: Array<{ platform: string; accountId: string }>;
  scheduled_for: string | null;
  status: string;
  error: string | null;
  created_at: string;
}

const STATUT_LIBELLES: Record<string, string> = {
  draft: 'Brouillon', scheduled: 'Programmée', publishing: 'Envoi…', published: 'Publiée',
  partial: 'Partielle', failed: 'Échouée', pending_approval: 'En attente de validation', cancelled: 'Annulée',
  brouillon: 'Brouillon préparé',
};
const STATUT_TONS: Record<string, 'emerald' | 'cyan' | 'amber' | 'rose'> = {
  published: 'emerald', scheduled: 'cyan', draft: 'amber', brouillon: 'amber',
  partial: 'amber', failed: 'rose', publishing: 'cyan', pending_approval: 'amber', cancelled: 'rose',
};
/** Libellés des statuts de COMPTE social (distincts des statuts de publication). */
const STATUT_COMPTE_LIBELLES: Record<string, string> = {
  connected: 'Connecté', disconnected: 'Déconnecté',
  parked: 'En pause', needs_reconnect: 'Reconnexion requise',
};

function typeMediaPour(url: string): 'image' | 'video' {
  return /\.(mp4|mov|webm|m4v)(\?|#|$)/i.test(url) ? 'video' : 'image';
}

function messageErreurEdge(res: ResultatEdge): string {
  const err = res.body.error as { message?: string } | undefined;
  const messageClient = texteClientSansNomFournisseur(err?.message);
  if (messageClient) return messageClient;
  if (res.status === 404) return 'Le service SORAHNEX Connect a répondu introuvable (404) : rien n’a été envoyé. Réessayez dans un instant.';
  return `Échec (HTTP ${res.status}). Réessayez dans un instant.`;
}

const PLATEFORMES_AVEC_AROBASE = new Set(['instagram', 'tiktok', 'twitter', 'threads', 'bluesky', 'telegram', 'youtube']);

/** Identifiant public formaté selon le réseau : @pseudo, numéro WhatsApp ou nom technique brut. */
function identifiantCompte(c: CompteSocial): string | undefined {
  const brut = c.username?.trim().replace(/^@+/, '');
  if (!brut) return undefined;
  return PLATEFORMES_AVEC_AROBASE.has(c.platform) ? `@${brut}` : brut;
}

function repliNomCompte(c: CompteSocial): string {
  switch (c.platform) {
    case 'facebook': return 'Page Facebook';
    case 'whatsapp': return 'Numéro WhatsApp Business';
    case 'youtube': return 'Chaîne YouTube';
    case 'googlebusiness': return 'Fiche d’établissement Google';
    case 'telegram': return 'Canal Telegram';
    case 'discord': return 'Serveur Discord';
    case 'slack': return 'Espace de travail Slack';
    case 'linkedin': return 'Profil ou page LinkedIn';
    default: return `Compte ${plateformeParSlug(c.platform)?.nom ?? c.platform}`;
  }
}

/** Nom réel du compte : nom de Page/chaîne/entreprise d’abord, puis pseudo ou numéro. */
function nomReelCompte(c: CompteSocial): string {
  const nomAffiche = c.displayName?.trim();
  const identifiant = identifiantCompte(c);
  if (nomAffiche && nomAffiche !== c.username?.trim() && nomAffiche !== identifiant) return nomAffiche;
  return identifiant ?? nomAffiche ?? repliNomCompte(c);
}

/** Complément distinctif quand le nom réel et l’identifiant coexistent (plusieurs comptes d’un même réseau). */
function detailCompte(c: CompteSocial): string | undefined {
  const nomAffiche = c.displayName?.trim();
  const identifiant = identifiantCompte(c);
  if (nomAffiche && identifiant && nomReelCompte(c) === nomAffiche && identifiant !== nomAffiche) return identifiant;
  return undefined;
}

function etiquetteCompte(c: CompteSocial): string {
  const nomReel = nomReelCompte(c);
  if (!c.displayName?.trim() && !identifiantCompte(c)) return nomReel;
  return `${plateformeParSlug(c.platform)?.nom ?? c.platform} · ${nomReel}`;
}

function dateConnexionCompte(c: CompteSocial): string | null {
  const brut = c.connectedAt ?? c.createdAt ?? c.created_at;
  if (!brut) return null;
  const date = new Date(brut);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).format(date);
}

/** Un compte déconnecté, en pause ou en reconnexion requise ne peut pas recevoir de publication. */
function compteUtilisable(c: CompteSocial): boolean {
  return c.status !== 'disconnected' && c.status !== 'parked'
    && c.needsReconnection !== true && c.status !== 'needs_reconnection';
}

interface ValidationIssue { severity?: string; platform?: string; message?: string; code?: string | null }
interface ValidationDest { platform?: string; accountId?: string; characters?: { count?: number; limit?: number } | null }

function formatNombre(v: unknown): string | null {
  if (typeof v === 'number' && Number.isFinite(v)) return new Intl.NumberFormat('fr-FR').format(v);
  if (typeof v === 'string' && /^\d+(\.\d+)?$/.test(v)) {
    const n = Number(v);
    if (Number.isFinite(n)) return new Intl.NumberFormat('fr-FR').format(n);
  }
  return null;
}

/** Lignes de métriques renvoyées par les plateformes, lues défensivement (forme variable selon les réseaux). */
function lignesMetriques(stats: Record<string, unknown> | null): Array<Record<string, unknown>> {
  if (!stats) return [];
  const estLigne = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
  const data = stats.data;
  if (Array.isArray(data)) return data.filter(estLigne);
  if (data && typeof data === 'object') {
    for (const v of Object.values(data as Record<string, unknown>)) {
      if (Array.isArray(v) && v.length > 0 && estLigne(v[0])) return v.filter(estLigne);
    }
  }
  return [];
}

/** Texte d’un commentaire de plateforme (champ variable selon les réseaux : lecture défensive). */
function texteCommentaire(c: Record<string, unknown>): string {
  const t = c.text ?? c.content ?? c.body ?? c.message;
  return typeof t === 'string' ? t : '';
}

/** Auteur d’un commentaire de plateforme (forme variable selon les réseaux : lecture défensive). */
function auteurCommentaire(c: Record<string, unknown>): string {
  const a = c.author as Record<string, unknown> | undefined;
  const nom = (typeof a?.name === 'string' && a.name) || (typeof a?.username === 'string' && a.username)
    || (typeof c.authorName === 'string' && c.authorName) || (typeof c.username === 'string' && c.username);
  return nom ? String(nom) : 'Auteur inconnu';
}

interface BrouillonRecu { texte: string; mediaUrl?: string; source?: string }

export function SocialPanel({ bg }: { bg: BGCharge }) {
  const workspaceId = bg.workspaceId;
  const connexionsStore = useRecords(CONNECT_CATEGORIES.connections, workspaceId);
  const brouillonsStore = useRecords(SOCIAL_CATEGORIES.posts, workspaceId);
  const [section, setSection] = useState<SectionSociale>('A');
  const [etatService, setEtatService] = useState<'chargement' | 'absent' | 'non_configure' | 'pret'>('chargement');
  const [messageService, setMessageService] = useState('');
  const [comptes, setComptes] = useState<CompteSocial[]>([]);
  const [posts, setPosts] = useState<PostServeur[]>([]);
  const [occupe, setOccupe] = useState(false);
  const [banniere, setBanniere] = useState<{ ok: boolean; texte: string } | null>(null);
  const [alerteWebhook, setAlerteWebhook] = useState<string | null>(null);
  const [compteGereId, setCompteGereId] = useState<string | null>(null);

  // Section A — catalogue
  const [recherche, setRecherche] = useState('');
  const [categorieFiltre, setCategorieFiltre] = useState<'toutes' | SocialPlatformCategory>('toutes');
  const [seulsConnectables, setSeulsConnectables] = useState(false);

  // Compositeur (section C)
  const [texte, setTexte] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [medias, setMedias] = useState<Array<{ type: 'image' | 'video'; url: string }>>([]);
  const [destinationsChoisies, setDestinationsChoisies] = useState<Set<string>>(new Set());
  const [mode, setMode] = useState<'now' | 'scheduled' | 'draft'>('now');
  const [dateProg, setDateProg] = useState('');
  const [cleIdempotence, setCleIdempotence] = useState(() => crypto.randomUUID());
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [televersement, setTeleversement] = useState(false);
  // Textes propres par compte (customContent officiel) + dernière vérification des plateformes.
  const [textesParCompte, setTextesParCompte] = useState<Record<string, string>>({});
  const [validation, setValidation] = useState<{ valid: boolean; issues: ValidationIssue[]; destinations: ValidationDest[] } | null>(null);
  const [calMois, setCalMois] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  // Boîte de réception (section E)
  const [conversations, setConversations] = useState<Array<Record<string, unknown>>>([]);
  const [conversationsChargees, setConversationsChargees] = useState(false);
  const [reponse, setReponse] = useState<Record<string, string>>({});
  const [convChoisie, setConvChoisie] = useState<string | null>(null);

  // Commentaires (section E, Phase 4)
  const [commentAccountId, setCommentAccountId] = useState<string>('');
  const [commentPostId, setCommentPostId] = useState<string>('');
  const [commentaires, setCommentaires] = useState<Array<Record<string, unknown>>>([]);
  const [commentairesCharges, setCommentairesCharges] = useState(false);
  const [reponseCommentaire, setReponseCommentaire] = useState<Record<string, string>>({});
  const [reponsePrivee, setReponsePrivee] = useState<Record<string, string>>({});

  // Statistiques (section D)
  const [stats, setStats] = useState<Record<string, unknown> | null>(null);
  const [filtreReseau, setFiltreReseau] = useState<string>('tous');
  const [filtreCompte, setFiltreCompte] = useState<string>('tous');
  const [filtrePeriode, setFiltrePeriode] = useState<'7' | '30' | '90' | 'tout'>('tout');

  const profilActif = useMemo(
    () => connexionsStore.records.some((r) => (r.data as { provider?: string }).provider === 'zernio'),
    [connexionsStore.records],
  );

  const brouillonsLocaux = useMemo(
    () => brouillonsStore.records
      .map((r) => r.data)
      .filter((d) => (d.status === 'brouillon' || d.statut === 'brouillon') && !d.zernioPostId),
    [brouillonsStore.records],
  );

  const chargerComptesEtPosts = useCallback(async (): Promise<CompteSocial[]> => {
    if (!workspaceId) return [];
    const [accRes, postsRes] = await Promise.all([
      appelerEdgeConnect('zernio.accounts.list', { workspaceId }),
      appelerEdgeConnect('zernio.posts.list', { workspaceId }),
    ]);
    let frais: CompteSocial[] = [];
    if (accRes.ok) {
      frais = (accRes.body.accounts ?? []) as CompteSocial[];
      setComptes(frais);
      setEtatService('pret');
    }
    if (postsRes.ok) setPosts((postsRes.body.posts ?? []) as PostServeur[]);
    return frais;
  }, [workspaceId]);

  useEffect(() => {
    let annule = false;
    (async () => {
      // Brouillon reçu de Studio (bouton « Publier sur les réseaux ») ou de l'Agent IA.
      try {
        const brut = localStorage.getItem('sorahnex.socialDraft');
        if (brut) {
          const d = JSON.parse(brut) as BrouillonRecu;
          if (d.texte) setTexte(d.texte.slice(0, 5000));
          // Le service ne peut joindre qu’un média HTTPS public : tout autre lien
          // (aperçu local blob:, etc.) est écarté et dit, jamais envoyé en douce.
          const mediaRefuse = !!d.mediaUrl && !d.mediaUrl.startsWith('https://');
          if (d.mediaUrl && !mediaRefuse) setMedias([{ type: typeMediaPour(d.mediaUrl), url: d.mediaUrl }]);
          localStorage.removeItem('sorahnex.socialDraft');
          if (!annule) {
            const origine = d.source === 'agent'
              ? 'Publication préparée par l’Agent IA'
              : 'Contenu reçu de SORAHNEX Studio';
            setBanniere({ ok: true, texte: mediaRefuse
              ? `${origine} : le texte est chargé dans le compositeur, mais le média n’était pas une URL HTTPS publique — il n’a pas été repris. Ajoutez un média HTTPS ou téléversez le fichier avant de confirmer.`
              : `${origine} : il est chargé dans le compositeur (section Publications) — vérifiez-le puis confirmez l’envoi.` });
            setSection('C');
          }
          // Pas de retour anticipé : la détection du service continue ci-dessous (Phase 4).
        }
      } catch { /* handoff optionnel */ }

      const res = await appelerEdgeConnect('zernio.status', {});
      if (annule) return;
      if (res.status === 404) {
        setEtatService('absent');
        setMessageService('Le service SORAHNEX Connect ne répond pas sur ce serveur pour le moment. Les réseaux sociaux seront disponibles dès son retour — rien n’est simulé en attendant.');
        return;
      }
      if (!res.ok || res.body.configured !== true) {
        setEtatService('non_configure');
        setMessageService('Le service des réseaux sociaux n’est pas encore configuré côté serveur SORAHNEX. Aucune clé n’est attendue de votre part, côté entreprise.');
        return;
      }
      if (res.body.reachable === false) {
        setEtatService('non_configure');
        setMessageService(`Les réseaux sociaux sont configurés mais injoignables pour le moment${typeof res.body.message === 'string' ? ` : ${texteClientSansNomFournisseur(res.body.message)}` : ''}. Réessayez dans un instant.`);
        return;
      }
      setEtatService('pret');
      await chargerComptesEtPosts();
    })();
    return () => { annule = true; };
  }, [chargerComptesEtPosts]);

  /**
   * Webhook temps réel des réseaux sociaux : création automatique côté serveur (une seule
   * fois, idempotent — le serveur liste d'abord). Best-effort : un échec
   * n'empêche jamais l'activation, mais il est SIGNALÉ ici — jamais avalé en
   * silence — et journalisé côté serveur (journal des connexions).
   */
  const assurerWebhook = useCallback(async (): Promise<void> => {
    if (!workspaceId) return;
    try {
      const r = await appelerEdgeConnect('zernio.webhook.ensure', { workspaceId });
      if (r.ok && r.body.configured === true) { setAlerteWebhook(null); return; }
      const msg = texteClientSansNomFournisseur(typeof r.body.message === 'string' ? r.body.message : '');
      setAlerteWebhook(msg
        ? `Alertes temps réel indisponibles pour le moment : ${msg} Les statuts resteront actualisables manuellement (« Actualiser les comptes », bouton Actualiser sur une publication).`
        : 'Alertes temps réel non confirmées : les statuts resteront actualisables manuellement. Rouvrir cet écran réessaiera automatiquement.');
    } catch {
      setAlerteWebhook('Alertes temps réel non confirmées (réseau) : les statuts resteront actualisables manuellement. Rouvrir cet écran réessaiera automatiquement.');
    }
  }, [workspaceId]);

  /** Crée l’espace réseaux sociaux côté serveur + le miroir local. Retourne le succès (sans gérer `occupe`). */
  const activationInterne = useCallback(async (): Promise<boolean> => {
    if (!workspaceId) return false;
    setBanniere(null);
    try {
      const res = await appelerEdgeConnect('zernio.profile.ensure', { workspaceId, label: 'Réseaux sociaux' });
      if (!res.ok) { setBanniere({ ok: false, texte: messageErreurEdge(res) }); return false; }
      // Webhook temps réel de la plateforme : créé automatiquement à la
      // première activation ; en cas d'échec, une alerte visible l'indique
      // (jamais d'échec avalé en silence) sans bloquer l'activation.
      await assurerWebhook();
      const now = new Date().toISOString();
      await connexionsStore.create(connectionToData({
        provider: 'zernio', label: 'Réseaux sociaux', status: 'connected',
        externalLabel: 'Profil réseaux sociaux actif', metadata: { plateforme: 'réseaux sociaux' },
      }, now));
      await chargerComptesEtPosts();
      return true;
    } catch {
      setBanniere({ ok: false, texte: 'L’activation a échoué (réseau). Réessayez dans un instant.' });
      return false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId, chargerComptesEtPosts]);

  // Auto-réparation du webhook : profil déjà actif (miroir local présent) et
  // service prêt → on revérifie le webhook une fois par ouverture du panneau
  // (le serveur liste d'abord : aucune création en double). Couvre un échec
  // transitoire lors de la première activation.
  const webhookVerifieRef = useRef(false);
  useEffect(() => {
    if (etatService !== 'pret' || !profilActif || webhookVerifieRef.current) return;
    webhookVerifieRef.current = true;
    void assurerWebhook();
  }, [etatService, profilActif, assurerWebhook]);

  const activerProfil = async () => {
    if (occupe) return;
    setOccupe(true);
    try {
      if (await activationInterne()) {
        setBanniere({ ok: true, texte: 'Votre espace réseaux sociaux est actif. Connectez maintenant vos comptes ci-dessous (section Découvrir).' });
      }
    } finally { setOccupe(false); }
  };

  // Surveillance du retour OAuth : après l'ouverture de la fenêtre
  // d'autorisation, on interroge périodiquement la liste des comptes du
  // serveur (via l'Edge, qui resynchronise depuis le service) et on bascule en
  // section B dès que le compte apparaît — sans obliger à cliquer manuellement.
  const surveillanceRef = useRef(0);
  useEffect(() => () => { surveillanceRef.current++; }, []);
  const surveillerConnexion = async (slug: string, avantN: number, avaitReconnexion: boolean) => {
    const jeton = ++surveillanceRef.current;
    for (let i = 0; i < 10; i++) {
      await new Promise((r) => setTimeout(r, 6000));
      if (surveillanceRef.current !== jeton) return;
      const frais = await chargerComptesEtPosts();
      if (surveillanceRef.current !== jeton) return;
      const deLaPlateforme = frais.filter((c) => c.platform === slug);
      const recoEncore = deLaPlateforme.some((c) => c.needsReconnection === true || c.status === 'needs_reconnection');
      const reconnecte = avaitReconnexion && deLaPlateforme.length > 0 && !recoEncore;
      if (deLaPlateforme.length > avantN || reconnecte) {
        setBanniere({ ok: true, texte: 'Connexion détectée : votre compte apparaît dans « Mes comptes » (section B) et dans le compositeur.' });
        setSection('B');
        return;
      }
    }
  };

  const connecterPlateforme = async (slug: string) => {
    if (!workspaceId || occupe) return;
    setOccupe(true);
    setBanniere(null);
    const avant = comptes.filter((c) => c.platform === slug);
    const avantReco = avant.some((c) => c.needsReconnection === true || c.status === 'needs_reconnection');
    try {
      if (!profilActif && !(await activationInterne())) return;
      const res = await appelerEdgeConnect('zernio.connect.start', { workspaceId, platform: slug });
      if (!res.ok) { setBanniere({ ok: false, texte: messageErreurEdge(res) }); return; }
      const authUrl = res.body.authUrl as string;
      window.open(authUrl, '_blank', 'noopener,noreferrer');
      setBanniere({ ok: true, texte: 'Fenêtre de connexion ouverte : terminez l’autorisation là-bas (sélection du compte incluse si le réseau la demande). Cette page détectera l’arrivée du compte ; sinon, cliquez sur « Actualiser les comptes » (section B).' });
      void surveillerConnexion(slug, avant.length, avantReco);
    } catch {
      setBanniere({ ok: false, texte: 'La connexion a échoué (réseau). Réessayez dans un instant.' });
    } finally { setOccupe(false); }
  };

  const deconnecterCompte = async (account: CompteSocial) => {
    if (!workspaceId || occupe) return;
    setOccupe(true);
    try {
      const res = await appelerEdgeConnect('zernio.accounts.disconnect', { workspaceId, accountId: account.id });
      if (!res.ok) { setBanniere({ ok: false, texte: messageErreurEdge(res) }); return; }
      setBanniere({ ok: true, texte: `Compte ${etiquetteCompte(account)} déconnecté.` });
      await chargerComptesEtPosts();
    } catch {
      setBanniere({ ok: false, texte: 'La déconnexion a échoué (réseau).' });
    } finally { setOccupe(false); }
  };

  const televerserFichier = async (file: File) => {
    if (!workspaceId) return;
    setTeleversement(true);
    setBanniere(null);
    try {
      const prep = await appelerEdgeConnect('zernio.media.prepare', { workspaceId, filename: file.name, contentType: file.type || 'application/octet-stream' });
      if (!prep.ok) { setBanniere({ ok: false, texte: messageErreurEdge(prep) }); return; }
      const uploadUrl = prep.body.uploadUrl as string;
      const uploadId = prep.body.uploadId as string;
      const put = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Type': file.type || 'application/octet-stream' }, body: file });
      if (!put.ok) { setBanniere({ ok: false, texte: `Téléversement refusé par le service des réseaux sociaux (HTTP ${put.status}).` }); return; }
      const done = await appelerEdgeConnect('zernio.media.complete', { workspaceId, uploadId });
      if (!done.ok || !done.body.url) { setBanniere({ ok: false, texte: messageErreurEdge(done) }); return; }
      setMedias((m) => [...m, { type: (file.type.startsWith('video') ? 'video' : 'image') as 'image' | 'video', url: done.body.url as string }].slice(0, 10));
    } catch {
      setBanniere({ ok: false, texte: 'Le téléversement a échoué (réseau).' });
    } finally { setTeleversement(false); }
  };

  const preparerEnvoi = () => {
    const dests = comptes.filter((c) => destinationsChoisies.has(c.id) && compteUtilisable(c));
    if (dests.length === 0) { setBanniere({ ok: false, texte: 'Choisissez au moins un compte connecté de destination.' }); return; }
    if (mode !== 'draft' && !texte.trim() && medias.length === 0) { setBanniere({ ok: false, texte: 'Écrivez un texte ou ajoutez un média.' }); return; }
    if (mode === 'scheduled' && !dateProg) { setBanniere({ ok: false, texte: 'Choisissez une date et une heure de programmation.' }); return; }
    // Contrôle local des médias obligatoires (même règle que le serveur) :
    // refus clair AVANT confirmation plutôt qu'un échec opaque côté réseau.
    const exigeMedia = dests.filter((c) => plateformeParSlug(c.platform)?.mediaRequis);
    if (exigeMedia.length > 0 && medias.length === 0) {
      const noms = [...new Set(exigeMedia.map((c) => plateformeParSlug(c.platform)?.nom ?? c.platform))].join(', ');
      setBanniere({ ok: false, texte: `${noms} exige une image ou une vidéo : ajoutez un média avant de confirmer.` });
      return;
    }
    const resume = dests.map((c) => etiquetteCompte(c)).join(', ');
    const quand = mode === 'draft' ? 'en brouillon' : mode === 'scheduled' ? `le ${dateProg.replace('T', ' à ')}` : 'maintenant';
    setConfirmation(`Confirmer : ${mode === 'draft' ? 'enregistrer un brouillon' : 'publier'} ${quand} sur ${resume} ?`);
  };

  const verifierPublication = async () => {
    if (!workspaceId || occupe) return;
    const dests = comptes.filter((c) => destinationsChoisies.has(c.id) && compteUtilisable(c))
      .map((c) => ({
        platform: c.platform, accountId: c.id,
        customContent: (textesParCompte[c.id] ?? '').trim() || undefined,
      }));
    if (dests.length === 0) { setBanniere({ ok: false, texte: 'Choisissez au moins un compte connecté de destination.' }); return; }
    setOccupe(true);
    try {
      const res = await appelerEdgeConnect('zernio.posts.validate', {
        workspaceId, content: texte, mediaItems: medias, destinations: dests, mode,
        scheduledFor: mode === 'scheduled' ? dateProg : undefined,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || undefined,
      });
      if (!res.ok) { setBanniere({ ok: false, texte: messageErreurEdge(res) }); return; }
      setValidation({
        valid: res.body.valid === true,
        issues: (res.body.issues ?? []) as ValidationIssue[],
        destinations: (res.body.destinations ?? []) as ValidationDest[],
      });
    } catch {
      setBanniere({ ok: false, texte: 'La vérification a échoué (réseau).' });
    } finally { setOccupe(false); }
  };

  const confirmerEnvoi = async () => {
    if (!workspaceId || occupe) return;
    setOccupe(true);
    setConfirmation(null);
    try {
      const dests = comptes.filter((c) => destinationsChoisies.has(c.id) && compteUtilisable(c))
        .map((c) => ({
          platform: c.platform, accountId: c.id,
          customContent: (textesParCompte[c.id] ?? '').trim() || undefined,
        }));
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
      const res = await appelerEdgeConnect('zernio.posts.create', {
        workspaceId, confirmed: true, idempotencyKey: cleIdempotence,
        content: texte, mediaItems: medias, destinations: dests, mode,
        scheduledFor: mode === 'scheduled' ? dateProg : undefined,
        timezone: tz, source: 'connect',
      });
      if (!res.ok && res.status !== 200) { setBanniere({ ok: false, texte: messageErreurEdge(res) }); return; }
      const warns = (Array.isArray(res.body.warnings) ? res.body.warnings : [])
        .map((w) => String((w as { message?: unknown })?.message ?? w)).filter(Boolean);
      setBanniere({ ok: true, texte: (res.body.duplicate ? 'Cette publication existe déjà (doublon évité).' : 'Publication envoyée. Son statut se mettra à jour automatiquement dès que le réseau le signalera.') + (warns.length > 0 ? ` Avertissements : ${texteClientSansNomFournisseur(warns.join(' '))}` : '') });
      setTexte(''); setMedias([]); setMediaUrl(''); setDestinationsChoisies(new Set()); setTextesParCompte({}); setValidation(null);
      setCleIdempotence(crypto.randomUUID());
      await chargerComptesEtPosts();
    } catch {
      setBanniere({ ok: false, texte: 'L’envoi a échoué (réseau). Réessayez — la même clé d’idempotence évitera tout doublon.' });
    } finally { setOccupe(false); }
  };

  const relancerPost = async (post: PostServeur) => {
    if (!workspaceId || occupe) return;
    setOccupe(true);
    try {
      // Relance officielle : POST /v2/posts/{id}/retries (le serveur
      // réessaie uniquement les destinations échouées, sans republier ce
      // qui a déjà réussi).
      const res = await appelerEdgeConnect('zernio.posts.retry', { workspaceId, localId: post.id });
      if (!res.ok) { setBanniere({ ok: false, texte: messageErreurEdge(res) }); return; }
      setBanniere({ ok: true, texte: 'Destinations échouées relancées.' });
      await chargerComptesEtPosts();
    } catch {
      setBanniere({ ok: false, texte: 'La relance a échoué (réseau).' });
    } finally { setOccupe(false); }
  };

  const actualiserPost = async (post: PostServeur) => {
    if (!workspaceId || occupe) return;
    setOccupe(true);
    try {
      const res = await appelerEdgeConnect('zernio.posts.refresh', { workspaceId, localId: post.id });
      if (!res.ok) { setBanniere({ ok: false, texte: messageErreurEdge(res) }); return; }
      await chargerComptesEtPosts();
    } catch {
      setBanniere({ ok: false, texte: 'L’actualisation a échoué (réseau).' });
    } finally { setOccupe(false); }
  };

  const chargerStats = async () => {
    if (!workspaceId || occupe) return;
    setOccupe(true);
    try {
      // Filtres transmis au service (une seule portée : compte OU profil+réseau,
      // fenêtre fromDate/toDate — doc métriques officielle).
      const args: Record<string, unknown> = { workspaceId, limit: 50 };
      if (filtreCompte !== 'tous') args.accountId = filtreCompte;
      else if (filtreReseau !== 'tous') args.platform = filtreReseau;
      if (filtrePeriode !== 'tout') {
        const jours = Number(filtrePeriode);
        const isoJour = (d: Date) => d.toISOString().slice(0, 10);
        args.fromDate = isoJour(new Date(Date.now() - jours * 86400000));
        args.toDate = isoJour(new Date());
      }
      const res = await appelerEdgeConnect('zernio.analytics.posts', args);
      if (!res.ok) { setBanniere({ ok: false, texte: messageErreurEdge(res) }); return; }
      setStats((res.body.data ?? {}) as Record<string, unknown>);
    } catch {
      setBanniere({ ok: false, texte: 'Les statistiques n’ont pas pu être chargées (réseau).' });
    } finally { setOccupe(false); }
  };

  const chargerConversations = async () => {
    if (!workspaceId || occupe) return;
    setOccupe(true);
    try {
      const res = await appelerEdgeConnect('zernio.inbox.conversations', { workspaceId, limit: 50 });
      if (!res.ok) { setBanniere({ ok: false, texte: messageErreurEdge(res) }); return; }
      setConversations((res.body.conversations ?? []) as Array<Record<string, unknown>>);
      setConversationsChargees(true);
    } catch {
      setBanniere({ ok: false, texte: 'La boîte de réception n’a pas pu être chargée (réseau).' });
    } finally { setOccupe(false); }
  };

  const envoyerReponse = async (convId: string) => {
    if (!workspaceId || occupe) return;
    const message = (reponse[convId] ?? '').trim();
    if (!message) return;
    setOccupe(true);
    try {
      const res = await appelerEdgeConnect('zernio.inbox.reply', { workspaceId, conversationId: convId, message, confirmed: true });
      if (!res.ok) { setBanniere({ ok: false, texte: messageErreurEdge(res) }); return; }
      setReponse((r) => ({ ...r, [convId]: '' }));
      setBanniere({ ok: true, texte: 'Réponse envoyée.' });
    } catch {
      setBanniere({ ok: false, texte: 'L’envoi de la réponse a échoué (réseau).' });
    } finally { setOccupe(false); }
  };

  const comptesCommentaires = comptes.filter((c) => plateformeParSlug(c.platform)?.commentaires && compteUtilisable(c));

  const chargerCommentaires = async () => {
    if (!workspaceId || occupe || !commentAccountId) return;
    setOccupe(true);
    try {
      const res = await appelerEdgeConnect('zernio.comments.list', {
        workspaceId, accountId: commentAccountId,
        postId: commentPostId || undefined,
      });
      if (!res.ok) { setBanniere({ ok: false, texte: messageErreurEdge(res) }); return; }
      setCommentaires((res.body.comments ?? []) as Array<Record<string, unknown>>);
      setCommentairesCharges(true);
    } catch {
      setBanniere({ ok: false, texte: 'Les commentaires n’ont pas pu être chargés (réseau).' });
    } finally { setOccupe(false); }
  };

  const envoyerReponseCommentaire = async (commentId: string, privee: boolean) => {
    if (!workspaceId || occupe) return;
    const saisie = privee ? (reponsePrivee[commentId] ?? '') : (reponseCommentaire[commentId] ?? '');
    const text = saisie.trim();
    if (!text) return;
    setOccupe(true);
    try {
      const res = await appelerEdgeConnect(privee ? 'zernio.comments.privateReply' : 'zernio.comments.reply', {
        workspaceId, commentId, text, confirmed: true,
      });
      if (!res.ok) { setBanniere({ ok: false, texte: messageErreurEdge(res) }); return; }
      if (privee) setReponsePrivee((r) => ({ ...r, [commentId]: '' }));
      else setReponseCommentaire((r) => ({ ...r, [commentId]: '' }));
      setBanniere({ ok: true, texte: privee ? 'Réponse privée envoyée à l’auteur du commentaire.' : 'Réponse publiée dans le fil du commentaire.' });
    } catch {
      setBanniere({ ok: false, texte: 'L’envoi de la réponse a échoué (réseau).' });
    } finally { setOccupe(false); }
  };

  const comptesParPlateforme = (slug: string) => comptes.filter((c) => c.platform === slug);

  // Comptes regroupés par réseau (ordre du catalogue, puis réseaux inconnus) :
  // plusieurs comptes d’un même réseau restent distinguables par leur nom réel.
  const groupesComptes: Array<{ slug: string; def: ReturnType<typeof plateformeParSlug>; items: CompteSocial[] }> = [
    ...SOCIAL_PLATFORMS.map((def) => ({ slug: def.slug, def, items: comptesParPlateforme(def.slug) })).filter((g) => g.items.length > 0),
    ...[...new Set(comptes.map((c) => c.platform).filter((slug) => !plateformeParSlug(slug)))].sort().map((slug) => ({ slug, def: undefined, items: comptesParPlateforme(slug) })),
  ];

  const choisirComptePourPublication = (c: CompteSocial) => {
    setDestinationsChoisies((prev) => new Set(prev).add(c.id));
    setCompteGereId(null);
    setSection('C');
  };
  const voirStatistiquesCompte = (c: CompteSocial) => {
    setFiltreReseau(c.platform);
    setFiltreCompte(c.id);
    setCompteGereId(null);
    setSection('D');
  };
  const ouvrirInteractionsCompte = (c: CompteSocial) => {
    if (plateformeParSlug(c.platform)?.commentaires) setCommentAccountId(c.id);
    setCompteGereId(null);
    setSection('E');
  };
  const pret = etatService === 'pret';

  // --- Section A : catalogue filtré -------------------------------------
  const plateformesAffichees = SOCIAL_PLATFORMS.filter((p) => {
    if (categorieFiltre !== 'toutes' && p.categorie !== categorieFiltre) return false;
    if (seulsConnectables && !p.connectable) return false;
    const q = recherche.trim().toLowerCase();
    return !q || p.nom.toLowerCase().includes(q) || p.slug.includes(q) || p.accroche.toLowerCase().includes(q);
  });
  const categoriesPresentes = useMemo(
    () => [...new Set(SOCIAL_PLATFORMS.map((p) => p.categorie))],
    [],
  );

  // --- Section C : calendrier éditorial ---------------------------------
  const programmeesParJour = useMemo(() => {
    const map = new Map<string, PostServeur[]>();
    for (const p of posts) {
      if ((p.status === 'scheduled' || p.status === 'draft') && p.scheduled_for) {
        const jour = p.scheduled_for.slice(0, 10);
        map.set(jour, [...(map.get(jour) ?? []), p]);
      }
    }
    return map;
  }, [posts]);
  const joursCalendrier = (() => {
    const annee = calMois.getFullYear();
    const mois = calMois.getMonth();
    const nbJours = new Date(annee, mois + 1, 0).getDate();
    const premier = new Date(annee, mois, 1).getDay();
    const decalage = (premier + 6) % 7; // lundi en premier
    const cellules: Array<{ jour: number | null; cle: string }> = [];
    for (let i = 0; i < decalage; i++) cellules.push({ jour: null, cle: `vide-${i}` });
    for (let j = 1; j <= nbJours; j++) {
      const cle = `${annee}-${String(mois + 1).padStart(2, '0')}-${String(j).padStart(2, '0')}`;
      cellules.push({ jour: j, cle });
    }
    return cellules;
  })();

  // --- Section D : agrégats locaux filtrés -------------------------------
  const postsFiltres = useMemo(() => {
    const jours = filtrePeriode === 'tout' ? null : Number(filtrePeriode);
    const depuis = jours ? Date.now() - jours * 24 * 3600_000 : null;
    return posts.filter((p) => {
      if (depuis && new Date(p.created_at).getTime() < depuis) return false;
      const dests = p.destinations ?? [];
      if (filtreReseau !== 'tous' && !dests.some((d) => d.platform === filtreReseau)) return false;
      if (filtreCompte !== 'tous' && !dests.some((d) => d.accountId === filtreCompte)) return false;
      return true;
    });
  }, [posts, filtreReseau, filtreCompte, filtrePeriode]);

  const agregats = useMemo(() => {
    const parPlateforme = new Map<string, { total: number; publiees: number; echouees: number }>();
    let publiees = 0;
    let programmees = 0;
    let enEchec = 0;
    for (const p of postsFiltres) {
      if (p.status === 'published') publiees++;
      if (p.status === 'scheduled') programmees++;
      if (p.status === 'failed' || p.status === 'partial') enEchec++;
      for (const d of p.destinations ?? []) {
        const cur = parPlateforme.get(d.platform) ?? { total: 0, publiees: 0, echouees: 0 };
        cur.total++;
        if (p.status === 'published') cur.publiees++;
        if (p.status === 'failed' || p.status === 'partial') cur.echouees++;
        parPlateforme.set(d.platform, cur);
      }
    }
    return { total: postsFiltres.length, publiees, programmees, enEchec, parPlateforme };
  }, [postsFiltres]);

  const metriquesPlateformes = lignesMetriques(stats);

  const renderSectionA = () => (
    <Panneau titre="A · Découvrir — catalogue des plateformes">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            className={cn(inputCls, 'pl-9')}
            type="search"
            placeholder="Rechercher une plateforme (ex. Instagram, vidéo, clavardage)…"
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            aria-pressed={categorieFiltre === 'toutes'}
            onClick={() => setCategorieFiltre('toutes')}
            className={cn('rounded-full px-3 py-1 text-xs font-semibold transition', categorieFiltre === 'toutes' ? 'bg-cyan-400 text-slate-950' : 'bg-white/[0.06] text-slate-300 hover:bg-white/[0.1]')}
          >
            Toutes les catégories
          </button>
          {categoriesPresentes.map((cat) => (
            <button
              key={cat}
              type="button"
              aria-pressed={categorieFiltre === cat}
              onClick={() => setCategorieFiltre(categorieFiltre === cat ? 'toutes' : cat)}
              className={cn('rounded-full px-3 py-1 text-xs font-semibold transition', categorieFiltre === cat ? 'bg-cyan-400 text-slate-950' : 'bg-white/[0.06] text-slate-300 hover:bg-white/[0.1]')}
            >
              {SOCIAL_CATEGORY_LIBELLES[cat]}
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-pressed={seulsConnectables}
          onClick={() => setSeulsConnectables((v) => !v)}
          className={cn('rounded-full px-3 py-1 text-xs font-semibold transition', seulsConnectables ? 'bg-emerald-400 text-slate-950' : 'bg-white/[0.06] text-slate-300 hover:bg-white/[0.1]')}
        >
          Connectables uniquement
        </button>
      </div>

      {plateformesAffichees.length === 0 ? (
        <Vide texte="Aucune plateforme ne correspond à ces filtres. Élargissez la recherche ou retirez les filtres." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {plateformesAffichees.map((p) => {
            const lies = comptesParPlateforme(p.slug);
            const capacites = [
              p.programmation ? 'Programmation' : null,
              p.statistiques ? 'Statistiques' : null,
              p.commentaires ? 'Commentaires' : null,
              p.messagesPrives ? 'Messages privés' : null,
            ].filter(Boolean) as string[];
            return (
              <article key={p.slug} className="flex flex-col rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4">
                <div className="flex items-start gap-3">
                  <LogoReseau slug={p.slug} couleur={p.couleur} taille={42} />
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-semibold text-white">{p.nom}</h3>
                    <p className="text-[11px] uppercase tracking-wider text-slate-500">{SOCIAL_CATEGORY_LIBELLES[p.categorie]} · {SOCIAL_FAMILLE_LIBELLES[p.famille]}</p>
                  </div>
                  {lies.length > 0
                    ? <BadgeStatut texte={`${lies.length} connecté(s)`} ton="emerald" />
                    : p.connectable
                      ? <BadgeStatut texte="Disponible" ton="cyan" />
                      : <BadgeStatut texte="Bientôt" ton="amber" />}
                </div>
                <p className="mt-2.5 text-xs leading-relaxed text-slate-400">{p.accroche}</p>
                {capacites.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1">
                    {capacites.map((c) => (
                      <span key={c} className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-slate-300">{c}</span>
                    ))}
                    {p.mediaRequis && (
                      <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-medium text-amber-200">Média requis</span>
                    )}
                  </div>
                )}
                {p.operations.length > 0 && (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-[11px] font-medium text-cyan-300">Opérations prises en charge ({p.operations.length})</summary>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] leading-relaxed text-slate-400">
                      {p.operations.map((op) => <li key={op}>{op}</li>)}
                    </ul>
                  </details>
                )}
                {p.selection && <p className="mt-2 text-[11px] leading-relaxed text-slate-500">{p.selection}</p>}
                {p.restriction && (
                  <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-amber-200/90">
                    <TriangleAlert size={13} className="mt-0.5 shrink-0" /> {p.restriction}
                  </p>
                )}
                <div className="mt-auto pt-3">
                  {p.connectable ? (
                    <button
                      type="button"
                      disabled={occupe || !pret}
                      onClick={() => void connecterPlateforme(p.slug)}
                      className="flex items-center gap-1.5 rounded-full bg-cyan-400 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:opacity-40"
                      title={pret ? undefined : 'Service pas encore en ligne sur ce serveur'}
                    >
                      <Link2 size={13} /> {lies.length > 0 ? 'Connecter un autre compte' : 'Connecter mon compte'}
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-slate-500">
                      Non connectable pour le moment
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
      <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
        Catalogue des plateformes prises en charge par SORAHNEX (réseaux sociaux et canaux de discussion).
        Une plateforme marquée « Non connectable » n’est jamais proposée à la connexion.
      </p>
    </Panneau>
  );

  const renderSectionB = () => (
    <Panneau titre="B · Mes comptes connectés">
      {!profilActif && (
        <div className="mb-4 rounded-xl border border-cyan-400/25 bg-cyan-400/[0.06] px-3 py-3">
          <p className="text-sm leading-relaxed text-cyan-50">
            SORAHNEX va créer un espace réseaux sociaux dédié à votre entreprise, puis vous connecterez
            vos comptes via les écrans officiels de chaque réseau (section A · Découvrir).
          </p>
          <button type="button" disabled={occupe} onClick={() => void activerProfil()} className={cn(btnCyan, 'mt-3 flex items-center gap-2 disabled:opacity-40')}>
            {occupe ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} Activer mes réseaux sociaux
          </button>
        </div>
      )}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500">
          {comptes.length > 0
            ? `${comptes.length} compte${comptes.length > 1 ? 's' : ''} connecté${comptes.length > 1 ? 's' : ''} sur ${groupesComptes.length} réseau${groupesComptes.length > 1 ? 'x' : ''}`
            : 'Vos comptes apparaîtront ici dès leur première connexion.'}
        </p>
        <button type="button" disabled={occupe} onClick={() => void chargerComptesEtPosts()} className={cn(btnGhost, 'flex items-center gap-2 text-xs disabled:opacity-40')}>
          <RefreshCw size={13} /> Actualiser les comptes
        </button>
      </div>
      {comptes.length === 0 ? (
        <Vide texte="Aucun compte connecté pour le moment. Choisissez une plateforme dans la section Découvrir, puis « Connecter mon compte »." />
      ) : (
        <div className="space-y-5">
          {groupesComptes.map(({ slug, def, items }) => {
            const utilisables = items.filter(compteUtilisable).length;
            return (
              <section key={slug} aria-label={def?.nom ?? slug}>
                <div className="mb-2.5 flex flex-wrap items-center gap-2.5">
                  <LogoReseau slug={slug} couleur={def?.couleur ?? '#334155'} taille={34} />
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-semibold text-white">{def?.nom ?? slug}</h3>
                    <p className="text-[11px] uppercase tracking-wider text-slate-500">
                      {def ? SOCIAL_FAMILLE_LIBELLES[def.famille] : 'Réseau social'} · {items.length} compte{items.length > 1 ? 's' : ''}
                    </p>
                  </div>
                  <BadgeStatut
                    texte={`${utilisables} utilisable${utilisables > 1 ? 's' : ''}`}
                    ton={utilisables === items.length ? 'emerald' : utilisables > 0 ? 'amber' : 'rose'}
                  />
                </div>
                <ul className="grid gap-2.5 lg:grid-cols-2">
                  {items.map((c) => {
                    const reconnexion = c.needsReconnection === true || c.status === 'needs_reconnection';
                    const estDeconnecte = c.status === 'disconnected';
                    const enPause = c.status === 'parked';
                    const utilisable = compteUtilisable(c);
                    const ouvert = compteGereId === c.id;
                    const nomReel = nomReelCompte(c);
                    const detail = detailCompte(c);
                    const dateConnexion = dateConnexionCompte(c);
                    const capacites = [
                      def?.programmation ? 'Programmation' : null,
                      def?.statistiques ? 'Statistiques' : null,
                      def?.commentaires ? 'Commentaires' : null,
                      def?.messagesPrives ? 'Messages privés' : null,
                      def?.mediaRequis ? 'Média requis' : null,
                    ].filter(Boolean) as string[];
                    const explication = reconnexion
                      ? 'Reconnexion requise : renouvelez la connexion au réseau avant toute nouvelle action.'
                      : estDeconnecte
                        ? 'Ce compte n’est plus relié à votre espace SORAHNEX.'
                        : enPause
                          ? 'Compte temporairement indisponible pour les publications.'
                          : def?.famille === 'messagerie'
                            ? 'Compte prêt pour les échanges depuis la boîte de réception.'
                            : 'Compte prêt pour les publications et leur suivi.';
                    return (
                      <li
                        key={c.id}
                        className={cn(
                          'rounded-2xl border bg-white/[0.02] p-3.5 shadow-sm transition hover:border-cyan-400/25 hover:bg-white/[0.035]',
                          reconnexion ? 'border-amber-400/25' : 'border-white/[0.07]',
                        )}
                      >
                        <div className="flex items-start gap-3">
                          <div className="relative shrink-0">
                            <LogoReseau slug={c.platform} couleur={def?.couleur ?? '#334155'} taille={44} />
                            {typeof c.avatarUrl === 'string' && c.avatarUrl.startsWith('https://') && (
                              <img
                                src={c.avatarUrl}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="absolute -bottom-1 -right-1 h-6 w-6 rounded-full border-2 border-slate-950 object-cover"
                              />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <p className="truncate text-sm font-semibold text-white" title={nomReel}>{nomReel}</p>
                              {reconnexion ? (
                                <BadgeStatut texte="Reconnexion requise" ton="amber" />
                              ) : estDeconnecte ? (
                                <BadgeStatut texte="Déconnecté" ton="rose" />
                              ) : enPause ? (
                                <BadgeStatut texte="En pause" ton="amber" />
                              ) : (
                                <BadgeStatut texte="Connecté" ton="emerald" />
                              )}
                            </div>
                            <p className="truncate text-xs text-slate-400">
                              {def?.nom ?? c.platform}{detail ? ` · ${detail}` : ''}
                            </p>
                            <p className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500">
                              <CalendarDays size={12} className="shrink-0" />
                              {dateConnexion ? `Connecté le ${dateConnexion}` : 'Date de connexion non renvoyée par le réseau'}
                            </p>
                            <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">{explication}</p>
                          </div>
                        </div>
                        {capacites.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-1">
                            {capacites.map((cap) => (
                              <span key={cap} className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-slate-300">{cap}</span>
                            ))}
                          </div>
                        )}
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            aria-expanded={ouvert}
                            onClick={() => setCompteGereId(ouvert ? null : c.id)}
                            className={cn(btnGhost, 'text-xs')}
                          >
                            Gérer
                          </button>
                          {(reconnexion || estDeconnecte) && (
                            <button
                              type="button"
                              disabled={occupe}
                              onClick={() => void connecterPlateforme(c.platform)}
                              className="rounded-full bg-cyan-400 px-3 py-1 text-xs font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:opacity-40"
                            >
                              Reconnecter
                            </button>
                          )}
                          {!estDeconnecte && (
                            <button
                              type="button"
                              disabled={occupe}
                              onClick={() => { if (window.confirm(`Déconnecter ${etiquetteCompte(c)} ? Le compte reste sur le réseau, seule la connexion SORAHNEX est retirée.`)) void deconnecterCompte(c); }}
                              className="rounded-full bg-white/[0.06] px-3 py-1 text-xs font-medium text-slate-300 transition hover:bg-rose-400/20 hover:text-rose-100 disabled:opacity-40"
                            >
                              Déconnecter
                            </button>
                          )}
                        </div>
                        {ouvert && (
                          <div className="mt-3 rounded-xl border border-white/[0.06] bg-slate-950/40 p-3 text-xs leading-relaxed text-slate-400">
                            <p className="font-medium text-slate-200">Gestion — {nomReel}</p>
                            <p className="mt-1">État : {STATUT_COMPTE_LIBELLES[c.status ?? ''] ?? (reconnexion ? 'Reconnexion requise' : 'Connecté')}</p>
                            <p className="mt-1">
                              {def ? `${SOCIAL_FAMILLE_LIBELLES[def.famille]} · ${def.nom}` : c.platform}
                              {dateConnexion ? ` · Connecté le ${dateConnexion}` : ''}
                            </p>
                            {def?.operations && def.operations.length > 0 && (
                              <p className="mt-1">Opérations prises en charge : {def.operations.join(' ; ')}.</p>
                            )}
                            {!utilisable && (
                              <p className="mt-1 text-amber-200/90">
                                {reconnexion
                                  ? 'Reconnectez ce compte pour l’utiliser à nouveau dans le compositeur et les statistiques.'
                                  : estDeconnecte
                                    ? 'Reconnectez ce compte si vous souhaitez le relier à nouveau à votre espace.'
                                    : 'Ce compte est temporairement inutilisable : actualisez la liste, puis réessayez après sa remise en service.'}
                              </p>
                            )}
                            <div className="mt-2.5 flex flex-wrap gap-1.5">
                              {utilisable && def && def.publication !== 'indisponible' && (
                                <button type="button" onClick={() => choisirComptePourPublication(c)} className={cn(btnGhost, 'text-xs')}>
                                  Choisir pour une publication
                                </button>
                              )}
                              {utilisable && def?.statistiques && (
                                <button type="button" onClick={() => voirStatistiquesCompte(c)} className={cn(btnGhost, 'text-xs')}>
                                  Voir les statistiques
                                </button>
                              )}
                              {utilisable && def && (def.messagesPrives || def.commentaires) && (
                                <button type="button" onClick={() => ouvrirInteractionsCompte(c)} className={cn(btnGhost, 'text-xs')}>
                                  Ouvrir les messages
                                </button>
                              )}
                              <button type="button" disabled={occupe} onClick={() => void chargerComptesEtPosts()} className={cn(btnGhost, 'text-xs disabled:opacity-40')}>
                                Actualiser les comptes
                              </button>
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
      <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
        Plusieurs comptes par plateforme sont acceptés lorsque le réseau le permet (plusieurs Pages Facebook,
        organisations LinkedIn…). Chaque entreprise ne voit que ses propres comptes, dans son espace réseaux sociaux isolé.
      </p>
    </Panneau>
  );

  const renderSectionC = () => (
    <>
      <Panneau titre="C · Publications — créer, programmer, brouillons">
        <div className="space-y-3">
          <Champ label="Texte de la publication">
            <ZoneTexte minRows={4}
              className={cn(inputCls, 'min-h-[90px]')}
              value={texte}
              maxLength={5000}
              onChange={(e) => setTexte(e.target.value)}
              placeholder="Votre message… (Instagram, TikTok, YouTube et Pinterest exigent une image ou une vidéo)"
            />
          </Champ>
          <div>
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Médias (images / vidéos)</p>
            <div className="flex flex-wrap gap-2">
              {medias.map((m, i) => (
                <span key={i} className="flex items-center gap-1.5 rounded-full bg-white/[0.06] px-2.5 py-1 text-xs text-slate-200">
                  {m.type === 'video' ? 'Vidéo' : 'Image'} · {m.url.split('/').pop()?.slice(0, 28)}
                  <button type="button" aria-label="Retirer ce média" onClick={() => setMedias((l) => l.filter((_, j) => j !== i))} className="text-slate-400 hover:text-rose-200">✕</button>
                </span>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <input
                className={cn(inputCls, 'max-w-sm flex-1')}
                type="url"
                placeholder="https://… (lien public vers un média)"
                value={mediaUrl}
                onChange={(e) => setMediaUrl(e.target.value)}
              />
              <button
                type="button"
                disabled={!mediaUrl.startsWith('https://')}
                onClick={() => { setMedias((l) => [...l, { type: typeMediaPour(mediaUrl), url: mediaUrl }].slice(0, 10)); setMediaUrl(''); }}
                className={cn(btnGhost, 'disabled:opacity-40')}
              >
                Ajouter le lien
              </button>
              <label className={cn(btnGhost, 'flex cursor-pointer items-center gap-2')}>
                {televersement ? <Loader2 size={14} className="animate-spin" /> : null}
                Téléverser un fichier
                <input
                  type="file"
                  accept="image/*,video/*"
                  className="sr-only"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) void televerserFichier(f); e.target.value = ''; }}
                />
              </label>
            </div>
          </div>
                  <Champ label="Comptes de destination (multi-réseaux)">
                    {comptes.length === 0 ? (
                      <p className="text-xs text-slate-500">Connectez d’abord au moins un compte (section A · Découvrir).</p>
                    ) : (
                      <>
                        <div className="flex flex-wrap gap-2">
                          {comptes.map((c) => {
                            const coche = destinationsChoisies.has(c.id);
                            const def = plateformeParSlug(c.platform);
                            const utilisable = compteUtilisable(c);
                            const raison = c.status === 'disconnected' ? 'déconnecté'
                              : c.status === 'parked' ? 'en pause (limite ou facturation)'
                              : 'en reconnexion requise';
                            return (
                              <button
                                key={c.id}
                                type="button"
                                aria-pressed={coche}
                                disabled={!utilisable}
                                onClick={() => setDestinationsChoisies((s) => { const n = new Set(s); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); return n; })}
                                title={utilisable ? undefined : c.status === 'parked'
                                  ? `Compte ${raison} : vérifiez la limite de comptes ou la facturation du service`
                                  : `Compte ${raison} : reconnectez-le en section B`}
                                className={cn(
                                  'rounded-full px-3 py-1 text-xs font-medium transition',
                                  !utilisable ? 'cursor-not-allowed bg-white/[0.03] text-slate-600 line-through' : coche ? 'bg-cyan-400 text-slate-950' : 'bg-white/[0.06] text-slate-300 hover:bg-white/[0.1]',
                                )}
                              >
                                {etiquetteCompte(c)}{def?.mediaRequis ? ' · média requis' : ''}{!utilisable ? ` · ${raison}` : ''}
                              </button>
                            );
                          })}
                        </div>
                        {comptes.filter((c) => destinationsChoisies.has(c.id) && compteUtilisable(c)).map((c) => (
                          <div key={c.id} className="mt-2">
                            <Champ label={`Texte propre à ${etiquetteCompte(c)} (optionnel)`}>
                              <ZoneTexte minRows={3}
                                className={cn(inputCls, 'min-h-[52px]')}
                                value={textesParCompte[c.id] ?? ''}
                                maxLength={10000}
                                onChange={(e) => setTextesParCompte((t) => ({ ...t, [c.id]: e.target.value }))}
                                placeholder="Vide = le texte commun ci-dessus"
                              />
                            </Champ>
                          </div>
                        ))}
                      </>
                    )}
                    <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
                      Le texte commun part vers chaque compte choisi, sauf texte propre indiqué ci-dessus pour un compte
                      (adaptation par plateforme). Le format est adapté à chaque réseau
                      (un média est exigé pour Instagram, TikTok, YouTube et Pinterest — vérifié avant l’envoi).
                      Les comptes déconnectés ou en reconnexion requise sont désactivés ici.
                    </p>
                  </Champ>
          <div className="flex flex-wrap items-end gap-3">
            <Champ label="Mode d’envoi">
              <div className="flex gap-1.5">
                {([['now', 'Publier'], ['scheduled', 'Programmer'], ['draft', 'Brouillon']] as const).map(([m, lib]) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={mode === m}
                    onClick={() => setMode(m)}
                    className={cn('rounded-full px-3 py-1 text-xs font-semibold transition', mode === m ? 'bg-cyan-400 text-slate-950' : 'bg-white/[0.06] text-slate-300')}
                  >
                    {lib}
                  </button>
                ))}
              </div>
            </Champ>
            {mode === 'scheduled' && (
              <Champ label="Date et heure">
                <input className={inputCls} type="datetime-local" value={dateProg} onChange={(e) => setDateProg(e.target.value)} />
              </Champ>
            )}
          </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" disabled={occupe || comptes.length === 0} onClick={() => void verifierPublication()} className={cn(btnGhost, 'flex items-center gap-2 disabled:opacity-40')}>
                      {occupe ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />} Vérifier avant envoi (sans publier)
                    </button>
                    <span className="text-[11px] text-slate-500">Contrôle par destination : problème bloquant, avertissements, caractères comptés, médias joignables.</span>
                  </div>
                  {validation && (
                    <div className={cn('rounded-xl border px-3 py-2.5 text-sm', validation.valid ? 'border-emerald-400/30 bg-emerald-400/[0.07] text-emerald-50' : 'border-rose-400/30 bg-rose-400/[0.07] text-rose-50')}>
                      <p className="font-medium">{validation.valid ? 'Cette publication est valide pour toutes les destinations choisies.' : 'Des problèmes sont signalés avant l’envoi :'}</p>
                      {validation.issues.length > 0 && (
                        <ul className="mt-1.5 space-y-1 text-xs">
                          {validation.issues.map((iss, i) => (
                            <li key={i} className={iss.severity === 'warning' ? 'text-amber-200' : 'text-rose-200'}>
                              {iss.platform ? `${plateformeParSlug(iss.platform)?.nom ?? iss.platform} — ` : ''}{texteClientSansNomFournisseur(iss.message) || iss.code || 'Avertissement'}
                            </li>
                          ))}
                        </ul>
                      )}
                      {validation.destinations.length > 0 && (
                        <p className="mt-1.5 text-xs opacity-80">
                          {validation.destinations.map((d) => `${plateformeParSlug(d.platform ?? '')?.nom ?? d.platform ?? ''}${typeof d.characters?.count === 'number' ? ` : ${d.characters.count}${typeof d.characters.limit === 'number' ? `/${d.characters.limit}` : ''} caractères` : ''}`).join(' · ')}
                        </p>
                      )}
                      <p className="mt-1 text-[11px] opacity-60">Résultat de la dernière vérification — relancez-la après toute modification du contenu ou des destinations.</p>
                    </div>
                  )}
                  {confirmation ? (
            <div className="rounded-xl border border-cyan-400/30 bg-cyan-400/[0.07] px-3 py-2.5">
              <p className="text-sm text-cyan-50">{confirmation}</p>
              <div className="mt-2 flex gap-2">
                <button type="button" disabled={occupe} onClick={() => void confirmerEnvoi()} className={cn(btnCyan, 'flex items-center gap-2 disabled:opacity-40')}>
                  {occupe ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Confirmer
                </button>
                <button type="button" onClick={() => setConfirmation(null)} className={btnGhost}>Annuler</button>
              </div>
            </div>
          ) : (
            <button type="button" disabled={occupe || comptes.length === 0} onClick={preparerEnvoi} className={cn(btnCyan, 'flex items-center gap-2 disabled:opacity-40')}>
              <Send size={15} /> {mode === 'draft' ? 'Enregistrer le brouillon' : mode === 'scheduled' ? 'Programmer la publication' : 'Publier maintenant'}
            </button>
          )}
          <p className="text-[11px] text-slate-500">Aucun envoi sans votre confirmation ci-dessus — y compris pour les contenus préparés par l’Agent IA ou Studio.</p>
        </div>
      </Panneau>

      <Panneau titre="Calendrier éditorial">
        <div className="mb-3 flex items-center justify-between">
          <button
            type="button"
            aria-label="Mois précédent"
            className={btnGhost}
            onClick={() => setCalMois((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))}
          >
            <ChevronLeft size={15} />
          </button>
          <p className="flex items-center gap-2 text-sm font-semibold text-white">
            <CalendarDays size={15} className="text-cyan-300" />
            {calMois.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}
          </p>
          <button
            type="button"
            aria-label="Mois suivant"
            className={btnGhost}
            onClick={() => setCalMois((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))}
          >
            <ChevronRight size={15} />
          </button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          {['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map((j) => <span key={j}>{j}</span>)}
        </div>
        <div className="mt-1 grid grid-cols-7 gap-1">
          {joursCalendrier.map((cell) => {
            if (cell.jour === null) return <span key={cell.cle} />;
            const items = programmeesParJour.get(cell.cle) ?? [];
            const aujourdhui = cell.cle === new Date().toISOString().slice(0, 10);
            return (
              <div
                key={cell.cle}
                className={cn(
                  'min-h-[52px] rounded-lg border px-1 py-1 text-left',
                  aujourdhui ? 'border-cyan-400/50 bg-cyan-400/[0.08]' : 'border-white/[0.06] bg-white/[0.02]',
                )}
              >
                <span className={cn('text-[11px] font-semibold', aujourdhui ? 'text-cyan-200' : 'text-slate-400')}>{cell.jour}</span>
                {items.slice(0, 2).map((p) => (
                  <span key={p.id} className="mt-0.5 block truncate rounded bg-cyan-400/15 px-1 text-[9px] font-medium text-cyan-100" title={p.content}>
                    {(p.destinations ?? []).map((d) => (plateformeParSlug(d.platform)?.nom ?? d.platform)).join(', ') || 'Publication'}
                  </span>
                ))}
                {items.length > 2 && <span className="block text-[9px] text-slate-500">+{items.length - 2} autre(s)</span>}
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-[11px] text-slate-500">
          Publications programmées et brouillons datés de vos comptes, d’après vos enregistrements SORAHNEX.
        </p>
      </Panneau>

      <Panneau titre="Historique des publications">
        {brouillonsLocaux.length > 0 && (
          <div className="mb-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Brouillons préparés (Agent IA / Studio)</p>
            <ul className="space-y-2">
              {brouillonsLocaux.map((d, i) => (
                <li key={i} className="flex flex-wrap items-center gap-2 rounded-xl border border-white/[0.06] px-3 py-2">
                  <BadgeStatut texte="Brouillon préparé" ton="amber" />
                  <span className="min-w-0 flex-1 truncate text-sm text-slate-300">{String(d.texte ?? d.content ?? 'Publication préparée')}</span>
                  <button
                    type="button"
                    className={btnGhost}
                    onClick={() => {
                      setTexte(String(d.texte ?? d.content ?? '').slice(0, 5000));
                      const url = typeof d.mediaUrl === 'string' ? d.mediaUrl : '';
                      if (url.startsWith('https://')) setMedias([{ type: typeMediaPour(url), url }]);
                      setMode('now');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                      setBanniere({ ok: true, texte: 'Brouillon chargé dans le compositeur : choisissez les comptes puis confirmez l’envoi.' });
                    }}
                  >
                    Utiliser ce brouillon
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {posts.length === 0 ? (
          <Vide texte="Aucune publication pour le moment. Vos publications et programmations apparaîtront ici avec leur statut." />
        ) : (
          <ul className="divide-y divide-white/[0.06]">
            {posts.map((p) => (
              <li key={p.id} className="flex flex-wrap items-start gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-slate-200">{p.content || '(média seul)'}</p>
                  <p className="text-xs text-slate-500">
                    {(p.destinations ?? []).map((d) => plateformeParSlug(d.platform)?.nom ?? d.platform).join(', ')}
                    {p.scheduled_for ? ` · Programmé : ${p.scheduled_for.replace('T', ' ').slice(0, 16)}` : ''}
                    {` · ${p.created_at.slice(0, 10)}`}
                  </p>
                  {p.error && <p className="text-xs text-rose-300">{p.error}</p>}
                </div>
                <BadgeStatut texte={STATUT_LIBELLES[p.status] ?? p.status} ton={STATUT_TONS[p.status] ?? 'cyan'} />
                <div className="flex gap-1.5">
                  <button type="button" disabled={occupe} onClick={() => void actualiserPost(p)} className={cn(btnGhost, 'flex items-center gap-1 text-xs disabled:opacity-40')}>
                    <RefreshCw size={12} /> Actualiser
                  </button>
                  {(p.status === 'failed' || p.status === 'partial') && (
                    <button type="button" disabled={occupe} onClick={() => { if (window.confirm('Relancer l’envoi des destinations échouées de cette publication ?')) void relancerPost(p); }} className="rounded-full bg-cyan-400 px-3 py-1 text-xs font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:opacity-40">
                      Relancer
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panneau>
    </>
  );

  const renderSectionD = () => (
    <Panneau titre="D · Statistiques">
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Champ label="Réseau">
          <select className={inputCls} value={filtreReseau} onChange={(e) => setFiltreReseau(e.target.value)}>
            <option value="tous">Tous les réseaux</option>
            {[...new Set(comptes.map((c) => c.platform))].map((s) => (
              <option key={s} value={s}>{plateformeParSlug(s)?.nom ?? s}</option>
            ))}
          </select>
        </Champ>
        <Champ label="Compte">
          <select className={inputCls} value={filtreCompte} onChange={(e) => setFiltreCompte(e.target.value)}>
            <option value="tous">Tous les comptes</option>
            {comptes.map((c) => (
              <option key={c.id} value={c.id}>
                {etiquetteCompte(c)}
              </option>
            ))}
          </select>
        </Champ>
        <Champ label="Période">
          <select className={inputCls} value={filtrePeriode} onChange={(e) => setFiltrePeriode(e.target.value as '7' | '30' | '90' | 'tout')}>
            <option value="7">7 derniers jours</option>
            <option value="30">30 derniers jours</option>
            <option value="90">90 derniers jours</option>
            <option value="tout">Toute la période</option>
          </select>
        </Champ>
        <button type="button" disabled={occupe} onClick={() => void chargerStats()} className={cn(btnGhost, 'flex items-center gap-2 disabled:opacity-40')}>
          {occupe ? <Loader2 size={14} className="animate-spin" /> : <BarChart3 size={14} />} Charger les métriques des plateformes
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ['Publications', agregats.total],
          ['Publiées', agregats.publiees],
          ['Programmées', agregats.programmees],
          ['Échecs / partielles', agregats.enEchec],
        ].map(([lib, val]) => (
          <div key={lib as string} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] px-4 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{lib}</p>
            <p className="mt-1 text-2xl font-bold text-white">{formatNombre(val) ?? String(val)}</p>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-slate-500">
        Comptages calculés d’après vos publications enregistrées dans SORAHNEX (avec les filtres ci-dessus) — pas des estimations.
      </p>

      {agregats.parPlateforme.size > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] text-slate-500">
                <th className="py-2 pr-3 font-semibold">Réseau</th>
                <th className="py-2 pr-3 font-semibold">Destinations</th>
                <th className="py-2 pr-3 font-semibold">Publiées</th>
                <th className="py-2 font-semibold">Échecs</th>
              </tr>
            </thead>
            <tbody>
              {[...agregats.parPlateforme.entries()].map(([slug, agg]) => (
                <tr key={slug} className="border-b border-white/[0.05] text-slate-300">
                  <td className="py-2 pr-3 font-medium text-white">{plateformeParSlug(slug)?.nom ?? slug}</td>
                  <td className="py-2 pr-3">{agg.total}</td>
                  <td className="py-2 pr-3">{agg.publiees}</td>
                  <td className="py-2">{agg.echouees}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-5">
        <p className="text-sm font-semibold text-white">Métriques renvoyées pour votre espace réseaux sociaux</p>
        <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
          Portée, impressions et interactions sont fournies par chaque réseau lorsque son API les expose ;
          les plateformes qui ne les donnent pas n’apparaissent simplement pas ci-dessous — rien n’est estimé.
        </p>
        {!stats ? (
          <p className="mt-3 text-xs text-slate-500">Cliquez sur « Charger les métriques des plateformes » pour interroger vos statistiques (via le serveur SORAHNEX).</p>
        ) : metriquesPlateformes.length === 0 ? (
          <p className="mt-3 text-xs text-slate-400">Aucune métrique exploitable renvoyée pour le moment (aucune publication mesurable, ou réseau sans API de statistiques).</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {metriquesPlateformes.slice(0, 20).map((m, i) => {
              const titre = String(m.platform ?? m.accountUsername ?? m.username ?? m.postId ?? `Métrique ${i + 1}`);
              const paires = Object.entries(m)
                .filter(([k, v]) => !['id', 'profileId', 'accountId', 'postId'].includes(k) && (typeof v === 'string' || typeof v === 'number'))
                .slice(0, 8);
              return (
                <li key={i} className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2">
                  <p className="text-xs font-semibold text-white">{titre}</p>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                    {paires.map(([k, v]) => (
                      <span key={k} className="text-xs text-slate-400">{k} : <span className="font-medium text-slate-100">{formatNombre(v) ?? String(v)}</span></span>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {stats && (
          <details className="mt-3">
            <summary className="cursor-pointer text-xs font-medium text-cyan-300">Voir la réponse brute des statistiques</summary>
            <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-[11px] text-slate-400">
              {JSON.stringify(stats, null, 1).slice(0, 4000)}
            </pre>
          </details>
        )}
      </div>
    </Panneau>
  );

  const renderSectionE = () => (
    <Panneau titre="E · Messages et interactions">
      <p className="text-sm leading-relaxed text-slate-300">
        Centralisez vos conversations privées (Facebook/Messenger, Instagram…) connectées à SORAHNEX
        et répondez depuis SORAHNEX — chaque envoi est confirmé par vous avant départ.
        Les fils de commentaires publics de vos réseaux sont gérés juste en dessous.
      </p>
      <div className="mt-3">
        <button type="button" disabled={occupe} onClick={() => void chargerConversations()} className={cn(btnGhost, 'flex items-center gap-2 disabled:opacity-40')}>
          {occupe ? <Loader2 size={14} className="animate-spin" /> : <MessageSquare size={14} />} Charger la boîte de réception
        </button>
      </div>
      {!conversationsChargees ? (
        <Vide texte="Boîte de réception non chargée. Cliquez sur « Charger la boîte de réception » — les conversations de vos comptes connectés s’afficheront ici." />
      ) : conversations.length === 0 ? (
        <Vide texte="Aucune conversation active renvoyée pour le moment." />
      ) : (
        <ul className="mt-3 space-y-2">
          {conversations.map((c, i) => {
            const convId = String(c.id ?? `conv-${i}`);
            const ouvert = convChoisie === convId;
            return (
              <li key={convId} className="rounded-xl border border-white/[0.06] px-3 py-2">
                <button type="button" className="w-full text-left text-sm text-slate-200" onClick={() => setConvChoisie(ouvert ? null : convId)}>
                  <span className="font-medium text-white">{String(c.participantName ?? c.platform ?? 'Conversation')}</span>
                  <span className="text-slate-500"> · {String(c.platform ?? '')}</span>
                  {typeof c.lastMessage === 'string' && <span className="block truncate text-xs text-slate-400">{c.lastMessage}</span>}
                </button>
                {ouvert && (
                  <div className="mt-2 flex gap-2">
                    <input
                      className={inputCls}
                      placeholder="Votre réponse (envoyée après confirmation)…"
                      value={reponse[convId] ?? ''}
                      onChange={(e) => setReponse((r) => ({ ...r, [convId]: e.target.value }))}
                    />
                    <button
                      type="button"
                      disabled={occupe || !(reponse[convId] ?? '').trim()}
                      onClick={() => { if (window.confirm('Envoyer cette réponse ? C’est un vrai message à un vrai contact.')) void envoyerReponse(convId); }}
                      className={cn(btnCyan, 'shrink-0 disabled:opacity-40')}
                    >
                      Envoyer
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-5 border-t border-white/[0.06] pt-4">
        <p className="text-sm font-semibold text-white">Commentaires</p>
        <p className="mt-1 text-xs leading-relaxed text-slate-400">
          Lisez les commentaires de vos comptes (Facebook, Instagram, TikTok, LinkedIn, YouTube, X, Threads, Bluesky)
          et répondez publiquement dans le fil, après confirmation. Sur Facebook et Instagram, une réponse
          <span className="font-medium text-slate-200"> privée </span> à l’auteur est aussi possible : Meta ne l’autorise
          qu’une fois par commentaire et sous 7 jours — un refus la consomme, elle est donc irréversible.
        </p>
        {comptesCommentaires.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">Aucun compte connecté ne prend en charge les commentaires pour le moment.</p>
        ) : (
          <>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <Champ label="Compte">
                <select className={inputCls} value={commentAccountId} onChange={(e) => { setCommentAccountId(e.target.value); setCommentPostId(''); setCommentairesCharges(false); }}>
                  <option value="">Choisir un compte…</option>
                  {comptesCommentaires.map((c) => (
                    <option key={c.id} value={c.id}>{etiquetteCompte(c)}</option>
                  ))}
                </select>
              </Champ>
              <Champ label="Publication (optionnel)">
                <select className={inputCls} value={commentPostId} onChange={(e) => setCommentPostId(e.target.value)}>
                  <option value="">Toutes les publications du compte</option>
                  {posts.filter((p) => p.zernio_post_id && (p.destinations ?? []).some((d) => d.accountId === commentAccountId)).map((p) => (
                    <option key={p.id} value={p.zernio_post_id as string}>{p.content ? p.content.slice(0, 40) : '(média)'} · {p.created_at.slice(0, 10)}</option>
                  ))}
                </select>
              </Champ>
              <button type="button" disabled={occupe || !commentAccountId} onClick={() => void chargerCommentaires()} className={cn(btnGhost, 'flex items-center gap-2 disabled:opacity-40')}>
                {occupe ? <Loader2 size={14} className="animate-spin" /> : <MessageSquare size={14} />} Charger les commentaires
              </button>
            </div>
            {!commentairesCharges ? (
              <p className="mt-3 text-xs text-slate-500">Sélectionnez un compte puis chargez ses commentaires.</p>
            ) : commentaires.length === 0 ? (
              <p className="mt-3 text-xs text-slate-400">Aucun commentaire renvoyé pour ce périmètre.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {commentaires.map((c, i) => {
                  const commentId = String(c.id ?? `comment-${i}`);
                  const reponses = (Array.isArray(c.replies) ? c.replies : []) as Array<Record<string, unknown>>;
                  const compteRow = comptes.find((x) => x.id === commentAccountId);
                  const priveePossible = compteRow?.platform === 'facebook' || compteRow?.platform === 'instagram';
                  return (
                    <li key={commentId} className="rounded-xl border border-white/[0.06] px-3 py-2">
                      <p className="text-sm font-medium text-white">{auteurCommentaire(c)}
                        <span className="ml-2 text-[11px] font-normal text-slate-500">{String(c.createdAt ?? c.created_at ?? '')}</span>
                      </p>
                      <p className="mt-0.5 text-sm leading-relaxed text-slate-300">{texteCommentaire(c) || '(sans texte)'}</p>
                      {reponses.length > 0 && (
                        <ul className="mt-2 space-y-1 border-l-2 border-white/[0.08] pl-3">
                          {reponses.map((r, j) => (
                            <li key={j} className="text-xs text-slate-400">
                              <span className="font-medium text-slate-200">{auteurCommentaire(r)}</span> : {texteCommentaire(r)}
                            </li>
                          ))}
                        </ul>
                      )}
                      <div className="mt-2 flex gap-2">
                        <input
                          className={inputCls}
                          placeholder="Répondre publiquement dans le fil…"
                          value={reponseCommentaire[commentId] ?? ''}
                          onChange={(e) => setReponseCommentaire((r) => ({ ...r, [commentId]: e.target.value }))}
                        />
                        <button
                          type="button"
                          disabled={occupe || !(reponseCommentaire[commentId] ?? '').trim()}
                          onClick={() => { if (window.confirm('Publier cette réponse dans le fil du commentaire ? Elle sera visible publiquement.')) void envoyerReponseCommentaire(commentId, false); }}
                          className={cn(btnCyan, 'shrink-0 disabled:opacity-40')}
                        >
                          Répondre
                        </button>
                      </div>
                      {priveePossible && (
                        <div className="mt-2 flex gap-2">
                          <input
                            className={inputCls}
                            placeholder="Réponse privée à l’auteur (une seule fois, sous 7 jours)…"
                            value={reponsePrivee[commentId] ?? ''}
                            onChange={(e) => setReponsePrivee((r) => ({ ...r, [commentId]: e.target.value }))}
                          />
                          <button
                            type="button"
                            disabled={occupe || !(reponsePrivee[commentId] ?? '').trim()}
                            onClick={() => { if (window.confirm('Envoyer une réponse PRIVÉE à l’auteur ? Meta n’autorise qu’une seule réponse privée par commentaire, sous 7 jours — elle est irréversible, même en cas de refus du réseau.')) void envoyerReponseCommentaire(commentId, true); }}
                            className={cn(btnGhost, 'shrink-0 disabled:opacity-40')}
                          >
                            Répondre en privé
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
        <p className="mt-3 flex items-start gap-2 text-[11px] leading-relaxed text-slate-500">
          <TriangleAlert size={13} className="mt-0.5 shrink-0 text-amber-300" />
          <span>
            Câblage Phase 4 : lecture et réponses via les endpoints officiels v2 (GET /v2/comments, réponses publiques
            et privées), selon les capacités du réseau connecté. Les commentaires publicitaires TikTok ne sont pas
            gérés ici (refus propre côté serveur). Les paramètres de la liste sont confirmés par la documentation et
            le SDK officiels — revalidation au premier test réel après déploiement.
          </span>
        </p>
      </div>
    </Panneau>
  );

  const renderSectionServiceAbsent = () => (
    <Panneau titre="Service Connect indisponible">
      <p className="flex items-start gap-2 text-sm leading-relaxed text-amber-100">
        <TriangleAlert size={16} className="mt-0.5 shrink-0 text-amber-300" />
        <span>{messageService}</span>
      </p>
      <p className="mt-3 text-xs leading-relaxed text-slate-500">
        Ce panneau nécessite le service réseaux sociaux de SORAHNEX (configuration serveur uniquement).
        Tant qu’ils ne répondent pas, aucun compte social ne peut être connecté ici — et rien n’est simulé en attendant.
        Le catalogue ci-dessous reste consultable en lecture.
      </p>
    </Panneau>
  );

  return (
    <div className="space-y-5">
      <p className="flex items-start gap-2 text-sm leading-relaxed text-slate-400">
        <ShieldCheck size={16} className="mt-0.5 shrink-0 text-emerald-300" />
        Chaque entreprise a son propre espace réseaux sociaux : vos comptes sociaux ne sont visibles que par vous.
        La configuration du service est conservée côté serveur — vous n’avez rien à installer ni à payer pour commencer.
      </p>

      <HelpHint title="Comment utiliser vos réseaux sociaux">
        <p>Cet espace organise vos réseaux sociaux en sections A à E : parcourez le catalogue, connectez vos comptes, puis composez vos publications en choisissant vous-même les destinations. Suivez ensuite les conversations et les résultats depuis les sections prévues à cet effet.</p>
        <p className="mt-2">Une publication ne part que vers les comptes que vous avez choisis au moment de composer ; rien n’est publié à votre insu.</p>
      </HelpHint>

      {banniere && (
        <p className={cn(
          'flex items-start gap-2 rounded-xl px-3 py-2 text-sm',
          banniere.ok ? 'border border-emerald-400/30 bg-emerald-400/10 text-emerald-100' : 'border border-rose-400/30 bg-rose-400/10 text-rose-100',
        )}>
          {banniere.ok ? <CheckCircle2 size={16} className="mt-0.5 shrink-0" /> : <XCircle size={16} className="mt-0.5 shrink-0" />}
          <span>{banniere.texte}</span>
        </p>
      )}

      {alerteWebhook && (
        <p className="flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-sm text-amber-100">
          <TriangleAlert size={16} className="mt-0.5 shrink-0" />
          <span>{alerteWebhook}</span>
        </p>
      )}

      {etatService === 'chargement' && (
        <p className="flex items-center gap-2 text-sm text-slate-400"><Loader2 size={16} className="animate-spin" /> Vérification des réseaux sociaux…</p>
      )}

      {(etatService === 'absent' || etatService === 'non_configure') && renderSectionServiceAbsent()}

      {/* Navigation des sections A–E */}
      <nav aria-label="Sections Réseaux sociaux" className="flex flex-wrap gap-1.5">
        {SECTIONS.map(({ cle, libelle, icone: Icone }) => {
          const actif = section === cle;
          const badge = cle === 'B' && comptes.length > 0
            ? comptes.length
            : cle === 'E' && conversationsChargees && conversations.length > 0
              ? conversations.length
              : null;
          return (
            <button
              key={cle}
              type="button"
              aria-pressed={actif}
              onClick={() => setSection(cle)}
              className={cn(
                'flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition',
                actif ? 'bg-cyan-400 text-slate-950' : 'bg-white/[0.06] text-slate-300 hover:bg-white/[0.1]',
              )}
            >
              <Icone size={14} />
              <span className="opacity-70">{cle}.</span> {libelle}
              {badge !== null && (
                <span className={cn('rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none', actif ? 'bg-slate-950/20 text-slate-950' : 'bg-cyan-400/20 text-cyan-200')}>
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {section === 'A' && renderSectionA()}
      {section !== 'A' && !pret && (
        <Panneau titre={`${section} · ${SECTIONS.find((s) => s.cle === section)?.libelle ?? ''}`}>
          <Vide texte="Cette section sera utilisable dès que le service SORAHNEX Connect sera en ligne sur ce serveur (voir l’avis ci-dessus). Le catalogue reste consultable en lecture dans la section A." />
        </Panneau>
      )}
      {section === 'B' && pret && renderSectionB()}
      {section === 'C' && pret && renderSectionC()}
      {section === 'D' && pret && renderSectionD()}
      {section === 'E' && pret && renderSectionE()}
    </div>
  );
}
