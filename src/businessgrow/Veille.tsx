/**
 * Business Grow 2 — Veille concurrentielle.
 *
 * Branche le module `src/business/growth/veille.ts` (comparaison de prix,
 * synthèse honnête, import CSV) sur des collections réelles
 * (`bg2_competitors`, `bg2_competitor_signals`, `bg2_competitor_reference`).
 *
 * Honnêteté non négociable, héritée du module :
 *  - **aucune collecte automatique** : tout est saisi manuellement ou importé
 *    en CSV par l'utilisateur, et chaque fiche/signal affiche sa source ;
 *  - un prix sans date de relevé est « indicatif », jamais comparatif ;
 *  - les écarts ne sont calculés qu'à devise égale, sans taux inventé ;
 *  - ce qui manque est listé comme manquant.
 */

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, Eye, Pencil, Plus, Search } from 'lucide-react';
import type { BGCharge } from './data';
import { BG2_CATEGORIES, formatMontant, type SourceVeille, type VeilleConcurrent, type VeilleSignal } from './model';
import { BadgeStatut, BoutonSupprimer, btnCyan, btnGhost, Champ, dateFr, EntetePage, inputCls, Panneau, SectionFormulaire, Stat, Vide, ZoneTexte } from './ui';
import { useRecords } from '../business/records/useRecords';
import { todayIso } from '../business/crm/model';
import {
  fichesConcurrents, importerConcurrentsCsv, syntheseVeille,
  type ConcurrentImporte, type FicheConcurrent,
} from '../business/growth/veille';
import { cn } from '../components/ui';

function useForm() {
  const [erreur, setErreur] = useState('');
  const [ok, setOk] = useState('');
  const lancer = async (fn: () => Promise<void>, messageOk: string) => {
    setErreur(''); setOk('');
    try { await fn(); setOk(messageOk); }
    catch (e) { setErreur(e instanceof Error ? e.message : 'Échec de l’enregistrement.'); }
  };
  return { erreur, ok, lancer, setOk, setErreur };
}

const KIND_LABELS: Record<VeilleSignal['kind'], string> = {
  produit: 'Produit / offre',
  publicite: 'Communication / publicité',
  contenu: 'Contenu publié',
  tendance: 'Tendance de marché',
};
const KIND_TONS: Record<VeilleSignal['kind'], 'cyan' | 'amber' | 'emerald' | 'rose'> = {
  produit: 'cyan', publicite: 'amber', contenu: 'emerald', tendance: 'rose',
};
const SOURCE_LABELS: Record<SourceVeille, string> = {
  manuel: 'Saisie manuelle',
  import_csv: 'Import CSV',
};

function versImporte(c: VeilleConcurrent): ConcurrentImporte {
  return {
    nom: c.name,
    url: c.url || undefined,
    positionnement: c.positioning || undefined,
    forces: c.strengths || undefined,
    faiblesses: c.weaknesses || undefined,
    prix: c.prix,
    devise: c.devise || undefined,
    releveLe: c.releveLe || undefined,
  };
}

function BadgeSource({ source }: { source: SourceVeille }) {
  return (
    <BadgeStatut
      texte={SOURCE_LABELS[source]}
      ton={source === 'manuel' ? 'cyan' : 'amber'}
    />
  );
}

function BadgeEcart({ fiche }: { fiche: FicheConcurrent }) {
  const e = fiche.ecartPourcent;
  if (e === null) return <BadgeStatut texte="Non comparable" ton="cyan" />;
  if (e < 0) return <BadgeStatut texte={`${Math.abs(e)} % moins cher`} ton="rose" />;
  if (e > 0) return <BadgeStatut texte={`${e} % plus cher`} ton="emerald" />;
  return <BadgeStatut texte="Même prix" ton="cyan" />;
}

interface FormulaireConcurrent {
  name: string; url: string; positioning: string; strengths: string; weaknesses: string; notes: string;
  prix: string; devise: string; releveLe: string;
}
const FORM_CONCURRENT_VIDE: FormulaireConcurrent = {
  name: '', url: '', positioning: '', strengths: '', weaknesses: '', notes: '', prix: '', devise: '', releveLe: '',
};

interface FormulaireSignal {
  competitorId: string; title: string; kind: VeilleSignal['kind']; platform: string; url: string;
  metricLabel: string; metricValue: string; observedAt: string; notes: string;
}

export function VeillePage({ bg }: { bg: BGCharge }) {
  const form = useForm();
  const aujourdhui = todayIso();
  const deviseDefaut = bg.invoices[0]?.currency || 'XOF';
  const concurrents = useMemo(() => bg.competitors ?? [], [bg.competitors]);
  const signaux = useMemo(() => bg.signals ?? [], [bg.signals]);

  // --- Offre de référence de l'entreprise (un seul enregistrement) ---
  const referenceStore = useRecords(BG2_CATEGORIES.referenceVeille, bg.workspaceId);
  const referenceBrute = referenceStore.records[0];
  const reference = referenceBrute ? {
    id: referenceBrute.id,
    libelle: typeof referenceBrute.data.libelle === 'string' ? referenceBrute.data.libelle : '',
    prix: typeof referenceBrute.data.prix === 'number' && Number.isFinite(referenceBrute.data.prix) ? referenceBrute.data.prix : null,
    devise: typeof referenceBrute.data.devise === 'string' ? referenceBrute.data.devise : '',
  } : null;
  const [refLibelle, setRefLibelle] = useState('');
  const [refPrix, setRefPrix] = useState('');
  const [refDevise, setRefDevise] = useState(deviseDefaut);
  useEffect(() => {
    if (!reference) return;
    setRefLibelle(reference.libelle);
    setRefPrix(reference.prix === null ? '' : String(reference.prix));
    setRefDevise(reference.devise || deviseDefaut);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reference?.id]);
  const prixMaison = reference?.prix ?? null;
  const deviseMaison = reference?.devise || deviseDefaut;

  // --- Fiches comparatives + synthèse (module veille.ts, inchangé) ---
  const fiches = useMemo(() => {
    const valides = concurrents.filter((c) => c.name.trim().length > 0);
    const brutes = fichesConcurrents(valides.map(versImporte), prixMaison, deviseMaison);
    return brutes.map((fiche, i) => ({ fiche, concurrent: valides[i] as VeilleConcurrent }));
  }, [concurrents, prixMaison, deviseMaison]);
  const synthese = useMemo(
    () => syntheseVeille(fiches.map((f) => f.fiche), signaux, aujourdhui),
    [fiches, signaux, aujourdhui],
  );

  const [selectionneId, setSelectionneId] = useState<string | null>(null);
  const selectionne = concurrents.find((c) => c.id === selectionneId)
    ?? fiches[0]?.concurrent
    ?? concurrents[0];

  // --- Formulaires ---
  const [formConcurrent, setFormConcurrent] = useState<FormulaireConcurrent>(FORM_CONCURRENT_VIDE);
  const [editionConcurrentId, setEditionConcurrentId] = useState<string | null>(null);
  const [formSignal, setFormSignal] = useState<FormulaireSignal>({
    competitorId: '', title: '', kind: 'produit', platform: '', url: '',
    metricLabel: '', metricValue: '', observedAt: aujourdhui, notes: '',
  });
  const [editionSignalId, setEditionSignalId] = useState<string | null>(null);

  // --- Filtres des observations ---
  const [filtreConcurrent, setFiltreConcurrent] = useState<string>('tous');
  const [filtreKind, setFiltreKind] = useState<string>('tous');
  const [recherche, setRecherche] = useState('');

  // --- Import CSV ---
  const [csvTexte, setCsvTexte] = useState('');
  const [csvAnalyse, setCsvAnalyse] = useState<ReturnType<typeof importerConcurrentsCsv> | null>(null);

  const observationsFiltrees = useMemo(() => {
    const q = recherche.trim().toLowerCase();
    return signaux
      .filter((s) => filtreConcurrent === 'tous' || (filtreConcurrent === 'marche' ? s.competitorId === '' : s.competitorId === filtreConcurrent))
      .filter((s) => filtreKind === 'tous' || s.kind === filtreKind)
      .filter((s) => !q || `${s.title} ${s.platform} ${s.notes} ${s.metricLabel}`.toLowerCase().includes(q))
      .sort((a, b) => (b.observedAt || '').localeCompare(a.observedAt || ''));
  }, [signaux, filtreConcurrent, filtreKind, recherche]);

  const nomConcurrent = (id: string): string =>
    (id ? concurrents.find((c) => c.id === id)?.name : '') || (id ? 'Concurrent supprimé' : 'Marché général');

  const sauverReference = async () => {
    await form.lancer(async () => {
      const p = refPrix.trim() === '' ? null : Number(refPrix.replace(',', '.'));
      if (p !== null && (!Number.isFinite(p) || p < 0)) throw new Error('Votre prix de référence est invalide : nombre positif ou champ vide.');
      const data = { libelle: refLibelle.trim(), prix: p, devise: refDevise.trim().toUpperCase().slice(0, 10) || deviseDefaut };
      if (reference) await referenceStore.update(reference.id, data);
      else await referenceStore.create(data);
    }, 'Offre de référence enregistrée — les écarts de prix sont maintenant comparables à devise égale.');
  };

  const sauverConcurrent = async (e: FormEvent) => {
    e.preventDefault();
    await form.lancer(async () => {
      if (!formConcurrent.name.trim()) throw new Error('Le nom du concurrent est obligatoire.');
      const p = formConcurrent.prix.trim() === '' ? null : Number(formConcurrent.prix.replace(',', '.'));
      if (p !== null && (!Number.isFinite(p) || p < 0)) throw new Error('Prix relevé invalide : nombre positif ou champ vide.');
      const existant = editionConcurrentId ? concurrents.find((c) => c.id === editionConcurrentId) : undefined;
      const data = {
        name: formConcurrent.name.trim().slice(0, 160),
        url: formConcurrent.url.trim(),
        positioning: formConcurrent.positioning.trim(),
        strengths: formConcurrent.strengths.trim(),
        weaknesses: formConcurrent.weaknesses.trim(),
        notes: formConcurrent.notes.trim(),
        prix: p,
        devise: formConcurrent.devise.trim().toUpperCase().slice(0, 10),
        releveLe: /^\d{4}-\d{2}-\d{2}$/.test(formConcurrent.releveLe) ? formConcurrent.releveLe : '',
        source: existant?.source ?? 'manuel',
        updatedAt: new Date().toISOString(),
      };
      if (editionConcurrentId) {
        await bg.storesCommuns.concurrents.update(editionConcurrentId, data);
      } else {
        const id = await bg.storesCommuns.concurrents.create(data);
        setSelectionneId(id);
      }
      setFormConcurrent(FORM_CONCURRENT_VIDE);
      setEditionConcurrentId(null);
    }, editionConcurrentId ? 'Fiche concurrent mise à jour.' : 'Concurrent ajouté au suivi.');
  };

  const editerConcurrent = (c: VeilleConcurrent) => {
    setEditionConcurrentId(c.id);
    setFormConcurrent({
      name: c.name, url: c.url, positioning: c.positioning, strengths: c.strengths,
      weaknesses: c.weaknesses, notes: c.notes,
      prix: c.prix === null ? '' : String(c.prix), devise: c.devise, releveLe: c.releveLe,
    });
    setSelectionneId(c.id);
  };

  const supprimerConcurrent = async (c: VeilleConcurrent) => {
    await bg.storesCommuns.concurrents.remove(c.id);
    if (selectionneId === c.id) setSelectionneId(null);
    form.setOk(`Concurrent « ${c.name} » supprimé. Ses observations restent dans l’historique général, rattachées à un concurrent supprimé.`);
  };

  const sauverSignal = async (e: FormEvent) => {
    e.preventDefault();
    await form.lancer(async () => {
      if (!formSignal.title.trim()) throw new Error('Le titre de l’observation est obligatoire.');
      const mv = formSignal.metricValue.trim() === '' ? null : Number(formSignal.metricValue.replace(',', '.'));
      if (mv !== null && !Number.isFinite(mv)) throw new Error('La valeur relevée est invalide : nombre ou champ vide.');
      const existant = editionSignalId ? signaux.find((s) => s.id === editionSignalId) : undefined;
      const data = {
        competitorId: formSignal.competitorId,
        title: formSignal.title.trim().slice(0, 200),
        kind: formSignal.kind,
        platform: formSignal.platform.trim(),
        url: formSignal.url.trim(),
        metricLabel: formSignal.metricLabel.trim() || (mv !== null ? 'Prix relevé' : ''),
        metricValue: mv,
        observedAt: /^\d{4}-\d{2}-\d{2}$/.test(formSignal.observedAt) ? formSignal.observedAt : '',
        notes: formSignal.notes.trim(),
        source: existant?.source ?? 'manuel',
        updatedAt: new Date().toISOString(),
      };
      if (editionSignalId) await bg.storesCommuns.signaux.update(editionSignalId, data);
      else await bg.storesCommuns.signaux.create(data);
      setFormSignal({
        competitorId: '', title: '', kind: 'produit', platform: '', url: '',
        metricLabel: '', metricValue: '', observedAt: aujourdhui, notes: '',
      });
      setEditionSignalId(null);
    }, editionSignalId ? 'Observation mise à jour.' : 'Observation enregistrée dans l’historique.');
  };

  const editerSignal = (s: VeilleSignal) => {
    setEditionSignalId(s.id);
    setFormSignal({
      competitorId: s.competitorId, title: s.title, kind: s.kind, platform: s.platform, url: s.url,
      metricLabel: s.metricLabel, metricValue: s.metricValue === null ? '' : String(s.metricValue),
      observedAt: s.observedAt, notes: s.notes,
    });
  };

  const supprimerSignal = async (s: VeilleSignal) => {
    await bg.storesCommuns.signaux.remove(s.id);
    if (editionSignalId === s.id) setEditionSignalId(null);
    form.setOk('Observation supprimée de l’historique.');
  };

  const analyserCsv = () => {
    setCsvAnalyse(importerConcurrentsCsv(csvTexte));
  };

  const importerCsv = async () => {
    if (!csvAnalyse || csvAnalyse.concurrents.length === 0) return;
    await form.lancer(async () => {
      for (const c of csvAnalyse.concurrents) {
        await bg.storesCommuns.concurrents.create({
          name: c.nom, url: c.url ?? '', positioning: c.positionnement ?? '',
          strengths: c.forces ?? '', weaknesses: c.faiblesses ?? '', notes: '',
          prix: c.prix ?? null, devise: c.devise ?? '', releveLe: c.releveLe ?? '',
          source: 'import_csv', updatedAt: new Date().toISOString(),
        });
      }
      setCsvTexte('');
      setCsvAnalyse(null);
    }, `${csvAnalyse.concurrents.length} concurrent(s) importé(s) depuis le CSV.`);
  };

  const lireFichierCsv = async (fichier: File | undefined) => {
    if (!fichier) return;
    try {
      setCsvTexte(await fichier.text());
      setCsvAnalyse(null);
    } catch {
      form.setErreur('Lecture du fichier impossible : collez plutôt le contenu du CSV dans la zone de texte.');
    }
  };

  const prixSignauxSelectionne = selectionne
    ? signaux
      .filter((s) => s.competitorId === selectionne.id && s.metricValue !== null)
      .sort((a, b) => (a.observedAt || '').localeCompare(b.observedAt || ''))
    : [];

  return (
    <div>
      <EntetePage
        titre="Veille concurrentielle"
        sousTitre="Vos concurrents, leurs prix et leurs mouvements — uniquement depuis vos saisies et imports. Aucune collecte automatique, aucune analyse inventée : chaque fiche affiche sa source."
      aide={<>
          Chaque fiche concurrent affiche sa source : votre saisie ou un import. Aucune collecte automatique n’est effectuée.
          Comparez les prix et mouvements que vous avez enregistrés — rien ne vient de l’extérieur.
        </>} />
      {form.erreur && <p className="mb-4 rounded-xl border border-rose-400/30 bg-rose-400/10 px-4 py-2 text-sm text-rose-200">{form.erreur}</p>}
      {form.ok && <p className="mb-4 rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-2 text-sm text-emerald-200">{form.ok}</p>}

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Concurrents suivis" valeur={concurrents.length} />
        <Stat label="Prix relevés" valeur={fiches.filter((f) => typeof f.fiche.prix === 'number').length} sous="avec date exigée pour comparer" />
        <Stat label="Signaux (30 j)" valeur={synthese.signauxRecents.length} />
        <Stat label="Fiches incomplètes" valeur={fiches.filter((f) => f.fiche.incompletudes.length > 0).length} sous="données manquantes listées" />
      </div>

      <Panneau titre="Synthèse de veille (vos données uniquement)" className="mb-5">
        {synthese.vide ? (
          <Vide texte="Aucune donnée de veille pour le moment : ajoutez un concurrent ou une première observation ci-dessous. La synthèse apparaîtra dès qu’il y aura de la matière réelle." />
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            <div>
              <h4 className="mb-2 text-sm font-semibold text-white">Constats (appuyés sur vos saisies)</h4>
              {synthese.constats.length === 0
                ? <p className="text-sm text-slate-500">Aucun constat calculable pour l’instant.</p>
                : (
                  <ul className="space-y-1.5 text-sm text-slate-300">
                    {synthese.constats.map((c) => <li key={c} className="flex gap-2"><Eye size={14} className="mt-0.5 shrink-0 text-cyan-300" />{c}</li>)}
                  </ul>
                )}
            </div>
            <div>
              <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold text-white"><AlertTriangle size={14} className="text-amber-300" /> Manques à combler</h4>
              {synthese.manques.length === 0
                ? <p className="text-sm text-slate-500">Rien de signalé : les fiches et signaux actuels couvrent la comparaison.</p>
                : (
                  <ul className="space-y-1.5 text-sm text-slate-400">
                    {synthese.manques.map((m) => <li key={m}>• {m}</li>)}
                  </ul>
                )}
            </div>
          </div>
        )}
      </Panneau>

      <Panneau titre="Votre offre de référence (pour comparer les prix)" className="mb-5">
        <div className="flex flex-wrap items-end gap-3">
          <Champ label="Votre produit / offre comparée">
            <input className={cn(inputCls, 'min-w-56 flex-1 basis-56')} value={refLibelle} onChange={(e) => setRefLibelle(e.target.value)} placeholder="Ex. Forfait mensuel standard" />
          </Champ>
          <Champ label="Votre prix">
            <input className={cn(inputCls, 'min-w-44 flex-1 basis-44')} inputMode="decimal" value={refPrix} onChange={(e) => setRefPrix(e.target.value)} placeholder="Vide = pas de comparaison" />
          </Champ>
          <Champ label="Devise">
            <input className={cn(inputCls, 'w-28')} value={refDevise} onChange={(e) => setRefDevise(e.target.value.toUpperCase())} maxLength={10} />
          </Champ>
          <button type="button" className={btnCyan} onClick={() => void sauverReference()}>Enregistrer</button>
        </div>
        <p className="mt-2 text-xs text-slate-500">Les écarts ne sont calculés qu’entre prix de même devise, avec date de relevé — aucun taux de change n’est inventé.</p>
      </Panneau>

      <Panneau titre="Comparatif des concurrents" className="mb-5">
        {!fiches.length && <Vide texte="Aucun concurrent enregistré. Ajoutez votre premier concurrent dans le panneau ci-dessous (saisie manuelle) ou importez un CSV." />}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="text-xs uppercase tracking-wide text-slate-500">
                <th className="py-2 pr-3">Concurrent</th>
                <th className="py-2 pr-3">Positionnement</th>
                <th className="py-2 pr-3">Prix relevé</th>
                <th className="py-2 pr-3">Écart vs vous</th>
                <th className="py-2">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {fiches.map(({ fiche, concurrent }) => (
                <tr
                  key={concurrent.id}
                  onClick={() => setSelectionneId(concurrent.id)}
                  className={cn('cursor-pointer transition hover:bg-white/[0.03]', selectionne?.id === concurrent.id && 'bg-cyan-400/[0.05]')}
                >
                  <td className="py-2.5 pr-3">
                    <span className="font-medium text-white">{fiche.nom}</span>
                    {fiche.url && (
                      <a href={fiche.url} target="_blank" rel="noreferrer" className="block truncate text-xs text-cyan-300 hover:underline" onClick={(e) => e.stopPropagation()}>
                        {fiche.url.replace(/^https?:\/\//, '')}
                      </a>
                    )}
                    {fiche.incompletudes.length > 0 && (
                      <span className="mt-1 block text-xs text-amber-300/90">À compléter : {fiche.incompletudes.join(' · ')}</span>
                    )}
                  </td>
                  <td className="max-w-56 py-2.5 pr-3 text-slate-400">{fiche.positionnement || '—'}</td>
                  <td className="py-2.5 pr-3">
                    {typeof fiche.prix === 'number'
                      ? <span className="font-semibold text-slate-200">{formatMontant(fiche.prix, fiche.devise || deviseMaison)}</span>
                      : <span className="text-slate-500">—</span>}
                    {fiche.releveLe && <span className="block text-xs text-slate-500">relevé le {dateFr(fiche.releveLe)}</span>}
                  </td>
                  <td className="py-2.5 pr-3"><BadgeEcart fiche={fiche} /></td>
                  <td className="py-2.5"><BadgeSource source={concurrent.source} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panneau>

      {selectionne && (
        <Panneau titre={`Fiche — ${selectionne.name}`} className="mb-5">
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <BadgeSource source={selectionne.source} />
                {selectionne.url && (
                  <a href={selectionne.url} target="_blank" rel="noreferrer" className="text-cyan-300 hover:underline">{selectionne.url}</a>
                )}
              </div>
              {selectionne.positioning && <p><span className="font-medium text-white">Positionnement :</span> <span className="text-slate-300">{selectionne.positioning}</span></p>}
              {selectionne.strengths && <p><span className="font-medium text-white">Forces observées :</span> <span className="text-slate-300">{selectionne.strengths}</span></p>}
              {selectionne.weaknesses && <p><span className="font-medium text-white">Faiblesses observées :</span> <span className="text-slate-300">{selectionne.weaknesses}</span></p>}
              {selectionne.notes && <p><span className="font-medium text-white">Notes :</span> <span className="text-slate-300">{selectionne.notes}</span></p>}
              {!selectionne.positioning && !selectionne.strengths && !selectionne.weaknesses && !selectionne.notes && (
                <p className="text-slate-500">Fiche minimale : complétez-la via « Modifier » ci-dessous (positionnement, forces, faiblesses).</p>
              )}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button type="button" className={btnGhost} onClick={() => editerConcurrent(selectionne)}><Pencil size={13} /> Modifier</button>
                <BoutonSupprimer onSupprimer={() => supprimerConcurrent(selectionne)} confirmation={`Supprimer la fiche de « ${selectionne.name} » ? Ses observations resteront dans l’historique général.`} />
              </div>
            </div>
            <div className="text-sm">
              <h4 className="mb-2 font-semibold text-white">Prix relevés dans les observations</h4>
              {prixSignauxSelectionne.length === 0 ? (
                <p className="text-slate-500">Aucune observation chiffrée pour ce concurrent. Ajoutez-en une ci-dessous (type « Produit / offre », valeur = prix relevé).</p>
              ) : (
                <ul className="divide-y divide-white/[0.06]">
                  {prixSignauxSelectionne.map((s) => (
                    <li key={s.id} className="flex items-center gap-2 py-1.5">
                      <span className="flex-1 text-slate-300">{s.metricLabel || 'Prix relevé'}{s.observedAt ? ` · le ${dateFr(s.observedAt)}` : ' · date inconnue'}</span>
                      <span className="font-bold text-cyan-200">{formatMontant(s.metricValue, selectionne.devise || deviseMaison)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </Panneau>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Panneau titre={editionConcurrentId ? 'Modifier le concurrent' : 'Ajouter un concurrent (saisie manuelle)'}>
          <form onSubmit={(e) => void sauverConcurrent(e)} className="space-y-3">
          <SectionFormulaire titre="Le concurrent" description="Qui est-ce, où le trouve-t-on, et comment se positionne-t-il ?">
            <Champ label="Nom du concurrent *">
              <input className={inputCls} value={formConcurrent.name} onChange={(e) => setFormConcurrent({ ...formConcurrent, name: e.target.value })} placeholder="Ex. Boutique concurrente du quartier" required />
            </Champ>
            <Champ label="Site web (optionnel)">
              <input className={inputCls} value={formConcurrent.url} onChange={(e) => setFormConcurrent({ ...formConcurrent, url: e.target.value })} placeholder="https://…" />
            </Champ>
            <Champ label="Positionnement observé">
              <input className={inputCls} value={formConcurrent.positioning} onChange={(e) => setFormConcurrent({ ...formConcurrent, positioning: e.target.value })} placeholder="Ex. Premium, livraison rapide" />
            </Champ>
            </SectionFormulaire>
            <SectionFormulaire titre="Forces et faiblesses observées" description="Ce que vous constatez concrètement sur le terrain.">
            <div className="grid gap-3 sm:grid-cols-2">
              <Champ label="Forces observées" aide="Ce que ce concurrent fait mieux que vous, vu concrètement.">
                <ZoneTexte className={cn(inputCls, 'min-h-16')} minRows={4} value={formConcurrent.strengths} onChange={(e) => setFormConcurrent({ ...formConcurrent, strengths: e.target.value })} />
              </Champ>
              <Champ label="Faiblesses observées" aide="Ses points faibles exploitables : délais, prix, service…">
                <ZoneTexte className={cn(inputCls, 'min-h-16')} minRows={4} value={formConcurrent.weaknesses} onChange={(e) => setFormConcurrent({ ...formConcurrent, weaknesses: e.target.value })} />
              </Champ>
            </div>
            </SectionFormulaire>
            <SectionFormulaire titre="Prix relevé" description="Un prix public observé chez ce concurrent, avec sa date de relevé.">
            <div className="grid gap-3 sm:grid-cols-3">
              <Champ label="Prix relevé" aide="Prix relevé, dans la devise choisie ci-contre.">
                <input className={inputCls} inputMode="decimal" value={formConcurrent.prix} onChange={(e) => setFormConcurrent({ ...formConcurrent, prix: e.target.value })} placeholder="Vide si inconnu" />
              </Champ>
              <Champ label="Devise">
                <input className={inputCls} value={formConcurrent.devise} onChange={(e) => setFormConcurrent({ ...formConcurrent, devise: e.target.value.toUpperCase() })} placeholder={deviseDefaut} maxLength={10} />
              </Champ>
              <Champ label="Relevé le">
                <input type="date" className={inputCls} value={formConcurrent.releveLe} onChange={(e) => setFormConcurrent({ ...formConcurrent, releveLe: e.target.value })} />
              </Champ>
            </div>
            </SectionFormulaire>
            <Champ label="Notes internes">
              <ZoneTexte className={cn(inputCls, 'min-h-14')} minRows={3} value={formConcurrent.notes} onChange={(e) => setFormConcurrent({ ...formConcurrent, notes: e.target.value })} />
            </Champ>
            <div className="flex items-center gap-2">
              <button type="submit" className={btnCyan}><Plus size={14} /> {editionConcurrentId ? 'Enregistrer la fiche' : 'Ajouter le concurrent'}</button>
              {editionConcurrentId && (
                <button type="button" className={btnGhost} onClick={() => { setFormConcurrent(FORM_CONCURRENT_VIDE); setEditionConcurrentId(null); }}>Annuler</button>
              )}
            </div>
          </form>
          <div className="mt-4 border-t border-white/[0.06] pt-3">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Concurrents suivis</p>
            {!concurrents.length && <p className="text-sm text-slate-500">Aucun concurrent pour le moment.</p>}
            <ul className="divide-y divide-white/[0.06] text-sm">
              {concurrents.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-2 py-2">
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setSelectionneId(c.id)}>
                    <span className={cn('font-medium text-white', selectionne?.id === c.id && 'text-cyan-200')}>{c.name}</span>
                    <span className="block text-xs text-slate-500">{c.positioning || 'Positionnement non décrit'}</span>
                  </button>
                  <BadgeSource source={c.source} />
                  <button type="button" className={btnGhost} onClick={() => editerConcurrent(c)}><Pencil size={13} /></button>
                  <BoutonSupprimer onSupprimer={() => supprimerConcurrent(c)} confirmation={`Supprimer la fiche de « ${c.name} » ?`} />
                </li>
              ))}
            </ul>
          </div>
        </Panneau>

        <div className="space-y-5">
          <Panneau titre={editionSignalId ? 'Modifier l’observation' : 'Nouvelle observation (suivi des évolutions)'}>
            <form onSubmit={(e) => void sauverSignal(e)} className="space-y-3">
            <SectionFormulaire titre="L’observation" description="Qui ou quoi concerne cette observation du marché ?">
              <div className="grid gap-3 sm:grid-cols-2">
                <Champ label="Concerne">
                  <select className={inputCls} value={formSignal.competitorId} onChange={(e) => setFormSignal({ ...formSignal, competitorId: e.target.value })}>
                    <option value="">Marché général (aucun concurrent)</option>
                    {concurrents.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </Champ>
                <Champ label="Type">
                  <select className={inputCls} value={formSignal.kind} onChange={(e) => setFormSignal({ ...formSignal, kind: e.target.value as VeilleSignal['kind'] })}>
                    {(Object.keys(KIND_LABELS) as VeilleSignal['kind'][]).map((k) => (
                      <option key={k} value={k}>{KIND_LABELS[k]}</option>
                    ))}
                  </select>
                </Champ>
              </div>
              <Champ label="Titre de l’observation *">
                <input className={inputCls} value={formSignal.title} onChange={(e) => setFormSignal({ ...formSignal, title: e.target.value })} placeholder="Ex. Nouveau forfait lancé, prix de l’offre standard…" required />
              </Champ>
              </SectionFormulaire>
              <SectionFormulaire titre="Détails relevés" description="Où et quand l’avez-vous observé, avec quel chiffre éventuel ?">
              <div className="grid gap-3 sm:grid-cols-2">
                <Champ label="Plateforme / canal">
                  <input className={inputCls} value={formSignal.platform} onChange={(e) => setFormSignal({ ...formSignal, platform: e.target.value })} placeholder="Ex. Facebook, boutique, marché…" />
                </Champ>
                <Champ label="Date d’observation">
                  <input type="date" className={inputCls} value={formSignal.observedAt} onChange={(e) => setFormSignal({ ...formSignal, observedAt: e.target.value })} />
                </Champ>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Champ label="Valeur relevée (prix…)" aide="Montant ou chiffre relevé, si l’observation en comporte un.">
                  <input className={inputCls} inputMode="decimal" value={formSignal.metricValue} onChange={(e) => setFormSignal({ ...formSignal, metricValue: e.target.value })} placeholder="Vide si non chiffré" />
                </Champ>
                <Champ label="Libellé de la valeur">
                  <input className={inputCls} value={formSignal.metricLabel} onChange={(e) => setFormSignal({ ...formSignal, metricLabel: e.target.value })} placeholder="Prix relevé (défaut)" />
                </Champ>
              </div>
              <Champ label="URL source (optionnel)">
                <input className={inputCls} value={formSignal.url} onChange={(e) => setFormSignal({ ...formSignal, url: e.target.value })} placeholder="https://… (page vue)" />
              </Champ>
              <Champ label="Notes">
                <ZoneTexte className={cn(inputCls, 'min-h-14')} minRows={3} value={formSignal.notes} onChange={(e) => setFormSignal({ ...formSignal, notes: e.target.value })} placeholder="Ce qui a changé, contexte, preuves vues…" />
              </Champ>
              </SectionFormulaire>
              <div className="flex items-center gap-2">
                <button type="submit" className={btnCyan}><Plus size={14} /> {editionSignalId ? 'Enregistrer l’observation' : 'Ajouter l’observation'}</button>
                {editionSignalId && (
                  <button type="button" className={btnGhost} onClick={() => { setEditionSignalId(null); setFormSignal({ competitorId: '', title: '', kind: 'produit', platform: '', url: '', metricLabel: '', metricValue: '', observedAt: aujourdhui, notes: '' }); }}>Annuler</button>
                )}
              </div>
            </form>
          </Panneau>

          <Panneau titre="Importer des concurrents (CSV)">
            <p className="mb-2 text-xs text-slate-500">
              Colonnes attendues : <code className="text-slate-300">nom</code> (obligatoire), puis <code className="text-slate-300">url, positionnement, forces, faiblesses, prix, devise, releve_le</code>.
              Les fiches importées sont marquées « Import CSV » — rien n’est collecté automatiquement.
            </p>
            <ZoneTexte minRows={6}
              className={cn(inputCls, 'min-h-24 font-mono text-xs')}
              value={csvTexte}
              onChange={(e) => { setCsvTexte(e.target.value); setCsvAnalyse(null); }}
              placeholder={"nom;url;positionnement;prix;devise;releve_le\nBoutique A;https://…;Premium;85000;XOF;2026-12-20"}
            />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <label className={`${btnGhost} cursor-pointer`}>
                Choisir un fichier .csv
                <input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => void lireFichierCsv(e.target.files?.[0])} />
              </label>
              <button type="button" className={btnGhost} onClick={analyserCsv} disabled={!csvTexte.trim()}>Analyser</button>
              {csvAnalyse && csvAnalyse.concurrents.length > 0 && (
                <button type="button" className={btnCyan} onClick={() => void importerCsv()}>
                  Importer {csvAnalyse.concurrents.length} concurrent(s)
                </button>
              )}
            </div>
            {csvAnalyse && (
              <div className="mt-3 space-y-1 text-xs">
                <p className="text-slate-300">
                  {csvAnalyse.concurrents.length} ligne(s) prête(s) à importer
                  {csvAnalyse.ignorees > 0 ? ` · ${csvAnalyse.ignorees} ignorée(s) (sans nom)` : ''}
                  {csvAnalyse.erreurs.length > 0 ? ` · ${csvAnalyse.erreurs.length} erreur(s)` : ''}
                </p>
                {csvAnalyse.erreurs.map((err) => <p key={err} className="text-amber-300/90">• {err}</p>)}
                {csvAnalyse.concurrents.length > 0 && (
                  <p className="text-slate-500">Aperçu : {csvAnalyse.concurrents.slice(0, 6).map((c) => c.nom).join(', ')}{csvAnalyse.concurrents.length > 6 ? '…' : ''}</p>
                )}
              </div>
            )}
          </Panneau>
        </div>
      </div>

      <Panneau titre="Historique des observations" className="mt-5">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="flex min-w-44 flex-1 items-center gap-2">
            <Search size={14} className="shrink-0 text-slate-500" />
            <input className={inputCls} value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Rechercher (titre, plateforme, notes…)" />
          </span>
          <select className={cn(inputCls, 'w-48')} value={filtreConcurrent} onChange={(e) => setFiltreConcurrent(e.target.value)} aria-label="Filtre concurrent">
            <option value="tous">Tous les concurrents</option>
            <option value="marche">Marché général uniquement</option>
            {concurrents.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select className={cn(inputCls, 'w-48')} value={filtreKind} onChange={(e) => setFiltreKind(e.target.value)} aria-label="Filtre type">
            <option value="tous">Tous les types</option>
            {(Object.keys(KIND_LABELS) as VeilleSignal['kind'][]).map((k) => (
              <option key={k} value={k}>{KIND_LABELS[k]}</option>
            ))}
          </select>
        </div>
        {!observationsFiltrees.length && (
          <Vide texte={signaux.length
            ? 'Aucune observation ne correspond à ces filtres. Élargissez la recherche ou ajoutez une observation ci-dessus.'
            : 'Aucune observation pour le moment : quand vous verrez un concurrent changer de prix, lancer un produit ou communiquer, notez-le ici — l’historique se construira.'} />
        )}
        <ul className="divide-y divide-white/[0.06]">
          {observationsFiltrees.map((s) => (
            <li key={s.id} className="py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-white">{s.title}</span>
                  <span className="block text-xs text-slate-400">
                    {KIND_LABELS[s.kind]} · {nomConcurrent(s.competitorId)}
                    {s.platform ? ` · ${s.platform}` : ''}
                    {' · '}{s.observedAt ? `observé le ${dateFr(s.observedAt)}` : 'date d’observation inconnue'}
                  </span>
                  {s.notes && <span className="mt-0.5 block text-xs text-slate-500">{s.notes}</span>}
                </span>
                {s.metricValue !== null && (
                  <span className="text-sm font-bold text-cyan-200">
                    {s.metricLabel ? `${s.metricLabel} : ` : ''}{formatMontant(s.metricValue, concurrents.find((c) => c.id === s.competitorId)?.devise || deviseMaison)}
                  </span>
                )}
                <BadgeStatut texte={KIND_LABELS[s.kind]} ton={KIND_TONS[s.kind]} />
                <BadgeSource source={s.source} />
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                {s.url && (
                  <a href={s.url} target="_blank" rel="noreferrer" className="text-xs text-cyan-300 hover:underline" title={s.url}>Source vue</a>
                )}
                <button type="button" className={btnGhost} onClick={() => editerSignal(s)}><Pencil size={13} /> Modifier</button>
                <BoutonSupprimer onSupprimer={() => supprimerSignal(s)} confirmation="Supprimer définitivement cette observation ?" />
              </div>
            </li>
          ))}
        </ul>
      </Panneau>
    </div>
  );
}
