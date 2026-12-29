/**
 * SORAHNEX Connect — espace Réseaux sociaux (Zernio), structuré en
 * sections A–E :
 *   A. Découvrir            — catalogue complet des plateformes (inventaire
 *                             `src/connect/social-platforms.ts`), recherche
 *                             et filtres par catégorie ;
 *   B. Mes comptes connectés — identité, état, reconnexion, déconnexion,
 *                             multi-comptes par plateforme ;
 *   C. Publications          — compositeur multi-réseaux, brouillons,
 *                             calendrier éditorial, historique, relances ;
 *   D. Statistiques          — performances de vos publications + métriques
 *                             Zernio, filtrées (compte / réseau / période) ;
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
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, LayoutGrid,
  Link2, Loader2, MessageSquare, PenLine, RefreshCw, Search, Send, ShieldCheck,
  TriangleAlert, Users, XCircle,
} from 'lucide-react';
import { useRecords } from '../business/records/useRecords';
import { CONNECT_CATEGORIES, SOCIAL_CATEGORIES, connectionToData } from '../connect/model';
import {
  SOCIAL_CATEGORY_LIBELLES, SOCIAL_PLATFORMS, plateformeParSlug,
  type SocialPlatformCategory,
} from '../connect/social-platforms';
import type { BGCharge } from './data';
import { BadgeStatut, Champ, Panneau, Vide, btnCyan, btnGhost, inputCls } from './ui';
import { cn } from '../components/ui';
import { appelerEdgeConnect, type ResultatEdge } from './Connect';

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

function typeMediaPour(url: string): 'image' | 'video' {
  return /\.(mp4|mov|webm|m4v)(\?|#|$)/i.test(url) ? 'video' : 'image';
}

function messageErreurEdge(res: ResultatEdge): string {
  const err = res.body.error as { message?: string } | undefined;
  if (err?.message) return err.message;
  if (res.status === 404) return 'Le service SORAHNEX Connect n’est pas encore en ligne sur ce serveur (déploiement final). Rien n’a été envoyé.';
  return `Échec (HTTP ${res.status}). Réessayez dans un instant.`;
}

function formatNombre(v: unknown): string | null {
  if (typeof v === 'number' && Number.isFinite(v)) return new Intl.NumberFormat('fr-FR').format(v);
  if (typeof v === 'string' && /^\d+(\.\d+)?$/.test(v)) {
    const n = Number(v);
    if (Number.isFinite(n)) return new Intl.NumberFormat('fr-FR').format(n);
  }
  return null;
}

/** Lignes de métriques renvoyées par Zernio, lues défensivement (forme variable selon les réseaux). */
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

interface BrouillonRecu { texte: string; mediaUrl?: string }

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
  const [calMois, setCalMois] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  // Boîte de réception (section E)
  const [conversations, setConversations] = useState<Array<Record<string, unknown>>>([]);
  const [conversationsChargees, setConversationsChargees] = useState(false);
  const [reponse, setReponse] = useState<Record<string, string>>({});
  const [convChoisie, setConvChoisie] = useState<string | null>(null);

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

  const chargerComptesEtPosts = useCallback(async () => {
    if (!workspaceId) return;
    const [accRes, postsRes] = await Promise.all([
      appelerEdgeConnect('zernio.accounts.list', { workspaceId }),
      appelerEdgeConnect('zernio.posts.list', { workspaceId }),
    ]);
    if (accRes.ok) {
      setComptes((accRes.body.accounts ?? []) as CompteSocial[]);
      setEtatService('pret');
    }
    if (postsRes.ok) setPosts((postsRes.body.posts ?? []) as PostServeur[]);
  }, [workspaceId]);

  useEffect(() => {
    let annule = false;
    (async () => {
      // Brouillon reçu de Studio (bouton « Publier sur les réseaux »).
      try {
        const brut = localStorage.getItem('sorahnex.socialDraft');
        if (brut) {
          const d = JSON.parse(brut) as BrouillonRecu;
          if (d.texte) setTexte(d.texte.slice(0, 5000));
          if (d.mediaUrl) setMedias([{ type: typeMediaPour(d.mediaUrl), url: d.mediaUrl }]);
          localStorage.removeItem('sorahnex.socialDraft');
          if (!annule) {
            setBanniere({ ok: true, texte: 'Contenu reçu de SORAHNEX Studio : il est chargé dans le compositeur (section Publications) — vérifiez-le puis confirmez l’envoi.' });
            setSection('C');
          }
          return;
        }
      } catch { /* handoff optionnel */ }

      const res = await appelerEdgeConnect('zernio.status', {});
      if (annule) return;
      if (res.status === 404) {
        setEtatService('absent');
        setMessageService('Le service SORAHNEX Connect n’est pas encore en ligne sur ce serveur. Les réseaux sociaux seront activés au déploiement final, avec la clé API plateforme Zernio (déjà configurée côté serveur).');
        return;
      }
      if (!res.ok || res.body.configured !== true) {
        setEtatService('non_configure');
        setMessageService('La clé API Zernio (plateforme) n’est pas encore configurée côté serveur SORAHNEX. Ajoutez le secret ZERNIO_API_KEY dans Supabase (Edge Functions → Secrets) pour activer ce panneau — aucune clé n’est attendue de votre part, côté entreprise.');
        return;
      }
      if (res.body.reachable === false) {
        setEtatService('non_configure');
        setMessageService(`Zernio est configuré mais injoignable pour le moment${typeof res.body.message === 'string' ? ` : ${res.body.message}` : ''}. Réessayez dans un instant.`);
        return;
      }
      setEtatService('pret');
      await chargerComptesEtPosts();
    })();
    return () => { annule = true; };
  }, [chargerComptesEtPosts]);

  /** Crée le profil Zernio serveur + le miroir local. Retourne le succès (sans gérer `occupe`). */
  const activationInterne = useCallback(async (): Promise<boolean> => {
    if (!workspaceId) return false;
    setBanniere(null);
    try {
      const res = await appelerEdgeConnect('zernio.profile.ensure', { workspaceId, label: 'Réseaux sociaux' });
      if (!res.ok) { setBanniere({ ok: false, texte: messageErreurEdge(res) }); return false; }
      const now = new Date().toISOString();
      await connexionsStore.create(connectionToData({
        provider: 'zernio', label: 'Réseaux sociaux (Zernio)', status: 'connected',
        externalLabel: 'Profil Zernio actif', metadata: { plateforme: 'zernio' },
      }, now));
      await chargerComptesEtPosts();
      return true;
    } catch {
      setBanniere({ ok: false, texte: 'L’activation a échoué (réseau). Réessayez dans un instant.' });
      return false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId, chargerComptesEtPosts]);

  const activerProfil = async () => {
    if (occupe) return;
    setOccupe(true);
    try {
      if (await activationInterne()) {
        setBanniere({ ok: true, texte: 'Votre profil Zernio est actif. Connectez maintenant vos comptes ci-dessous (section Découvrir).' });
      }
    } finally { setOccupe(false); }
  };

  const connecterPlateforme = async (slug: string) => {
    if (!workspaceId || occupe) return;
    setOccupe(true);
    setBanniere(null);
    try {
      if (!profilActif && !(await activationInterne())) return;
      const res = await appelerEdgeConnect('zernio.connect.start', { workspaceId, platform: slug });
      if (!res.ok) { setBanniere({ ok: false, texte: messageErreurEdge(res) }); return; }
      const authUrl = res.body.authUrl as string;
      window.open(authUrl, '_blank', 'noopener,noreferrer');
      setBanniere({ ok: true, texte: 'Fenêtre de connexion ouverte : terminez l’autorisation là-bas, puis cliquez sur « Actualiser les comptes » (section Mes comptes).' });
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
      setBanniere({ ok: true, texte: `Compte ${account.username ?? account.platform} déconnecté.` });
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
      if (!put.ok) { setBanniere({ ok: false, texte: `Téléversement refusé par Zernio (HTTP ${put.status}).` }); return; }
      const done = await appelerEdgeConnect('zernio.media.complete', { workspaceId, uploadId });
      if (!done.ok || !done.body.url) { setBanniere({ ok: false, texte: messageErreurEdge(done) }); return; }
      setMedias((m) => [...m, { type: (file.type.startsWith('video') ? 'video' : 'image') as 'image' | 'video', url: done.body.url as string }].slice(0, 10));
    } catch {
      setBanniere({ ok: false, texte: 'Le téléversement a échoué (réseau).' });
    } finally { setTeleversement(false); }
  };

  const preparerEnvoi = () => {
    const dests = comptes.filter((c) => destinationsChoisies.has(c.id));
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
    const resume = dests.map((c) => `${plateformeParSlug(c.platform)?.nom ?? c.platform}${c.username ? ` @${c.username}` : ''}`).join(', ');
    const quand = mode === 'draft' ? 'en brouillon' : mode === 'scheduled' ? `le ${dateProg.replace('T', ' à ')}` : 'maintenant';
    setConfirmation(`Confirmer : ${mode === 'draft' ? 'enregistrer un brouillon' : 'publier'} ${quand} sur ${resume} ?`);
  };

  const confirmerEnvoi = async () => {
    if (!workspaceId || occupe) return;
    setOccupe(true);
    setConfirmation(null);
    try {
      const dests = comptes.filter((c) => destinationsChoisies.has(c.id))
        .map((c) => ({ platform: c.platform, accountId: c.id }));
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
      const res = await appelerEdgeConnect('zernio.posts.create', {
        workspaceId, confirmed: true, idempotencyKey: cleIdempotence,
        content: texte, mediaItems: medias, destinations: dests, mode,
        scheduledFor: mode === 'scheduled' ? dateProg : undefined,
        timezone: tz, source: 'connect',
      });
      if (!res.ok && res.status !== 200) { setBanniere({ ok: false, texte: messageErreurEdge(res) }); return; }
      setBanniere({ ok: true, texte: res.body.duplicate ? 'Cette publication existe déjà chez Zernio (doublon évité).' : 'Publication envoyée à Zernio. Son statut se mettra à jour automatiquement (webhook).' });
      setTexte(''); setMedias([]); setMediaUrl(''); setDestinationsChoisies(new Set());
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
      // Relance officielle Zernio : POST /v2/posts/{id}/retries (le serveur
      // réessaie uniquement les destinations échouées, sans republier ce
      // qui a déjà réussi).
      const res = await appelerEdgeConnect('zernio.posts.retry', { workspaceId, localId: post.id });
      if (!res.ok) { setBanniere({ ok: false, texte: messageErreurEdge(res) }); return; }
      setBanniere({ ok: true, texte: 'Destinations échouées relancées chez Zernio.' });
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
      const res = await appelerEdgeConnect('zernio.analytics.posts', { workspaceId, limit: 50 });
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

  const comptesParPlateforme = (slug: string) => comptes.filter((c) => c.platform === slug);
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

  const metriquesZernio = lignesMetriques(stats);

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
                  <span
                    aria-hidden
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white shadow-inner"
                    style={{ backgroundColor: p.couleur }}
                  >
                    {p.nom.replace(/^(X|Google)/, (m) => (m === 'X' ? 'X' : 'G')).charAt(0)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-semibold text-white">{p.nom}</h3>
                    <p className="text-[11px] uppercase tracking-wider text-slate-500">{SOCIAL_CATEGORY_LIBELLES[p.categorie]}</p>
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
        Catalogue vérifié sur la documentation officielle Zernio le 29 décembre 2026 (12 plateformes sociales + canaux de discussion).
        Une plateforme marquée « Non connectable » n’est jamais proposée à la connexion.
      </p>
    </Panneau>
  );

  const renderSectionB = () => (
    <Panneau titre="B · Mes comptes connectés">
      {!profilActif && (
        <div className="mb-4 rounded-xl border border-cyan-400/25 bg-cyan-400/[0.06] px-3 py-3">
          <p className="text-sm leading-relaxed text-cyan-50">
            SORAHNEX va créer un profil Zernio dédié à votre entreprise, puis vous connecterez
            vos comptes via les écrans officiels Zernio (section A · Découvrir).
          </p>
          <button type="button" disabled={occupe} onClick={() => void activerProfil()} className={cn(btnCyan, 'mt-3 flex items-center gap-2 disabled:opacity-40')}>
            {occupe ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} Activer mes réseaux sociaux
          </button>
        </div>
      )}
      <div className="mb-3 flex justify-end">
        <button type="button" disabled={occupe} onClick={() => void chargerComptesEtPosts()} className={cn(btnGhost, 'flex items-center gap-2 text-xs disabled:opacity-40')}>
          <RefreshCw size={13} /> Actualiser les comptes
        </button>
      </div>
      {comptes.length === 0 ? (
        <Vide texte="Aucun compte connecté pour le moment. Choisissez une plateforme dans la section Découvrir, puis « Connecter mon compte »." />
      ) : (
        <ul className="space-y-2">
          {comptes.map((c) => {
            const def = plateformeParSlug(c.platform);
            const reconnexion = c.needsReconnection === true || c.status === 'needs_reconnection';
            return (
              <li key={c.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
                {typeof c.avatarUrl === 'string' && c.avatarUrl.startsWith('https://') ? (
                  <img src={c.avatarUrl} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" referrerPolicy="no-referrer" />
                ) : (
                  <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white" style={{ backgroundColor: def?.couleur ?? '#334155' }}>
                    {(def?.nom ?? c.platform).charAt(0)}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-white">
                    {def?.nom ?? c.platform}
                    {(c.username || c.displayName) && <span className="ml-2 font-normal text-slate-300">@{c.username ?? c.displayName}</span>}
                  </p>
                  <p className="text-xs text-slate-500">
                    {reconnexion
                      ? 'Reconnexion requise : la session du réseau a expiré — reconnectez le compte.'
                      : (STATUT_LIBELLES[c.status ?? ''] ?? c.status ?? 'Connecté')}
                  </p>
                </div>
                {reconnexion
                  ? <BadgeStatut texte="Reconnexion requise" ton="amber" />
                  : <BadgeStatut texte="Connecté" ton="emerald" />}
                <div className="flex gap-1.5">
                  {reconnexion && (
                    <button
                      type="button"
                      disabled={occupe}
                      onClick={() => void connecterPlateforme(c.platform)}
                      className="rounded-full bg-cyan-400 px-3 py-1 text-xs font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:opacity-40"
                    >
                      Reconnecter
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={occupe}
                    onClick={() => { if (window.confirm(`Déconnecter ${def?.nom ?? c.platform} @${c.username ?? ''} ? Le compte reste sur le réseau, seule la connexion SORAHNEX est retirée.`)) void deconnecterCompte(c); }}
                    className="rounded-full bg-white/[0.06] px-3 py-1 text-xs font-medium text-slate-300 transition hover:bg-rose-400/20 hover:text-rose-100 disabled:opacity-40"
                  >
                    Déconnecter
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
        Plusieurs comptes par plateforme sont acceptés lorsque le réseau le permet (plusieurs Pages Facebook,
        organisations LinkedIn…). Chaque entreprise ne voit que ses propres comptes (profil Zernio = espace de travail).
      </p>
    </Panneau>
  );

  const renderSectionC = () => (
    <>
      <Panneau titre="C · Publications — créer, programmer, brouillons">
        <div className="space-y-3">
          <Champ label="Texte de la publication">
            <textarea
              className={cn(inputCls, 'min-h-[90px] resize-y')}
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
              <div className="flex flex-wrap gap-2">
                {comptes.map((c) => {
                  const coche = destinationsChoisies.has(c.id);
                  const def = plateformeParSlug(c.platform);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      aria-pressed={coche}
                      onClick={() => setDestinationsChoisies((s) => { const n = new Set(s); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); return n; })}
                      className={cn(
                        'rounded-full px-3 py-1 text-xs font-medium transition',
                        coche ? 'bg-cyan-400 text-slate-950' : 'bg-white/[0.06] text-slate-300 hover:bg-white/[0.1]',
                      )}
                    >
                      {def?.nom ?? c.platform}{c.username ? ` @${c.username}` : ''}{def?.mediaRequis ? ' · média requis' : ''}
                    </button>
                  );
                })}
              </div>
            )}
            <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
              Le même contenu part vers chaque compte choisi ; Zernio adapte le format à chaque réseau
              (un média est exigé pour Instagram, TikTok, YouTube et Pinterest — vérifié avant l’envoi).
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
                {plateformeParSlug(c.platform)?.nom ?? c.platform}{c.username ? ` @${c.username}` : ''}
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
          {occupe ? <Loader2 size={14} className="animate-spin" /> : <BarChart3 size={14} />} Charger les métriques Zernio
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
        <p className="text-sm font-semibold text-white">Métriques renvoyées par Zernio pour votre profil</p>
        <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
          Portée, impressions et interactions sont fournies par chaque réseau lorsque son API les expose ;
          les plateformes qui ne les donnent pas n’apparaissent simplement pas ci-dessous — rien n’est estimé.
        </p>
        {!stats ? (
          <p className="mt-3 text-xs text-slate-500">Cliquez sur « Charger les métriques Zernio » pour interroger Zernio (GET /v2/metrics/posts, via le serveur SORAHNEX).</p>
        ) : metriquesZernio.length === 0 ? (
          <p className="mt-3 text-xs text-slate-400">Zernio n’a renvoyé aucune métrique exploitable pour le moment (aucune publication mesurable, ou réseau sans API de statistiques).</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {metriquesZernio.slice(0, 20).map((m, i) => {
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
            <summary className="cursor-pointer text-xs font-medium text-cyan-300">Voir la réponse brute de Zernio</summary>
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
        Centralisez vos conversations privées (Facebook/Messenger, Instagram…) connectées via Zernio
        et répondez depuis SORAHNEX — chaque envoi est confirmé par vous avant départ.
      </p>
      <div className="mt-3">
        <button type="button" disabled={occupe} onClick={() => void chargerConversations()} className={cn(btnGhost, 'flex items-center gap-2 disabled:opacity-40')}>
          {occupe ? <Loader2 size={14} className="animate-spin" /> : <MessageSquare size={14} />} Charger la boîte de réception
        </button>
      </div>
      {!conversationsChargees ? (
        <Vide texte="Boîte de réception non chargée. Cliquez sur « Charger la boîte de réception » — les conversations de vos comptes connectés s’afficheront ici." />
      ) : conversations.length === 0 ? (
        <Vide texte="Aucune conversation active renvoyée par Zernio pour le moment." />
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
      <div className="mt-4 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
        <p className="flex items-start gap-2 text-xs leading-relaxed text-slate-400">
          <TriangleAlert size={14} className="mt-0.5 shrink-0 text-amber-300" />
          <span>
            <span className="font-semibold text-slate-200">Commentaires :</span> Zernio expose des endpoints officiels
            pour lire et répondre aux commentaires (GET/POST /v2/comments, confirmés le 29 décembre 2026 via le
            catalogue d’opérations). Leur branchement dans cet écran est prévu après le premier test réel —
            d’ici là, rien n’est présenté comme disponible alors que ce n’est pas encore câblé. La boîte de
            réception ci-dessus, elle, est câblée dès l’activation du service.
          </span>
        </p>
      </div>
    </Panneau>
  );

  const renderSectionServiceAbsent = () => (
    <Panneau titre="Service pas encore en ligne">
      <p className="flex items-start gap-2 text-sm leading-relaxed text-amber-100">
        <TriangleAlert size={16} className="mt-0.5 shrink-0 text-amber-300" />
        <span>{messageService}</span>
      </p>
      <p className="mt-3 text-xs leading-relaxed text-slate-500">
        Côté plateforme, l’activation requiert : 1) la clé API plateforme Zernio — déjà configurée côté serveur —
        2) le déploiement de l’Edge Function `sorahnex-connect`. Aucun compte social ne peut être connecté tant
        que ces éléments ne sont pas en place — et rien n’est simulé en attendant. Le catalogue ci-dessous reste
        consultable en lecture.
      </p>
    </Panneau>
  );

  return (
    <div className="space-y-5">
      <p className="flex items-start gap-2 text-sm leading-relaxed text-slate-400">
        <ShieldCheck size={16} className="mt-0.5 shrink-0 text-emerald-300" />
        Chaque entreprise a son propre profil Zernio : vos comptes sociaux ne sont visibles que par vous.
        La clé API Zernio est une clé plateforme SORAHNEX, conservée côté serveur — vous n’avez rien à installer ni à payer chez Zernio pour commencer.
      </p>

      {banniere && (
        <p className={cn(
          'flex items-start gap-2 rounded-xl px-3 py-2 text-sm',
          banniere.ok ? 'border border-emerald-400/30 bg-emerald-400/10 text-emerald-100' : 'border border-rose-400/30 bg-rose-400/10 text-rose-100',
        )}>
          {banniere.ok ? <CheckCircle2 size={16} className="mt-0.5 shrink-0" /> : <XCircle size={16} className="mt-0.5 shrink-0" />}
          <span>{banniere.texte}</span>
        </p>
      )}

      {etatService === 'chargement' && (
        <p className="flex items-center gap-2 text-sm text-slate-400"><Loader2 size={16} className="animate-spin" /> Vérification du service Zernio…</p>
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
