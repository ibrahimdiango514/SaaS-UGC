/**
 * SORAHNEX Connect — panneau Réseaux sociaux (Zernio, Phase 2).
 *
 * Tout passe par l'Edge Function `sorahnex-connect` (clé plateforme
 * `ZERNIO_API_KEY` côté serveur uniquement — jamais ici). Si la clé ou le
 * service ne sont pas encore en place, le panneau l'affiche honnêtement
 * et ne simule rien : aucun compte « connecté » fictif, aucune publication
 * simulée.
 *
 * Règles de confirmation : publier, programmer et répondre à un message
 * exigent une confirmation explicite dans l'interface, et l'Edge refuse
 * (`confirmed:true` obligatoire côté serveur). L'Agent IA ne fait que
 * préparer des brouillons (`bg2_social_posts`, statut `brouillon`).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Loader2, MessageSquare, RefreshCw, Send, ShieldCheck, TriangleAlert, XCircle } from 'lucide-react';
import { useRecords } from '../business/records/useRecords';
import { CONNECT_CATEGORIES, SOCIAL_CATEGORIES, connectionToData } from '../connect/model';
import type { BGCharge } from './data';
import { BadgeStatut, Champ, Panneau, Vide, btnCyan, btnGhost, inputCls } from './ui';
import { cn } from '../components/ui';
import { appelerEdgeConnect, type ResultatEdge } from './Connect';

interface PlateformeMeta {
  slug: string;
  nom: string;
  note?: string;
  indisponible?: string;
}

const PLATEFORMES: PlateformeMeta[] = [
  { slug: 'facebook', nom: 'Facebook Pages', note: 'Vous choisirez vos Pages dans l’écran Zernio.' },
  { slug: 'instagram', nom: 'Instagram' },
  { slug: 'tiktok', nom: 'TikTok' },
  { slug: 'linkedin', nom: 'LinkedIn', note: 'Vous choisirez vos organisations dans l’écran Zernio.' },
  { slug: 'youtube', nom: 'YouTube' },
  { slug: 'twitter', nom: 'X (Twitter)', note: 'Nécessite des crédits X prépayés côté Zernio (sinon refus 402).' },
  { slug: 'pinterest', nom: 'Pinterest' },
  { slug: 'threads', nom: 'Threads' },
  { slug: 'snapchat', nom: 'Snapchat' },
  { slug: 'bluesky', nom: 'Bluesky' },
  { slug: 'reddit', nom: 'Reddit', indisponible: 'Indisponible chez Zernio pour le moment : Reddit bloque les applications tierces.' },
];

interface CompteSocial {
  id: string;
  platform: string;
  username?: string;
  displayName?: string;
  status?: string;
  needsReconnection?: boolean;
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

interface BrouillonRecu { texte: string; mediaUrl?: string }

export function SocialPanel({ bg }: { bg: BGCharge }) {
  const workspaceId = bg.workspaceId;
  const connexionsStore = useRecords(CONNECT_CATEGORIES.connections, workspaceId);
  const brouillonsStore = useRecords(SOCIAL_CATEGORIES.posts, workspaceId);
  const [etatService, setEtatService] = useState<'chargement' | 'absent' | 'non_configure' | 'pret'>('chargement');
  const [messageService, setMessageService] = useState('');
  const [comptes, setComptes] = useState<CompteSocial[]>([]);
  const [posts, setPosts] = useState<PostServeur[]>([]);
  const [occupe, setOccupe] = useState(false);
  const [banniere, setBanniere] = useState<{ ok: boolean; texte: string } | null>(null);

  // Compositeur
  const [texte, setTexte] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [medias, setMedias] = useState<Array<{ type: 'image' | 'video'; url: string }>>([]);
  const [destinationsChoisies, setDestinationsChoisies] = useState<Set<string>>(new Set());
  const [mode, setMode] = useState<'now' | 'scheduled' | 'draft'>('now');
  const [dateProg, setDateProg] = useState('');
  const [cleIdempotence, setCleIdempotence] = useState(() => crypto.randomUUID());
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [televersement, setTeleversement] = useState(false);

  // Boîte de réception
  const [conversations, setConversations] = useState<Array<Record<string, unknown>>>([]);
  const [reponse, setReponse] = useState<Record<string, string>>({});
  const [convChoisie, setConvChoisie] = useState<string | null>(null);

  // Statistiques
  const [stats, setStats] = useState<Record<string, unknown> | null>(null);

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
          if (!annule) setBanniere({ ok: true, texte: 'Contenu reçu de SORAHNEX Studio : vérifiez-le ci-dessous puis confirmez l’envoi.' });
        }
      } catch { /* handoff optionnel */ }

      const res = await appelerEdgeConnect('zernio.status', {});
      if (annule) return;
      if (res.status === 404) {
        setEtatService('absent');
        setMessageService('Le service SORAHNEX Connect n’est pas encore en ligne sur ce serveur. Les réseaux sociaux seront activés au déploiement final, avec la clé API plateforme Zernio.');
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

  const activerProfil = async () => {
    if (!workspaceId || occupe) return;
    setOccupe(true);
    setBanniere(null);
    try {
      const res = await appelerEdgeConnect('zernio.profile.ensure', { workspaceId, label: 'Réseaux sociaux' });
      if (!res.ok) { setBanniere({ ok: false, texte: messageErreurEdge(res) }); return; }
      const now = new Date().toISOString();
      await connexionsStore.create(connectionToData({
        provider: 'zernio', label: 'Réseaux sociaux (Zernio)', status: 'connected',
        externalLabel: 'Profil Zernio actif', metadata: { plateforme: 'zernio' },
      }, now));
      setBanniere({ ok: true, texte: 'Votre profil Zernio est actif. Connectez maintenant vos comptes ci-dessous.' });
      await chargerComptesEtPosts();
    } catch {
      setBanniere({ ok: false, texte: 'L’activation a échoué (réseau). Réessayez dans un instant.' });
    } finally { setOccupe(false); }
  };

  const connecterPlateforme = async (slug: string) => {
    if (!workspaceId || occupe) return;
    setOccupe(true);
    setBanniere(null);
    try {
      const res = await appelerEdgeConnect('zernio.connect.start', { workspaceId, platform: slug });
      if (!res.ok) { setBanniere({ ok: false, texte: messageErreurEdge(res) }); return; }
      const authUrl = res.body.authUrl as string;
      window.open(authUrl, '_blank', 'noopener,noreferrer');
      setBanniere({ ok: true, texte: 'Fenêtre de connexion ouverte : terminez l’autorisation là-bas, puis cliquez sur « Actualiser les comptes ».' });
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
    if (destinationsChoisies.size === 0) { setBanniere({ ok: false, texte: 'Choisissez au moins un compte connecté de destination.' }); return; }
    if (mode !== 'draft' && !texte.trim() && medias.length === 0) { setBanniere({ ok: false, texte: 'Écrivez un texte ou ajoutez un média.' }); return; }
    if (mode === 'scheduled' && !dateProg) { setBanniere({ ok: false, texte: 'Choisissez une date et une heure de programmation.' }); return; }
    const dests = comptes.filter((c) => destinationsChoisies.has(c.id));
    const resume = dests.map((c) => `${c.platform}${c.username ? ` @${c.username}` : ''}`).join(', ');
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
      const res = await appelerEdgeConnect('zernio.posts.retry', { workspaceId, localId: post.id });
      if (!res.ok) { setBanniere({ ok: false, texte: messageErreurEdge(res) }); return; }
      setBanniere({ ok: true, texte: 'Publication relancée : une nouvelle tentative d’envoi est partie.' });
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
      const res = await appelerEdgeConnect('zernio.analytics.posts', { workspaceId });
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
      const res = await appelerEdgeConnect('zernio.inbox.conversations', { workspaceId });
      if (!res.ok) { setBanniere({ ok: false, texte: messageErreurEdge(res) }); return; }
      setConversations((res.body.conversations ?? []) as Array<Record<string, unknown>>);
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

      {(etatService === 'absent' || etatService === 'non_configure') && (
        <Panneau titre="Réseaux sociaux — pas encore activables">
          <p className="flex items-start gap-2 text-sm leading-relaxed text-amber-100">
            <TriangleAlert size={16} className="mt-0.5 shrink-0 text-amber-300" />
            <span>{messageService}</span>
          </p>
          <p className="mt-3 text-xs leading-relaxed text-slate-500">
            Côté plateforme, l’activation requiert : 1) un compte Zernio SORAHNEX avec clé API
            (`ZERNIO_API_KEY`), 2) le déploiement de l’Edge Function `sorahnex-connect`.
            Aucun compte social ne peut être connecté tant que ces deux éléments ne sont pas en place — et rien n’est simulé en attendant.
          </p>
        </Panneau>
      )}

      {etatService === 'pret' && (
        <>
          {!profilActif ? (
            <Panneau titre="Activer vos réseaux sociaux">
              <p className="text-sm leading-relaxed text-slate-300">
                SORAHNEX va créer un profil Zernio dédié à votre entreprise, puis vous connecterez
                vos comptes (Facebook Pages, Instagram, TikTok, LinkedIn, YouTube, X, Pinterest,
                Threads, Snapchat, Bluesky) via les écrans officiels Zernio.
              </p>
              <button type="button" disabled={occupe} onClick={() => void activerProfil()} className={cn(btnCyan, 'mt-4 flex items-center gap-2 disabled:opacity-40')}>
                {occupe ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} Activer mes réseaux sociaux
              </button>
            </Panneau>
          ) : (
            <>
              <Panneau titre="Vos comptes connectés">
                <div className="mb-3 flex justify-end">
                  <button type="button" disabled={occupe} onClick={() => void chargerComptesEtPosts()} className={cn(btnGhost, 'flex items-center gap-2 text-xs disabled:opacity-40')}>
                    <RefreshCw size={13} /> Actualiser les comptes
                  </button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {PLATEFORMES.map((p) => {
                    const lies = comptesParPlateforme(p.slug);
                    return (
                      <article key={p.slug} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-semibold text-white">{p.nom}</h3>
                          {lies.length > 0 && <BadgeStatut texte={`${lies.length} connecté(s)`} ton="emerald" />}
                        </div>
                        {p.indisponible ? (
                          <p className="mt-2 flex items-start gap-1.5 text-xs leading-relaxed text-amber-200">
                            <TriangleAlert size={13} className="mt-0.5 shrink-0" /> {p.indisponible}
                          </p>
                        ) : lies.length > 0 ? (
                          <ul className="mt-2 space-y-1.5">
                            {lies.map((c) => (
                              <li key={c.id} className="flex items-center justify-between gap-2 text-xs">
                                <span className="min-w-0 truncate text-slate-300">
                                  @{c.username ?? c.displayName ?? c.id}
                                  {c.needsReconnection && <span className="ml-1 text-amber-300">(reconnexion requise)</span>}
                                </span>
                                <button
                                  type="button"
                                  disabled={occupe}
                                  onClick={() => { if (window.confirm(`Déconnecter ${p.nom} @${c.username ?? ''} ?`)) void deconnecterCompte(c); }}
                                  className="shrink-0 rounded-full bg-white/[0.06] px-2 py-0.5 font-medium text-slate-300 transition hover:bg-rose-400/20 hover:text-rose-100 disabled:opacity-40"
                                >
                                  Déconnecter
                                </button>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <>
                            <p className="mt-1 text-xs text-slate-500">{p.note ?? 'Aucun compte connecté.'}</p>
                            <button
                              type="button"
                              disabled={occupe}
                              onClick={() => void connecterPlateforme(p.slug)}
                              className="mt-2.5 rounded-full bg-cyan-400 px-3 py-1 text-xs font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:opacity-40"
                            >
                              Connecter
                            </button>
                          </>
                        )}
                      </article>
                    );
                  })}
                </div>
              </Panneau>

              <Panneau titre="Publier ou programmer">
                <div className="space-y-3">
                  <Champ label="Texte de la publication">
                    <textarea
                      className={cn(inputCls, 'min-h-[90px] resize-y')}
                      value={texte}
                      maxLength={5000}
                      onChange={(e) => setTexte(e.target.value)}
                      placeholder="Votre message… (Instagram, TikTok et YouTube exigent une image ou une vidéo)"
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
                  <Champ label="Comptes de destination">
                    {comptes.length === 0 ? (
                      <p className="text-xs text-slate-500">Connectez d’abord au moins un compte ci-dessus.</p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {comptes.map((c) => {
                          const coche = destinationsChoisies.has(c.id);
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
                              {c.platform}{c.username ? ` @${c.username}` : ''}
                            </button>
                          );
                        })}
                      </div>
                    )}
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

              <Panneau titre="Publications">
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
                            {(p.destinations ?? []).map((d) => d.platform).join(', ')}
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
                            <button type="button" disabled={occupe} onClick={() => { if (window.confirm('Relancer l’envoi de cette publication ?')) void relancerPost(p); }} className="rounded-full bg-cyan-400 px-3 py-1 text-xs font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:opacity-40">
                              Relancer
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="button" disabled={occupe} onClick={() => void chargerStats()} className={cn(btnGhost, 'flex items-center gap-2 disabled:opacity-40')}>
                    Voir les statistiques
                  </button>
                  <button type="button" disabled={occupe} onClick={() => void chargerConversations()} className={cn(btnGhost, 'flex items-center gap-2 disabled:opacity-40')}>
                    <MessageSquare size={14} /> Boîte de réception
                  </button>
                </div>
                {stats && (
                  <div className="mt-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-xs leading-relaxed text-slate-300">
                    <p className="font-semibold text-white">Statistiques renvoyées par Zernio</p>
                    <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-words text-slate-400">
                      {JSON.stringify(stats, null, 1).slice(0, 4000)}
                    </pre>
                  </div>
                )}
                {conversations.length > 0 && (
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
              </Panneau>
            </>
          )}
        </>
      )}
    </div>
  );
}
