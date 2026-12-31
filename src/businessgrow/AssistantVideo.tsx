/**
 * Création vidéo Studio depuis l'agent Business Grow (Lot 3) — parcours en
 * 10 étapes, chacune réelle :
 *   1. compréhension : le brief part des chiffres réels (produit le plus
 *      vendu, marge connue ou `null`) via `construireBriefStudio` ;
 *   2. brief éditable (produit, script en 4 temps de `composerScriptVideo`) ;
 *   3. modèles adaptés : catalogue Studio réel (`listVideoModels` filtré aux
 *      modèles activés), service réel du catalogue, paramètres du schéma ;
 *   4. coût réel en crédits : devis serveur `estimateVideo` (aucune
 *      génération, aucun débit) résumé par `creditSummary` — le même calcul
 *      que Studio, jamais un montant local ;
 *   5. présentation : modèle, service, paramètres, coût, solde, reste ;
 *   6. confirmation explicite : case de vérification + bouton libellé du
 *      coût, bloquée tant que le devis n'est pas exact/frais ou le solde
 *      insuffisant ;
 *   7. transmission : demande Studio (`studio_content_request_create`,
 *      0 crédit pour la demande) enrichie du modèle/service/devis, puis
 *      ouverture de Studio avec le brief pré-rempli ;
 *   8–10. suivi, résultat réel et vidéo dans le chat : `SuiviStudio`
 *      (section dédiée dans AgentIA.tsx) lit les statuts RPC réels et
 *      affiche la vidéo terminée dans la conversation.
 *
 * Aucune génération n'est lancée depuis Grow et aucun débit n'est contourné :
 * la génération — et son débit — se confirment dans Studio, où le devis est
 * revérifié au moment de générer.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ZoneTexte } from './ui';
import { useNavigate } from 'react-router-dom';
import { Check, ChevronDown, Film, Loader2, RefreshCw } from 'lucide-react';
import { estimateVideo, getQuota, listServices, listVideoModels } from '../lib/api';
import type { MuApiModel, ServiceCatalogItem, VideoCostEstimate } from '../lib/types';
import { creditSummary } from '../studio/catalog';
import type { ParamValue } from '../studio/model';
import type { Invoice } from '../business/sales/model';
import type { Product } from '../business/catalog/model';
import { construireBriefStudio, type BriefStudio } from '../business/growth/briefStudio';
import { composerScriptVideo } from '../business/agent/moteurLocal';
import { createStudioContentRequest } from '../studio/runtime/contentRequests';
import { buildStudioLocationStateFromBrief } from '../contracts/business-grow';
import {
  fusionnerParametres,
  modelesAdaptibles,
  parametresCurates,
  peutConfirmerVideo,
  resumeParametres,
} from './videoWizard';

const btnPrimaire = 'inline-flex items-center gap-1.5 rounded-xl bg-cyan-400 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:opacity-40';
const btnGhost = 'inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-cyan-400/50 hover:text-cyan-200 disabled:opacity-40';
const champCls = 'w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-base leading-relaxed text-white outline-none focus:border-cyan-400/50 sm:text-sm';
const libelleCls = 'block pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400';

export function AssistantVideoStudio({ invoices, produits, apresAction, journaliserAction }: {
  invoices: readonly Invoice[];
  produits: readonly Product[];
  apresAction: () => void;
  journaliserAction?: (resume: string, enregistrementId?: string) => void;
}) {
  const navigate = useNavigate();
  const [ouvert, setOuvert] = useState(false);
  const [chargement, setChargement] = useState(false);
  const [erreurChargement, setErreurChargement] = useState('');
  const [modeles, setModeles] = useState<MuApiModel[]>([]);
  const [services, setServices] = useState<ServiceCatalogItem[]>([]);
  const [solde, setSolde] = useState<number | null>(null);

  const [briefAuto, setBriefAuto] = useState<BriefStudio | null>(null);
  const [produitSaisi, setProduitSaisi] = useState('');
  const [script, setScript] = useState('');

  const [modeleId, setModeleId] = useState('');
  const [serviceKey, setServiceKey] = useState('');
  const [choixParams, setChoixParams] = useState<Record<string, ParamValue>>({});

  const [devis, setDevis] = useState<VideoCostEstimate | null>(null);
  const [calculEnCours, setCalculEnCours] = useState(false);
  const [erreurDevis, setErreurDevis] = useState('');
  const [confirme, setConfirme] = useState(false);
  const [transmissionEnCours, setTransmissionEnCours] = useState(false);
  const [transmis, setTransmis] = useState<{ id: string } | null>(null);
  const [briefTransmis, setBriefTransmis] = useState<Record<string, unknown> | null>(null);
  const [erreurTransmission, setErreurTransmission] = useState('');

  const modele = useMemo(() => modeles.find((m) => m.model_id === modeleId) ?? null, [modeles, modeleId]);
  const service = useMemo(() => services.find((s) => s.service_key === serviceKey) ?? null, [services, serviceKey]);
  const parametresCuratesModele = useMemo(() => (modele ? parametresCurates(modele) : []), [modele]);
  const paramsFusionnes = useMemo(
    () => (modele ? fusionnerParametres(modele, choixParams) : {}),
    [modele, choixParams],
  );
  const resume = useMemo(() => creditSummary(devis, solde ?? 0), [devis, solde]);
  const confirmationPossible = peutConfirmerVideo({ resume, estimate: devis, confirme });

  const recalculerBrief = useCallback((produitVoulu: string) => {
    const brut = construireBriefStudio({ invoices, produits, nomEntreprise: '', produitChoisi: produitVoulu });
    setBriefAuto(brut);
    const ugc = brut.state.ugcBrief as { product?: unknown; hook?: unknown; angle?: unknown; cta?: unknown; summary?: unknown };
    setProduitSaisi(typeof ugc.product === 'string' ? ugc.product : produitVoulu);
    setScript(composerScriptVideo(ugc));
    setDevis(null);
    setConfirme(false);
    setTransmis(null);
    setBriefTransmis(null);
  }, [invoices, produits]);

  const chargerCatalogue = useCallback(async () => {
    setChargement(true);
    setErreurChargement('');
    const [modelesRes, servicesRes, quotaRes] = await Promise.allSettled([
      listVideoModels(),
      listServices(),
      getQuota(),
    ]);
    if (modelesRes.status === 'fulfilled') {
      const adaptes = modelesAdaptibles(modelesRes.value);
      setModeles(adaptes);
      setModeleId((courant) => (courant && adaptes.some((m) => m.model_id === courant) ? courant : (adaptes[0]?.model_id ?? '')));
    }
    if (servicesRes.status === 'fulfilled') {
      const actifs = servicesRes.value.filter((s) => s.active);
      setServices(actifs);
      setServiceKey((courant) => (courant && actifs.some((s) => s.service_key === courant) ? courant : (actifs[0]?.service_key ?? '')));
    }
    if (quotaRes.status === 'fulfilled') setSolde(quotaRes.value.credits);
    if (modelesRes.status === 'rejected' || servicesRes.status === 'rejected') {
      setErreurChargement('Catalogue Studio momentanément illisible (modèles ou services). Réessayez — aucun coût ne sera estimé à partir de données inventées.');
    }
    if (quotaRes.status === 'rejected') setSolde(null);
    setChargement(false);
  }, []);

  useEffect(() => {
    if (!ouvert) return;
    void chargerCatalogue();
    recalculerBrief('');
    // Chargement unique à l'ouverture du panneau.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ouvert]);

  // Tout changement de modèle/service/paramètres/script invalide le devis affiché.
  useEffect(() => { setDevis(null); setConfirme(false); }, [modeleId, serviceKey, choixParams, script]);

  const demanderDevis = async () => {
    if (!modele || !service) return;
    setCalculEnCours(true);
    setErreurDevis('');
    setConfirme(false);
    try {
      const estimate = await estimateVideo(service.service_key, modele.model_id, {
        params: paramsFusionnes,
        prompt: script.trim(),
        param_schema: modele.param_schema,
      });
      setDevis(estimate);
    } catch (e) {
      setDevis(null);
      setErreurDevis(e instanceof Error ? e.message : 'Le calcul du coût réel a échoué.');
    } finally {
      setCalculEnCours(false);
    }
  };

  const transmettre = async () => {
    if (!modele || !service || !confirmationPossible || !briefAuto) return;
    setTransmissionEnCours(true);
    setErreurTransmission('');
    const briefEnrichi: Record<string, unknown> = {
      ...briefAuto.state.ugcBrief,
      product: produitSaisi.trim() || String(briefAuto.state.ugcBrief.product ?? ''),
      summary: script.trim(),
      script: script.trim(),
      modeleId: modele.model_id,
      modeleNom: modele.display_name,
      serviceKey: service.service_key,
      serviceNom: service.display_name,
      parametres: paramsFusionnes,
      devis: {
        creditsCost: resume.creditsCost,
        quoteId: devis?.quote_id ?? null,
        demandeLe: new Date().toISOString(),
        soldeAffiche: solde,
      },
    };
    try {
      const cree = await createStudioContentRequest('business_grow', briefEnrichi);
      setTransmis({ id: cree.id });
      setBriefTransmis(briefEnrichi);
      journaliserAction?.(
        `Demande vidéo Studio transmise (${modele.display_name}, devis ${resume.creditsCost} crédits revérifié dans Studio)`,
        cree.id,
      );
      apresAction();
    } catch (e) {
      setErreurTransmission(e instanceof Error ? e.message : 'La transmission à Studio a échoué. Aucune génération n’a été lancée.');
    } finally {
      setTransmissionEnCours(false);
    }
  };

  const lignesDevis = devis ? [
    ['Modèle', `${modele?.display_name ?? devis.model_id ?? '—'}${devis.model_available ? '' : ' (indisponible au devis)'}${devis.model_reason ? ` — ${devis.model_reason}` : ''}`],
    ['Service', `${service?.display_name ?? devis.service_key}${devis.service_active ? '' : ' (inactif au devis)'}`],
    ['Paramètres', resumeParametres(paramsFusionnes)],
    ['Coût réel (crédits, serveur)', resume.exactQuote && resume.creditsCost !== null ? `${resume.creditsCost} crédits` : 'non confirmé par le serveur'],
    ['Solde actuel', solde === null ? 'indisponible' : `${solde} crédits`],
    ['Reste après génération', resume.remaining === null ? '—' : `${resume.remaining} crédits`],
    ...(devis.quote_expires_at ? [['Devis valable jusqu’au', new Date(devis.quote_expires_at).toLocaleString('fr-FR')]] : []),
  ] : [] as Array<[string, string]>;

  return (
    <div className="mb-2 rounded-2xl border border-cyan-400/20 bg-cyan-400/[0.04] px-3.5 py-3">
      <button type="button" onClick={() => setOuvert((o) => !o)} aria-expanded={ouvert}
        className="flex w-full items-center justify-between gap-2 text-left">
        <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-cyan-200">
          <Film size={14} /> Créer une vidéo Studio — devis en crédits avant génération
        </span>
        <ChevronDown size={15} className={`text-slate-400 transition-transform ${ouvert ? 'rotate-180' : ''}`} />
      </button>
      {!ouvert && (
        <p className="pt-1.5 text-[11px] text-slate-500">
          Brief depuis vos chiffres réels, modèle et paramètres au choix, coût réel en crédits calculé côté serveur, confirmation explicite — la génération et son débit restent dans Studio.
        </p>
      )}

      {ouvert && (
        <div className="space-y-4 pt-3">
          {erreurChargement && <p className="text-xs text-rose-300">{erreurChargement}</p>}

          {/* Étapes 1–2 : compréhension et brief */}
          <section aria-label="Étape 1 et 2 : compréhension et brief">
            <p className="pb-2 text-xs font-semibold text-white">1 · Compréhension — 2 · Votre brief</p>
            {briefAuto?.vide ? (
              <p className="text-xs text-amber-200">{briefAuto.manques.join(' ')}</p>
            ) : (
              briefAuto && (
                <p className="pb-2 text-xs text-slate-400">
                  Sources réelles : {briefAuto.sources.join(' · ') || 'à partir de vos factures et produits chargés'}
                </p>
              )
            )}
            <label className={libelleCls} htmlFor="studio-video-produit">Produit mis en avant</label>
            <div className="flex gap-2">
              <input id="studio-video-produit" value={produitSaisi} onChange={(e) => setProduitSaisi(e.target.value)}
                className={champCls} placeholder="Produit le plus vendu (auto) ou nom libre" />
              <button type="button" className={btnGhost} onClick={() => recalculerBrief(produitSaisi)}>
                <RefreshCw size={13} /> Recalculer le brief
              </button>
            </div>
            {!!briefAuto?.manques.length && !briefAuto.vide && (
              <p className="pt-1.5 text-[11px] text-amber-200">Manque à vérifier : {briefAuto.manques.join(' ')}</p>
            )}
            <label className={`${libelleCls} pt-2`} htmlFor="studio-video-script">Script en 4 temps (modifiable)</label>
            <ZoneTexte id="studio-video-script" value={script} onChange={(e) => setScript(e.target.value)} minRows={6}
              className={`${champCls} resize-y`} />
          </section>

          {/* Étape 3 : modèles adaptés, service, paramètres */}
          <section aria-label="Étape 3 : modèle, service et paramètres">
            <p className="pb-2 text-xs font-semibold text-white">3 · Modèle adapté, service et paramètres</p>
            {chargement ? (
              <p className="flex items-center gap-2 text-xs text-slate-400"><Loader2 size={14} className="animate-spin" /> Lecture du catalogue Studio…</p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <label className={libelleCls} htmlFor="studio-video-modele">Modèle vidéo</label>
                  <select id="studio-video-modele" value={modeleId} onChange={(e) => { setModeleId(e.target.value); setChoixParams({}); }}
                    className={champCls} disabled={!modeles.length}>
                    {!modeles.length && <option value="">Aucun modèle activé au catalogue</option>}
                    {modeles.map((m) => (
                      <option key={m.model_id} value={m.model_id}>{m.display_name} — {m.category}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={libelleCls} htmlFor="studio-video-service">Service Studio</label>
                  <select id="studio-video-service" value={serviceKey} onChange={(e) => setServiceKey(e.target.value)}
                    className={champCls} disabled={!services.length}>
                    {!services.length && <option value="">Aucun service actif</option>}
                    {services.map((s) => (
                      <option key={s.service_key} value={s.service_key}>{s.display_name} (catalogue : {s.credits_cost} cr.)</option>
                    ))}
                  </select>
                </div>
              </div>
            )}
            {modele && (
              parametresCuratesModele.length ? (
                <div className="grid gap-2 pt-2 sm:grid-cols-3">
                  {parametresCuratesModele.map((choix) => (
                    <div key={choix.cle}>
                      <label className={libelleCls} htmlFor={`studio-video-param-${choix.cle}`}>{choix.libelle}</label>
                      <select id={`studio-video-param-${choix.cle}`}
                        value={String(choixParams[choix.cle] ?? choix.valeur)}
                        onChange={(e) => setChoixParams((courant) => ({ ...courant, [choix.cle]: e.target.value }))}
                        className={champCls}>
                        {choix.options.map((o) => (
                          <option key={String(o)} value={String(o)}>{String(o)}</option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="pt-2 text-[11px] text-slate-500">Aucun paramètre durée/format déclaré par ce modèle : il générera avec ses paramètres par défaut.</p>
              )
            )}
          </section>

          {/* Étapes 4–5 : coût réel serveur et présentation */}
          <section aria-label="Étapes 4 et 5 : coût réel en crédits et présentation">
            <p className="pb-2 text-xs font-semibold text-white">4 · Coût réel en crédits (calculé côté serveur) — 5 · Vérifiez avant de confirmer</p>
            <button type="button" className={btnGhost} onClick={() => void demanderDevis()}
              disabled={!modele || !service || calculEnCours}>
              {calculEnCours ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
              Calculer le coût réel
            </button>
            {erreurDevis && <p className="pt-2 text-xs text-rose-300">{erreurDevis}</p>}
            {devis && (
              <div className="mt-2 rounded-xl border border-white/10 bg-black/30 px-3 py-2.5">
                <dl className="space-y-1 text-xs">
                  {lignesDevis.map(([cle, valeur]) => (
                    <div key={cle} className="flex flex-wrap justify-between gap-2">
                      <dt className="text-slate-400">{cle}</dt>
                      <dd className="font-semibold text-slate-100">{valeur}</dd>
                    </div>
                  ))}
                </dl>
                {!resume.exactQuote && (
                  <p className="pt-2 text-xs text-amber-200">
                    Le coût exact n’a pas pu être confirmé par le serveur{devis.pricing_error ? ` (${devis.pricing_error})` : ''} : la confirmation est bloquée et aucun montant local n’est affiché à la place. Relancez le calcul du coût.
                  </p>
                )}
                {resume.exactQuote && !resume.enough && (
                  <p className="pt-2 text-xs text-rose-300">
                    Solde insuffisant pour ce devis{resume.creditsCost !== null ? ` (${resume.creditsCost} crédits requis)` : ''}. Choisissez un modèle moins coûteux ou rechargez vos crédits dans Studio.
                  </p>
                )}
                {resume.exactQuote && (
                  <p className="pt-2 text-[11px] text-slate-500">
                    Devis serveur sans génération ni débit. La génération — et le débit des crédits — auront lieu dans Studio, après revérification du devis.
                  </p>
                )}
              </div>
            )}
          </section>

          {/* Étape 6 : confirmation explicite */}
          <section aria-label="Étape 6 : confirmation explicite">
            <p className="pb-2 text-xs font-semibold text-white">6 · Confirmation explicite puis transmission à Studio</p>
            <label className="flex items-start gap-2 text-xs text-slate-300">
              <input type="checkbox" checked={confirme} onChange={(e) => setConfirme(e.target.checked)}
                disabled={!devis || !resume.exactQuote} className="mt-0.5" />
              J’ai vérifié le brief, le modèle, les paramètres et le coût affichés ci-dessus.
            </label>
            {transmis ? (
              <div className="mt-2 rounded-xl border border-emerald-400/25 bg-emerald-400/[0.07] px-3 py-2.5">
                <p className="flex items-center gap-1.5 text-sm font-semibold text-emerald-200">
                  <Check size={15} /> Demande transmise à Studio (0 crédit pour la demande)
                </p>
                <p className="pt-1 text-xs text-emerald-100/80">
                  Le brief, le modèle ({modele?.display_name}), le service et le devis ({resume.creditsCost} crédits) sont enregistrés dans la demande. Dans Studio, le devis sera revérifié avant génération. Suivez l’avancement dans « Vidéos Studio — suivi des demandes » ci-dessous, la vidéo terminée s’affichera ici même.
                </p>
                <div className="flex flex-wrap gap-2 pt-2">
                  <button type="button" className={btnPrimaire}
                    onClick={() => navigate('/app/studio', { state: buildStudioLocationStateFromBrief(briefTransmis) ?? { fromBusinessGrow: true } })}>
                    Ouvrir Studio avec le brief pré-rempli
                  </button>
                  <button type="button" className={btnGhost} onClick={() => { setTransmis(null); setBriefTransmis(null); setDevis(null); setConfirme(false); }}>
                    Préparer une autre vidéo
                  </button>
                </div>
              </div>
            ) : (
              <>
                <button type="button" className={`${btnPrimaire} mt-2`} onClick={() => void transmettre()}
                  disabled={!confirmationPossible || transmissionEnCours}>
                  {transmissionEnCours ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                  Confirmer et transmettre à Studio{resume.creditsCost !== null && resume.exactQuote ? ` — ${resume.creditsCost} crédits au lancement dans Studio` : ''}
                </button>
                {!devis && <p className="pt-1.5 text-[11px] text-slate-500">Calculez d’abord le coût réel : sans devis serveur exact, la confirmation reste bloquée.</p>}
                {erreurTransmission && <p className="pt-2 text-xs text-rose-300">{erreurTransmission}</p>}
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
