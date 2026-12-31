/**
 * SORAHNEX Connect — espace central des connexions externes (Phase 0).
 *
 * Trois onglets : Découvrir (catalogue du registre), Mes connexions (état
 * persisté par entreprise), Journal (historique des actions).
 *
 * ## Honnêteté Phase 0
 *
 * - Les métadonnées de connexion (fournisseur, libellé, statut, jamais un
 *   secret) sont persistées dès aujourd'hui via `module_records`.
 * - Telegram : le test `getMe` est **réel** et exécuté depuis le navigateur ;
 *   le jeton n'est **pas** conservé (coffre serveur au déploiement final).
 * - WooCommerce / PrestaShop / paiements : l'adaptateur serveur existe
 *   (`sorahnex-connect`) mais n'est pas déployé tant que le déploiement final
 *   n'est pas autorisé — l'interface le dit explicitement au lieu de simuler
 *   un succès.
 */
import { useMemo, useState, type FormEvent } from 'react';
import { CheckCircle2, KeyRound, Loader2, PlugZap, RefreshCw, ShieldCheck, TriangleAlert, XCircle } from 'lucide-react';
import { useRecords } from '../business/records/useRecords';
import { supabase, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../lib/supabase';
import {
  ACTIVATION_LIBELLES, CONNECTORS, TIER_LIBELLES,
  connecteurOuInconnu, type ConnectorDefinition,
} from '../connect/registry';
import {
  CONNECT_CATEGORIES, CONNECTION_STATUS_LIBELLES, RUN_ACTION_LIBELLES,
  connectionFromRecord, connectionToData, runFromRecord, runToData,
  type ConnectorConnectionStatus,
} from '../connect/model';
import type { BGCharge } from './data';
import { BadgeStatut, BoutonSupprimer, Champ, EntetePage, Panneau, Vide, btnCyan, btnGhost, inputCls } from './ui';
import { cn } from '../components/ui';
import { SocialPanel } from './SocialZernio';

type Onglet = 'decouvrir' | 'connexions' | 'journal' | 'social';

const TON_STATUT: Record<ConnectorConnectionStatus, 'emerald' | 'cyan' | 'amber' | 'rose'> = {
  connected: 'emerald',
  test_ok: 'cyan',
  configured: 'cyan',
  error: 'rose',
  disconnected: 'amber',
};

interface ResultatTest {
  ok: boolean;
  message: string;
}

export interface ResultatEdge { ok: boolean; status: number; body: Record<string, unknown> }

/** Appel authentifié à l'Edge `sorahnex-connect` (réutilisé par le panneau Zernio). */
export async function appelerEdgeConnect(action: string, payload: Record<string, unknown>): Promise<ResultatEdge> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token ?? '';
  const res = await fetch(`${SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/sorahnex-connect`, {
    method: 'POST',
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...payload }),
  });
  let body: Record<string, unknown> = {};
  try { body = (await res.json()) as Record<string, unknown>; } catch { body = {}; }
  return { ok: res.status >= 200 && res.status < 300, status: res.status, body };
}

/** Test réel Telegram depuis le navigateur (getMe). Le jeton n'est pas conservé. */
async function testerTelegram(token: string): Promise<ResultatTest> {
  const propre = token.trim();
  if (!/^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(propre)) {
    return { ok: false, message: 'Format de jeton Telegram inattendu (le jeton BotFather ressemble à « 123456789:AA… »).' };
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${propre}/getMe`);
    const body = (await res.json().catch(() => null)) as { ok?: boolean; description?: string; result?: { username?: string; first_name?: string } } | null;
    if (res.ok && body?.ok && body.result?.username) {
      return { ok: true, message: `Bot vérifié : @${body.result.username}${body.result.first_name ? ` (${body.result.first_name})` : ''}.` };
    }
    return { ok: false, message: `Telegram a refusé ce jeton${body?.description ? ` : ${body.description}` : ` (HTTP ${res.status})`}.` };
  } catch {
    return { ok: false, message: 'Impossible de joindre Telegram depuis cet appareil. Vérifiez votre connexion puis réessayez.' };
  }
}

function AvatarConnecteur({ def, taille = 40 }: { def: ConnectorDefinition; taille?: number }) {
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-xl font-bold text-white"
      style={{ width: taille, height: taille, backgroundColor: def.couleur, fontSize: taille * 0.42 }}
      aria-hidden="true"
    >
      {def.nom.charAt(0)}
    </span>
  );
}

export function ConnectPage({ bg }: { bg: BGCharge }) {
  const workspaceId = bg.workspaceId;
  const connexionsStore = useRecords(CONNECT_CATEGORIES.connections, workspaceId);
  const runsStore = useRecords(CONNECT_CATEGORIES.runs, workspaceId);
  const [onglet, setOnglet] = useState<Onglet>(() => (
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('tab') === 'social' ? 'social' : 'decouvrir'
  ));
  const [selectionne, setSelectionne] = useState<ConnectorDefinition | null>(null);

  const connexions = useMemo(
    () => connexionsStore.records.map((r) => ({ id: r.id, data: connectionFromRecord(r.data) })),
    [connexionsStore.records],
  );
  // Statut réel par fournisseur (le plus avancé gagne) : jamais un badge
  // « Connectée » codé en dur pour une simple configuration ou un test.
  const statutParFournisseur = useMemo(() => {
    const rang: Record<ConnectorConnectionStatus, number> = {
      connected: 4, test_ok: 3, configured: 2, error: 1, disconnected: 0,
    };
    const carte = new Map<string, ConnectorConnectionStatus>();
    for (const c of connexions) {
      const actuel = carte.get(c.data.provider);
      if (!actuel || rang[c.data.status] > rang[actuel]) carte.set(c.data.provider, c.data.status);
    }
    return carte;
  }, [connexions]);
  const journal = useMemo(
    () => runsStore.records.map((r) => ({ id: r.id, data: runFromRecord(r.data) })).sort((a, b) => b.data.at.localeCompare(a.data.at)),
    [runsStore.records],
  );

  const journaliser = async (run: Parameters<typeof runToData>[0]) => {
    try { await runsStore.create(runToData(run)); } catch { /* le journal ne doit jamais bloquer l'action */ }
  };

  const deconnecter = async (id: string, provider: string, label: string, statut: ConnectorConnectionStatus) => {
    // Statut 'connected' = connexion réellement établie côté serveur (coffre
    // Vault / profil Zernio) : on demande d'abord sa révocation à l'Edge
    // (best-effort : le service peut ne pas être déployé), puis on retire le
    // miroir local. Le journal dit exactement ce qui a été fait — jamais une
    // révocation prétendue non obtenue.
    let detail = 'Connexion retirée de votre espace SORAHNEX. Pensez à révoquer l\'accès côté fournisseur si nécessaire.';
    let ok = true;
    if (statut === 'connected' && workspaceId) {
      try {
        const res = await appelerEdgeConnect('connector.disconnect', { provider, workspaceId });
        if (res.ok && (res.body as { ok?: boolean }).ok) {
          detail = 'Connexion révoquée côté serveur (secrets purgés / accès coupés) et retirée de votre espace.';
        } else if (res.status === 404) {
          detail = 'Connexion retirée de votre espace. Le service Connect n’est pas encore en ligne sur ce serveur : aucune révocation serveur n’était applicable — pensez à révoquer l’accès côté fournisseur si nécessaire.';
        } else {
          ok = false;
          detail = `Retirée de votre espace, mais la révocation côté serveur a échoué (HTTP ${res.status}) : révoquez l'accès chez le fournisseur ou réessayez la déconnexion depuis « Découvrir ».`;
        }
      } catch {
        ok = false;
        detail = 'Retirée de votre espace, mais la révocation côté serveur n’a pas pu aboutir (réseau) : pensez à révoquer l’accès côté fournisseur.';
      }
    } else if (statut === 'test_ok') {
      detail = 'Connexion retirée de votre espace. Aucun accès serveur n’était associé (test seul, jeton jamais conservé).';
    } else if (statut === 'configured') {
      detail = 'Configuration retirée de votre espace. Les envois n’avaient jamais démarré (service au déploiement final).';
    }
    await connexionsStore.remove(id);
    await journaliser({
      provider, connectionLabel: label, action: 'disconnect', ok,
      detail,
      at: new Date().toISOString(),
    });
  };

  const onglets: Array<{ cle: Onglet; label: string }> = [
    { cle: 'decouvrir', label: 'Découvrir' },
    { cle: 'connexions', label: `Mes connexions${connexions.length ? ` (${connexions.length})` : ''}` },
    { cle: 'journal', label: 'Journal' },
    { cle: 'social', label: 'Réseaux sociaux' },
  ];

  return (
    <div>
      <EntetePage
        titre="SORAHNEX Connect"
        sousTitre="Connectez vos boutiques, réseaux sociaux et outils : leurs données alimentent vos fonctions Business Grow, sans ressaisie."
      aide={<>
          Chaque connexion alimente vos fonctions Business Grow avec les données de l’outil connecté, sans ressaisie manuelle.
          L’état de chaque connexion est lu depuis le service concerné ; en cas d’indisponibilité, l’écran l’indique plutôt que de simuler.
        </>} />

      <div className="mb-5 flex flex-wrap gap-1.5" role="tablist" aria-label="SORAHNEX Connect">
        {onglets.map((o) => (
          <button
            key={o.cle}
            type="button"
            role="tab"
            aria-selected={onglet === o.cle}
            onClick={() => setOnglet(o.cle)}
            className={cn(
              'rounded-full px-3.5 py-1.5 text-sm font-semibold transition',
              onglet === o.cle ? 'bg-cyan-400 text-slate-950' : 'bg-white/[0.05] text-slate-300 hover:bg-white/[0.09]',
            )}
          >
            {o.label}
          </button>
        ))}
      </div>

      {(connexionsStore.error || runsStore.error) && onglet !== 'decouvrir' && (
        <p className="mb-4 rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-2 text-sm text-amber-100">
          {connexionsStore.error ?? runsStore.error}
        </p>
      )}

      {onglet === 'decouvrir' && (
        <>
          {selectionne && (
            <AssistantConnexion
              def={selectionne}
              workspaceId={workspaceId}
              onFermer={() => setSelectionne(null)}
              onTermine={async (run) => {
                await journaliser(run);
                setSelectionne(null);
                setOnglet('connexions');
                // L'assistant écrit via sa propre instance de useRecords :
                // sans relecture explicite, cette page garderait la liste
                // d'avant l'enregistrement jusqu'au rechargement.
                await connexionsStore.reload();
              }}
            />
          )}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {CONNECTORS.map((def) => {
              const deja = statutParFournisseur.has(def.id);
              const statutFournisseur = statutParFournisseur.get(def.id);
              const ouvrant = def.activation === 'client_probe' || def.activation === 'backend_pending' || def.activation === 'config_only';
              return (
                <article
                  key={def.id}
                  className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4 transition hover:border-cyan-400/40 hover:bg-white/[0.04]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <AvatarConnecteur def={def} />
                      <div>
                        <h3 className="font-semibold text-white">{def.nom}</h3>
                        <p className="text-[11px] uppercase tracking-wider text-slate-500">{def.categorie}</p>
                      </div>
                    </div>
                    {statutFournisseur && (
                      <BadgeStatut
                        texte={CONNECTION_STATUS_LIBELLES[statutFournisseur]}
                        ton={TON_STATUT[statutFournisseur]}
                      />
                    )}
                  </div>
                  <p className="mt-3 text-sm text-slate-400">{def.accroche}</p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {def.capacites.map((c) => (
                      <span key={c} className="rounded-full bg-white/[0.05] px-2 py-0.5 text-[11px] text-slate-300">{c}</span>
                    ))}
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-slate-400">
                      {TIER_LIBELLES[def.tier]} · {ACTIVATION_LIBELLES[def.activation]}
                    </span>
                    <button
                      type="button"
                      disabled={!ouvrant}
                      onClick={() => setSelectionne(def)}
                      className={cn(
                        'rounded-full px-3.5 py-1.5 text-sm font-semibold transition flex items-center gap-1.5',
                        ouvrant ? 'bg-cyan-400 text-slate-950 hover:bg-cyan-300' : 'cursor-not-allowed bg-white/[0.06] text-slate-500',
                      )}
                    >
                      <PlugZap size={14} />
                      {deja ? 'Configurer' : def.activation === 'phase2' ? 'Phase 2' : def.activation === 'phase3' ? 'Bientôt' : def.activation === 'evaluation' ? 'Évaluation requise' : 'Connecter'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
          <p className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-slate-500">
            <ShieldCheck size={14} className="mt-0.5 shrink-0 text-emerald-300" />
            Vos identifiants ne sont jamais stockés dans votre navigateur ni visibles par les autres membres.
            Les clés sont chiffrées côté serveur (coffre dédié par entreprise) et ne servent qu'à joindre
            vos propres comptes. Chaque entreprise voit uniquement ses connexions.
          </p>
        </>
      )}

      {onglet === 'connexions' && (
        <Panneau titre="Mes connexions">
          {connexionsStore.loading ? (
            <p className="flex items-center gap-2 text-sm text-slate-400"><Loader2 size={16} className="animate-spin" /> Chargement de vos connexions…</p>
          ) : connexions.length === 0 ? (
            <Vide texte="Aucune connexion pour le moment. Ouvrez « Découvrir » pour brancher votre première boutique ou service." />
          ) : (
            <ul className="divide-y divide-white/[0.06]">
              {connexions.map((c) => {
                const def = connecteurOuInconnu(c.data.provider);
                return (
                  <li key={c.id} className="flex flex-wrap items-center gap-3 py-3">
                    <AvatarConnecteur def={def} taille={36} />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-white">{c.data.label}</p>
                      <p className="text-xs text-slate-500">
                        {def.nom}
                        {c.data.externalLabel ? ` · ${c.data.externalLabel}` : ''}
                        {c.data.lastSyncAt ? ` · Dernière synchro : ${c.data.lastSyncAt.slice(0, 10)}` : ''}
                      </p>
                      {c.data.lastError && <p className="text-xs text-rose-300">{c.data.lastError}</p>}
                    </div>
                    <BadgeStatut texte={CONNECTION_STATUS_LIBELLES[c.data.status]} ton={TON_STATUT[c.data.status]} />
                    <BoutonSupprimer
                      libelle="Déconnecter"
                      confirmation={c.data.status === 'connected'
                        ? 'Déconnecter ce service ? L’accès sera révoqué côté serveur SORAHNEX (secrets purgés), puis la connexion sera retirée de votre espace.'
                        : 'Déconnecter ce service ? Il sera retiré de votre espace SORAHNEX.'}
                      onSupprimer={() => deconnecter(c.id, c.data.provider, c.data.label, c.data.status)}
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </Panneau>
      )}

      {onglet === 'journal' && (
        <Panneau titre="Journal des connexions et synchronisations">
          {runsStore.loading ? (
            <p className="flex items-center gap-2 text-sm text-slate-400"><Loader2 size={16} className="animate-spin" /> Chargement du journal…</p>
          ) : journal.length === 0 ? (
            <Vide texte="Aucun événement pour le moment. Vos tests, connexions et synchronisations apparaîtront ici." />
          ) : (
            <ul className="divide-y divide-white/[0.06]">
              {journal.slice(0, 60).map((j) => (
                <li key={j.id} className="flex items-start gap-3 py-2.5">
                  {j.data.ok
                    ? <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-emerald-300" />
                    : <XCircle size={17} className="mt-0.5 shrink-0 text-rose-300" />}
                  <div className="min-w-0">
                    <p className="text-sm text-slate-200">
                      <span className="font-medium text-white">{RUN_ACTION_LIBELLES[j.data.action]}</span>
                      {' · '}{j.data.connectionLabel}
                    </p>
                    <p className="text-xs text-slate-500">{j.data.detail}</p>
                    <p className="text-[11px] text-slate-600">{j.data.at.slice(0, 16).replace('T', ' ')}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panneau>
      )}

      {onglet === 'social' && <SocialPanel bg={bg} />}
    </div>
  );
}

function AssistantConnexion({
  def, workspaceId, onFermer, onTermine,
}: {
  def: ConnectorDefinition;
  workspaceId: string | null;
  onFermer: () => void;
  onTermine: (run: Parameters<typeof runToData>[0]) => Promise<void>;
}) {
  const connexionsStore = useRecords(CONNECT_CATEGORIES.connections, workspaceId);
  const [valeurs, setValeurs] = useState<Record<string, string>>({});
  const [libelle, setLibelle] = useState(def.nom);
  const [test, setTester] = useState<ResultatTest | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const valeur = (n: string) => valeurs[n] ?? '';
  const definir = (n: string, v: string) => setValeurs((s) => ({ ...s, [n]: v }));
  const champsRemplis = def.champs.filter((c) => c.required).every((c) => valeur(c.name).trim().length > 0);
  const peutTester = def.activation === 'client_probe' || def.activation === 'backend_pending';
  const peutEnregistrer = def.activation === 'config_only' || (peutTester && test?.ok === true);

  const lancerTest = async () => {
    setOccupe(true);
    setErreur(null);
    setTester(null);
    try {
      if (def.id === 'telegram') {
        setTester(await testerTelegram(valeur('bot_token')));
      } else {
        const res = await appelerEdgeConnect('connector.test', { provider: def.id, fields: valeurs });
        if (res.ok && (res.body as { ok?: boolean }).ok) {
          const corps = res.body as { message?: string; externalLabel?: string };
          setTester({
            ok: true,
            message: corps.message ?? (corps.externalLabel ? `Connexion vérifiée : ${corps.externalLabel}.` : 'Connexion vérifiée par le service.'),
          });
        } else if (res.status === 404) {
          setTester({ ok: false, message: 'Le service SORAHNEX Connect sera activé au déploiement final : il n\'est pas encore en ligne sur ce serveur. Aucun identifiant n\'a été stocké.' });
        } else {
          const msg = (res.body as { error?: { message?: string } }).error?.message;
          setTester({ ok: false, message: msg ? `Échec du test : ${msg}` : `Échec du test (HTTP ${res.status}). Vérifiez les identifiants puis réessayez.` });
        }
      }
    } catch {
      setTester({ ok: false, message: 'Le test n\'a pas pu aboutir (réseau). Aucun identifiant n\'a été stocké ; réessayez dans un instant.' });
    } finally {
      setOccupe(false);
    }
  };

  const enregistrer = async (e: FormEvent) => {
    e.preventDefault();
    if (!peutEnregistrer || occupe) return;
    setOccupe(true);
    setErreur(null);
    try {
      const now = new Date().toISOString();
      if (def.activation === 'config_only') {
        let hote = '';
        try { hote = new URL(valeur('url')).hostname; } catch { /* URL invalide : refusée plus bas */ }
        if (!hote) { setErreur('URL de webhook invalide.'); return; }
        const id = await connexionsStore.create(connectionToData({
          provider: def.id, label: libelle.trim() || def.nom, status: 'configured',
          metadata: { hote, evenements: valeur('evenements').trim() },
        }, now));
        await onTermine({ provider: def.id, connectionLabel: libelle.trim() || def.nom, action: 'config', ok: true, detail: `Webhook configuré vers ${hote}. Les envois signés démarrent au déploiement final.`, at: now });
        void id;
        return;
      }
      if (def.id === 'telegram') {
        const res = await testerTelegram(valeur('bot_token'));
        if (!res.ok) { setTester(res); return; }
        const username = res.message.match(/@([A-Za-z0-9_]+)/)?.[1] ?? '';
        await connexionsStore.create(connectionToData({
          provider: def.id, label: libelle.trim() || def.nom, status: 'test_ok',
          externalLabel: username ? `@${username}` : undefined,
          metadata: { jetonConserve: 'non — coffre au déploiement final' },
        }, now));
        await onTermine({ provider: def.id, connectionLabel: libelle.trim() || def.nom, action: 'connect', ok: true, detail: `${res.message} Jeton non conservé en Phase 0 : ressaisie requise pour chaque envoi tant que le coffre serveur n'est pas activé.`, at: now });
        return;
      }
      // backend_pending : l'enregistrement réel passe par l'Edge (coffre Vault).
      const res = await appelerEdgeConnect('connector.save', { provider: def.id, label: libelle.trim() || def.nom, fields: valeurs });
      if (!res.ok || (res.body as { ok?: boolean }).ok !== true) {
        const motif = (res.body as { error?: { message?: string } }).error?.message;
        setErreur(res.status === 404
          ? 'Le service SORAHNEX Connect sera activé au déploiement final. Rien n\'a été enregistré.'
          : motif ?? 'L\'enregistrement a échoué. Aucune donnée sensible n\'a été conservée côté SORAHNEX.');
        return;
      }
      const labelExterne = (res.body as { externalLabel?: string }).externalLabel;
      await connexionsStore.create(connectionToData({
        provider: def.id, label: libelle.trim() || def.nom, status: 'connected',
        externalLabel: labelExterne,
      }, now));
      await onTermine({ provider: def.id, connectionLabel: libelle.trim() || def.nom, action: 'connect', ok: true, detail: 'Connexion enregistrée dans le coffre de votre entreprise.', at: now });
    } catch {
      setErreur('L\'enregistrement a échoué (réseau). Réessayez dans un instant.');
    } finally {
      setOccupe(false);
    }
  };

  return (
    <Panneau titre={`Connecter — ${def.nom}`} className="mb-5 border-cyan-400/30">
      <div className="flex items-start gap-3">
        <AvatarConnecteur def={def} />
        <div className="min-w-0">
          <p className="text-sm text-slate-300">{def.accroche}</p>
          <p className="mt-0.5 text-[11px] uppercase tracking-wider text-slate-500">
            {TIER_LIBELLES[def.tier]} · {ACTIVATION_LIBELLES[def.activation]}
          </p>
        </div>
      </div>

      {def.etapes.length > 0 && (
        <ol className="mt-4 space-y-1.5 text-sm text-slate-400">
          {def.etapes.map((s, i) => (
            <li key={i} className="flex gap-2">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-cyan-400/15 text-[11px] font-bold text-cyan-200">{i + 1}</span>
              <span>{s}</span>
            </li>
          ))}
        </ol>
      )}

      <form onSubmit={enregistrer} className="mt-5 space-y-3">
        <Champ label="Nom de cette connexion (visible par vous uniquement)">
          <input className={inputCls} value={libelle} onChange={(e) => setLibelle(e.target.value)} maxLength={120} />
        </Champ>
        {def.champs.map((c) => (
          <Champ key={c.name} label={c.label}>
            <input
              className={inputCls}
              type={c.kind === 'password' ? 'password' : c.kind === 'url' ? 'url' : 'text'}
              required={c.required}
              autoComplete="off"
              spellCheck={false}
              placeholder={c.placeholder}
              value={valeur(c.name)}
              onChange={(e) => { definir(c.name, e.target.value); setTester(null); }}
            />
            {c.hint && <p className="mt-1 text-[11px] text-slate-500">{c.hint}</p>}
          </Champ>
        ))}

        {def.activation === 'backend_pending' && def.id !== 'zernio' && (
          <p className="flex items-start gap-2 rounded-xl border border-cyan-400/25 bg-cyan-400/[0.06] px-3 py-2 text-xs leading-relaxed text-cyan-100">
            <KeyRound size={14} className="mt-0.5 shrink-0" />
            Vos identifiants seront chiffrés dans le coffre de votre entreprise (serveur uniquement) au moment de l'enregistrement.
          </p>
        )}
        {def.id === 'zernio' && (
          <p className="flex items-start gap-2 rounded-xl border border-cyan-400/25 bg-cyan-400/[0.06] px-3 py-2 text-xs leading-relaxed text-cyan-100">
            <ShieldCheck size={14} className="mt-0.5 shrink-0" />
            Aucune clé à saisir : SORAHNEX utilise sa clé API Zernio plateforme (serveur uniquement) et crée un profil dédié à votre entreprise. Vos comptes sociaux se connecteront ensuite dans l’onglet « Réseaux sociaux », via les écrans officiels Zernio.
          </p>
        )}
        {def.activation === 'client_probe' && (
          <p className="flex items-start gap-2 rounded-xl border border-amber-400/25 bg-amber-400/[0.06] px-3 py-2 text-xs leading-relaxed text-amber-100">
            <TriangleAlert size={14} className="mt-0.5 shrink-0" />
            Phase 0 : le jeton est vérifié en direct mais n'est pas conservé. La conservation chiffrée côté serveur arrive au déploiement final.
          </p>
        )}

        {test && (
          <p className={cn(
            'flex items-start gap-2 rounded-xl px-3 py-2 text-sm',
            test.ok ? 'border border-emerald-400/30 bg-emerald-400/10 text-emerald-100' : 'border border-rose-400/30 bg-rose-400/10 text-rose-100',
          )}>
            {test.ok ? <CheckCircle2 size={16} className="mt-0.5 shrink-0" /> : <XCircle size={16} className="mt-0.5 shrink-0" />}
            <span>{test.message}</span>
          </p>
        )}
        {erreur && (
          <p className="flex items-start gap-2 rounded-xl border border-rose-400/30 bg-rose-400/10 px-3 py-2 text-sm text-rose-100">
            <XCircle size={16} className="mt-0.5 shrink-0" /><span>{erreur}</span>
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {peutTester && (
            <button type="button" disabled={!champsRemplis || occupe} onClick={() => void lancerTest()} className={cn(btnGhost, 'flex items-center gap-2 disabled:opacity-40')}>
              {occupe ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />} Tester la connexion
            </button>
          )}
          <button type="submit" disabled={!peutEnregistrer || occupe} className={cn(btnCyan, 'flex items-center gap-2 disabled:opacity-40')}>
            {occupe ? <Loader2 size={15} className="animate-spin" /> : <PlugZap size={15} />} Enregistrer la connexion
          </button>
          <button type="button" onClick={onFermer} className={btnGhost}>Annuler</button>
        </div>
        {def.activation === 'backend_pending' && !test && (
          <p className="text-[11px] text-slate-500">Testez d'abord la connexion, puis enregistrez-la.</p>
        )}
      </form>
    </Panneau>
  );
}
