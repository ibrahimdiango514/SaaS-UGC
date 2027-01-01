/** Business Grow 2 — Argent : Sentinelle, Accords échelonnés, Prix de revient, Dossier finançable, Caisse, Preuves. */

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, Copy, FileText, HandCoins, Lock, Printer, ShieldCheck, CircleCheck } from 'lucide-react';
import type { BGCharge } from './data';
import { nomContact } from './data';
import {
  calculerSentinelle, concordancePreuve, ecartCloture, formatMontant, soldeAccord,
  type AccordEchelonne, type EcheanceAccord, type FeatureKey,
} from './model';
import { BadgeStatut, BoutonSupprimer, btnCyan, btnGhost, Champ, dateFr, EntetePage, inputCls, lienWhatsApp, Panneau, SectionFormulaire, Stat, Vide, ZoneTexte } from './ui';
import { PiecesJointes, supprimerFichiers } from './pieces-jointes';
import { cn } from '../components/ui';
import { computeReceivableView, paymentToData, validatePayment, type Receivable } from '../business/finance/model';
import { etapePour, messageRelanceImpaye, relancesDues, totalRelancable, type RelanceDue } from '../business/finance/relances';
import { fuitesDetectees, lignesFacturees, rapportRentabilite } from '../business/catalog/rentabilite';
import {
  alerteEcheance, brouillonReponse, dossierFrom, dossierToData, dossiersAQctiver,
  inventorierPreuves, preuvesManquantes, type DossierLitige, type SourcePreuves,
} from '../business/finance/litiges';
import { DISPUTE_STATUSES, type DisputeStatus, type ReceivableDispute } from '../business/finance/model';
import { productToData } from '../business/catalog/model';
import { contactDisplayName, todayIso } from '../business/crm/model';
import { StudioHandoffLink } from '../business/growth/StudioHandoffLink';

function useForm() {
  const [erreur, setErreur] = useState(''); const [ok, setOk] = useState('');
  const lancer = async (fn: () => Promise<void>, messageOk: string) => {
    setErreur(''); setOk('');
    try { await fn(); setOk(messageOk); } catch (e) { setErreur(e instanceof Error ? e.message : 'Échec de l\'enregistrement.'); }
  };
  return { erreur, ok, lancer };
}
function Bandeaux({ erreur, ok }: { erreur: string; ok: string }) {
  return (
    <>
      {erreur && <p className="mb-4 rounded-xl border border-rose-400/30 bg-rose-400/10 px-4 py-2 text-sm text-rose-200">{erreur}</p>}
      {ok && <p className="mb-4 rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-2 text-sm text-emerald-200">{ok}</p>}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* 2. Sentinelle trésorerie                                           */
/* ------------------------------------------------------------------ */

/**
 * Encaissement direct d'une créance réelle (même validation métier que l'écran
 * Documents : montant strictement positif, aucun dépassement du solde, aucun
 * doublon par référence/montant/date, aucune anticipation dans le futur,
 * créance soldée/annulée/en litige non encaissable). L'écriture passe par le
 * magasin `payments` (catégorie finance partagée avec le module Finances).
 */
export function EncaissementDirect({ bg, receivable, devise }: { bg: BGCharge; receivable: Receivable; devise?: string }) {
  const deviseAffichee = devise || 'XOF';
  const form = useForm();
  const [ouvert, setOuvert] = useState(false);
  const [montant, setMontant] = useState('');
  const [date, setDate] = useState(todayIso());
  const [methode, setMethode] = useState('especes');
  const [reference, setReference] = useState('');
  const [confirme, setConfirme] = useState('');
  const vue = computeReceivableView(receivable, bg.payments);
  const solde = vue.balance;
  if (solde <= 0 || vue.effectiveStatus === 'annulee') return null;

  const enregistrer = async (e: FormEvent) => {
    e.preventDefault();
    await form.lancer(async () => {
      const montantNum = Number(montant.replace(',', '.'));
      const validation = validatePayment(
        { receivableId: receivable.id, amount: Number.isFinite(montantNum) ? montantNum : null, paidAt: date, reference: reference.trim() || undefined },
        vue,
        bg.payments,
      );
      if (!validation.ok) throw new Error(validation.errors.join(' '));
      await bg.storesCommuns.payments.create(paymentToData({
        id: '', receivableId: receivable.id, amount: montantNum, paidAt: date,
        method: methode as never, reference: reference.trim(), note: 'Encaissement depuis la Sentinelle',
        author: '', clientRequestId: `sentinelle-${receivable.id}-${Date.now()}`,
        cancelled: false, cancellationReason: '', cancelledAt: '', createdAt: '',
      }));
      const nouveauSolde = Math.max(0, solde - montantNum);
      setConfirme(`Encaissement enregistré — nouveau solde restant : ${formatMontant(nouveauSolde, deviseAffichee)}.`);
      setMontant(''); setReference(''); setOuvert(false);
    }, 'Encaissement enregistré.');
  };

  if (!ouvert) {
    return (
      <div className="mt-2">
        <button type="button" className={btnGhost} onClick={() => setOuvert(true)}>
          <CircleCheck size={15} /> Encaisser (solde restant : {formatMontant(solde, deviseAffichee)})
        </button>
        {confirme && <p className="mt-1.5 text-xs text-emerald-300">{confirme}</p>}
        {form.erreur && <p className="mt-1.5 text-xs text-rose-300">{form.erreur}</p>}
      </div>
    );
  }
  return (
    <form onSubmit={enregistrer} className="mt-2 rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 text-left">
      <p className="mb-2 text-xs font-semibold text-slate-300">Encaisser la créance {receivable.description || receivable.reference} — solde restant {formatMontant(solde, deviseAffichee)}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Champ label="Montant reçu" aide="Montant effectivement reçu du client ; le solde restant se mettra à jour.">
          <input className={inputCls} inputMode="decimal" value={montant} onChange={(e) => setMontant(e.target.value)} required placeholder={String(solde)} aria-label="Montant reçu" />
        </Champ>
        <Champ label="Date du paiement">
          <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} required aria-label="Date du paiement" />
        </Champ>
        <Champ label="Moyen">
          <select className={inputCls} value={methode} onChange={(e) => setMethode(e.target.value)} aria-label="Moyen de paiement">
            <option value="especes">Espèces</option>
            <option value="transfer">Virement</option>
            <option value="mobile_money">Mobile Money</option>
            <option value="cheque">Chèque</option>
            <option value="carte">Carte</option>
            <option value="autre">Autre</option>
          </select>
        </Champ>
        <Champ label="Référence (reçu, transaction…)">
          <input className={inputCls} value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Optionnel" aria-label="Référence du paiement" />
        </Champ>
      </div>
      {form.erreur && <p className="mt-2 text-xs text-rose-300">{form.erreur}</p>}
      {form.ok && <p className="mt-2 text-xs text-emerald-300">{form.ok}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="submit" className={btnCyan}>Confirmer l’encaissement</button>
        <button type="button" className={btnGhost} onClick={() => setOuvert(false)}>Annuler</button>
      </div>
    </form>
  );
}

export function SentinellePage({ bg, aller }: { bg: BGCharge; aller: (f: FeatureKey) => void }) {
  const s = useMemo(() => (bg.prevision && bg.entreePrevision ? calculerSentinelle(bg.prevision, bg.entreePrevision) : null), [bg.prevision, bg.entreePrevision]);
  if (!s) return <Vide texte="Chargement de la trésorerie…" />;
  const ton = s.niveau === 'critique' ? 'text-rose-300' : s.niveau === 'alerte' ? 'text-amber-300' : s.niveau === 'ok' ? 'text-emerald-300' : 'text-slate-300';
  const creancesOuvertes = useMemo(
    () => bg.receivables
      .map((r) => {
        const vue = computeReceivableView(r, bg.payments);
        return { receivable: r, balance: vue.balance, montantRecu: vue.paid, montantTotal: vue.paid + vue.balance, joursDeRetard: vue.daysOverdue };
      })
      .filter((r) => r.balance > 0)
      .sort((a, b) => b.joursDeRetard - a.joursDeRetard),
    [bg.receivables, bg.payments],
  );
  const deviseSentinelle = bg.invoices[0]?.currency || 'XOF';
  const sortiesConnues = bg.entreePrevision && bg.entreePrevision.depenses.length
    ? Math.round((bg.entreePrevision.depenses.filter((d) => d.date).length / bg.entreePrevision.depenses.length) * 100)
    : null;
  return (
    <div>
      <EntetePage titre="Sentinelle trésorerie" sousTitre="Le chiffre du jour, avant le trou : quand le cash risque de manquer, et les leviers chiffrés pour l'éviter — le moteur de prévision existant, enfin exécutable en un clic." aide={<>
          La sentinelle projette votre trésorerie à partir de vos créances, charges et encaissements enregistrés. Quand un trou se profile, les leviers proposés sont chiffrés depuis vos données.
          Depuis cette page, vous pouvez relancer une créance ou préparer un accord — rien n’est exécuté sans votre validation.
        </>} />
      <div className="mb-5 grid gap-3 lg:grid-cols-[1.4fr_1fr]">
        <div className="rounded-3xl border border-white/[0.08] bg-white/[0.02] p-6">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Horizon de trésorerie</p>
          <p className={cn('mt-2 text-5xl font-extrabold tracking-tight', ton)}>
            {s.joursEstimes === null ? '—' : `~${s.joursEstimes} j`}
          </p>
          <p className="mt-2 text-sm text-slate-300">{s.libelle}</p>
          <p className="mt-1 text-xs text-slate-500">
            Trésorerie projetée fin d'horizon : {formatMontant(s.prevision.tresorerieFin, s.prevision.devise)}
            {sortiesConnues !== null ? ` · estimation adossée à ${sortiesConnues} % de dépenses datées connues` : ''}
            {s.prevision.creancesNonDatees ? ` · ${s.prevision.creancesNonDatees} créance(s) sans échéance non projetée(s) (${formatMontant(s.prevision.montantNonDate, s.prevision.devise)} en jeu)` : ''}
          </p>
        </div>
        <Panneau titre="Leviers à exécuter">
          {!s.actions.length && <p className="text-sm text-slate-400">Aucun levier nécessaire sur l'horizon — la trajectoire est tenable.</p>}
          <ul className="space-y-3">
            {s.actions.map((a, i) => (

              <li key={i} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                <p className="text-sm font-semibold text-white">{a.label}</p>
                <p className="text-xs text-slate-400">{a.fondement}</p>
                <p className="mt-1 text-sm font-bold text-cyan-300">Effet estimé : {formatMontant(a.effet, s.prevision.devise)}</p>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className={btnCyan} onClick={() => aller('accords')}>Mettre en place des accords</button>
            <button type="button" className={btnGhost} onClick={() => aller('repondre')}>Relancer les demandes</button>
          </div>
        </Panneau>
      </div>
      <div className="mb-5">
        <Panneau titre="Créances ouvertes — encaisser">
          {creancesOuvertes.length === 0 ? (
            <p className="text-sm text-slate-400">Aucune créance ouverte : rien à encaisser pour l’instant.</p>
          ) : (
            <ul className="space-y-3">
              {creancesOuvertes.map((cr) => (
                <li key={cr.receivable.id} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                  <p className="text-sm font-semibold text-white">
                    {cr.receivable.description || cr.receivable.reference || 'Créance'} — {formatMontant(cr.balance, deviseSentinelle)}
                    {cr.joursDeRetard > 0 ? <span className="ml-2 text-xs font-bold text-rose-300">en retard de {cr.joursDeRetard} j</span> : null}
                  </p>
                  <p className="text-xs text-slate-400">
                    {cr.receivable.dueDate ? `Échéance ${dateFr(cr.receivable.dueDate)}` : 'Sans échéance fixée'}
                    {` · déjà encaissé ${formatMontant(cr.montantRecu, deviseSentinelle)} sur ${formatMontant(cr.montantTotal, deviseSentinelle)}`}
                  </p>
                  <EncaissementDirect bg={bg} receivable={cr.receivable} devise={deviseSentinelle} />
                </li>
              ))}
            </ul>
          )}
        </Panneau>
      </div>
      <Panneau titre={`Projection semaine par semaine (${s.prevision.horizon} semaines)`}>
        {s.prevision.vide ? (
          <Vide texte="Pas encore de créances ni de dépenses datées : la Sentinelle ne peut rien projeter. Enregistrez vos factures et dépenses pour l'alimenter." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead><tr className="text-xs uppercase tracking-wide text-slate-500">
                <th className="py-2 pr-3">Semaine</th><th className="py-2 pr-3">Fin</th><th className="py-2 pr-3">Entrées</th><th className="py-2 pr-3">Sorties</th><th className="py-2">Cumul</th>
              </tr></thead>
              <tbody className="divide-y divide-white/[0.06]">
                {s.prevision.semaines.map((sem) => (
                  <tr key={sem.semaine} className={sem.cumul < 0 ? 'text-rose-200' : 'text-slate-300'}>
                    <td className="py-2 pr-3 font-semibold">S{sem.semaine}</td><td className="py-2 pr-3">{dateFr(sem.fin)}</td>
                    <td className="py-2 pr-3 text-emerald-300">{formatMontant(sem.entrees, s.prevision.devise)}</td>
                    <td className="py-2 pr-3 text-amber-200">{formatMontant(sem.sorties, s.prevision.devise)}</td>
                    <td className="py-2 font-semibold">{formatMontant(sem.cumul, s.prevision.devise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panneau>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 7. Accords échelonnés                                              */
/* ------------------------------------------------------------------ */

export function AccordsPage({ bg }: { bg: BGCharge }) {
  const form = useForm();
  const [contactId, setContactId] = useState(''); const [total, setTotal] = useState('');
  const [devise, setDevise] = useState('XOF'); const [nombre, setNombre] = useState('3'); const [premiere, setPremiere] = useState(todayIso());
  const [pieces, setPieces] = useState<string[]>([]);
  const retards = useMemo(() => bg.receivables
    .map((r) => computeReceivableView(r, bg.payments))
    .filter((v) => v.balance > 0 && v.daysOverdue > 0)
    .sort((a, b) => b.daysOverdue - a.daysOverdue), [bg.receivables, bg.payments]);
  // Relances dues (étape commerciale, statut, prochaine étape) — triées par retard.
  const dues = useMemo(
    () => relancesDues(bg.receivables, bg.payments, bg.reminders ?? [], bg.contacts, { aujourdHui: todayIso() }),
    [bg.receivables, bg.payments, bg.reminders, bg.contacts],
  );
  const deviseDefautAccords = bg.invoices[0]?.currency || 'XOF';
  const totalDu = useMemo(() => totalRelancable(dues, deviseDefautAccords), [dues, deviseDefautAccords]);
  const prochainePlanifiee = (receivableId: string): string | null => {
    const futures = (bg.reminders ?? [])
      .filter((r) => r.receivableId === receivableId && r.status === 'a_faire' && r.dueDate)
      .sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1));
    return futures[0]?.dueDate ?? null;
  };
  const copierRelance = async (due: RelanceDue) => {
    await form.lancer(async () => {
      try {
        await navigator.clipboard.writeText(due.message);
      } catch {
        throw new Error('Copie impossible dans ce navigateur : ouvrez l’aperçu du message et copiez le texte manuellement.');
      }
    }, 'Message de relance copié — relisez-le avant envoi, rien n’est parti automatiquement.');
  };

  const genererEcheances = (montantTotal: number, n: number, debutIso: string): EcheanceAccord[] => {
    const base = Math.floor((montantTotal / n) * 100) / 100;
    const resultats: EcheanceAccord[] = [];
    const debut = new Date(`${debutIso}T00:00:00Z`);
    for (let i = 0; i < n; i++) {
      const d = new Date(debut); d.setUTCMonth(d.getUTCMonth() + i);
      resultats.push({ date: d.toISOString().slice(0, 10), montant: i === n - 1 ? Math.round((montantTotal - base * (n - 1)) * 100) / 100 : base, statut: 'prevue' });
    }
    return resultats;
  };

  const creer = async (e: FormEvent) => {
    e.preventDefault();
    await form.lancer(async () => {
      const contact = bg.contacts.find((c) => c.id === contactId);
      const montantTotal = Number(total.replace(',', '.'));
      const n = Math.max(1, Number(nombre) || 1);
      await bg.stores.accords.create({
        contactId, contactNom: contact ? contactDisplayName(contact) : '', receivableId: '',
        montantTotal, devise: devise.toUpperCase(), echeances: genererEcheances(montantTotal, n, premiere),
        statut: 'actif', note: '', piecesJointes: pieces,
      });
      setTotal(''); setPieces([]);
    }, 'Accord échelonné créé — partagez l\'échéancier au client.');
  };

  const payerEcheance = async (accord: AccordEchelonne, index: number) => {
    const echeances = accord.echeances.map((e, i) => (i === index ? { ...e, statut: 'payee' as const } : e));
    const solde = accord.montantTotal - echeances.filter((e) => e.statut === 'payee').reduce((s, x) => s + x.montant, 0);
    await form.lancer(async () => {
      await bg.stores.accords.update(accord.id, { ...accord, echeances, statut: solde <= 0 ? 'solde' : 'actif' });
    }, 'Échéance marquée payée.');
  };

  const changerPieces = async (accord: AccordEchelonne, ids: string[]) => {
    await form.lancer(async () => {
      await bg.stores.accords.update(accord.id, { ...accord, piecesJointes: ids });
    }, 'Pièces jointes mises à jour.');
  };

  const supprimerAccord = async (accord: AccordEchelonne) => {
    await bg.stores.accords.remove(accord.id);
    await supprimerFichiers(accord.piecesJointes);
  };

  return (
    <div>
      <EntetePage titre="Accords échelonnés" sousTitre="Transformez les impayés en flux planifié : échéancier clair, promesses datées, relance à chaque échéance échue." aide={<>
          Transformez un impayé en échéancier daté : l’accord suit chaque échéance et signale les promesses non tenues.
          Les messages de relance sont préparés pour vous ; l’envoi reste votre geste, jamais automatique.
        </>} />
      <Bandeaux erreur={form.erreur} ok={form.ok} />
      <Panneau titre="Relances à traiter — en tête de liste" className="mb-5">
        {!dues.length && <Vide texte="Aucune relance en attente : aucune créance échue et impayée dans vos données actuelles (les créances sans montant connu restent visibles dans le panneau de litiges si elles sont contestées)." />}
        {totalDu !== null && (
          <p className="mb-3 text-sm text-slate-400">
            <span className="font-bold text-cyan-200">{dues.length} créance(s)</span> à relancer ·{' '}
            <span className="font-bold text-cyan-200">{formatMontant(totalDu, deviseDefautAccords)}</span> réellement dû
            (les montants d’origine inconnus sont exclus du total, jamais estimés).
          </p>
        )}
        <ul className="divide-y divide-white/[0.06]">
          {dues.slice(0, 12).map((due) => {
            const planifiee = prochainePlanifiee(due.receivable.id);
            const tonEtape = due.ton === 'cordial' ? 'cyan' : due.ton === 'ferme' ? 'amber' : 'rose';
            const wa = due.contact ? lienWhatsApp(due.contact.whatsapp || due.contact.phone, due.message) : null;
            return (
              <li key={due.receivable.id} className="py-3">
                <div className="flex flex-wrap items-center gap-2">
                  {/* min-w délibéré : en mobile, les badges passent sous le texte
                      au lieu d’écraser la colonne de lecture */}
                  <span className="min-w-[210px] flex-1">
                    <span className="block text-sm font-semibold text-white">
                      {due.contact ? contactDisplayName(due.contact) : '—'} · {due.receivable.reference}
                    </span>
                    <span className="block text-xs text-slate-400">
                      Échéance {dateFr(due.receivable.dueDate)} · {due.joursDeRetard} j de retard
                      {' · '}{due.montantDu !== null
                        ? `${formatMontant(due.montantDu, deviseDefautAccords)} restant dû`
                        : 'montant d’origine inconnu'}
                    </span>
                    <span className="block text-xs text-slate-500">
                      {planifiee
                        ? `Prochaine relance planifiée : le ${dateFr(planifiee)}${planifiee < todayIso() ? ' — date dépassée, à traiter maintenant' : ''}`
                        : 'Aucune relance planifiée pour cette créance'}
                      {' · '}{due.prochaine}
                    </span>
                  </span>
                  <BadgeStatut texte={due.etapeLabel} ton={tonEtape} />
                  <BadgeStatut
                    texte={due.dejaFaite ? 'Étape déjà relancée' : 'À relancer'}
                    ton={due.dejaFaite ? 'emerald' : 'amber'}
                  />
                  {due.decisionRequise && <BadgeStatut texte="Décision requise" ton="rose" />}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button type="button" className={btnGhost} onClick={() => void copierRelance(due)}>
                    <Copy size={13} /> Copier le message
                  </button>
                  {wa && (
                    <a href={wa} target="_blank" rel="noreferrer" className={btnGhost}>
                      Relancer (WhatsApp)
                    </a>
                  )}
                  <details className="text-xs text-slate-500">
                    <summary className="cursor-pointer hover:text-slate-300">Aperçu du message</summary>
                    <pre className="mt-2 max-w-xl whitespace-pre-wrap rounded-xl border border-white/[0.06] bg-black/30 p-3 text-xs leading-relaxed text-slate-300">
                      {due.message}
                    </pre>
                  </details>
                </div>
              </li>
            );
          })}
        </ul>
        {dues.length > 12 && (
          <p className="mt-2 text-xs text-slate-500">…et {dues.length - 12} autre(s) créance(s) en retard, traitées après celles-ci (triées par retard décroissant).</p>
        )}
      </Panneau>
      <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
        <Panneau titre="Nouvel accord">
          <form onSubmit={creer} className="space-y-3">
          <SectionFormulaire titre="Client et montant convenu" description="Qui s’engage, pour quel montant total, et dans quelle devise ?">
            <Champ label="Client" requis aide="Le client qui paiera selon l’échéancier ci-dessous.">
              <select className={inputCls} value={contactId} onChange={(e) => setContactId(e.target.value)} required>
                <option value="">Choisir un client…</option>
                {bg.contacts.map((c) => <option key={c.id} value={c.id}>{contactDisplayName(c)}</option>)}
              </select>
            </Champ>
            <div className="grid gap-2 sm:grid-cols-[1fr_120px]">
              <Champ label="Montant total" requis aide="Montant total convenu avec le client, dans la devise choisie."><input className={inputCls} inputMode="decimal" required value={total} onChange={(e) => setTotal(e.target.value)} placeholder="300 000" /></Champ>
              <Champ label="Devise"><input className={inputCls} value={devise} onChange={(e) => setDevise(e.target.value.toUpperCase())} /></Champ>
            </div>
            </SectionFormulaire>
            <SectionFormulaire titre="Échéancier" description="En combien de fois le montant sera-t-il payé, et à partir de quand ?">
            <div className="grid gap-2 sm:grid-cols-2">
              <Champ label="Nombre d'échéances" aide="Nombre de parts (1 à 24) ; l’échéancier est généré en parts égales."><input type="number" min={1} max={24} className={inputCls} value={nombre} onChange={(e) => setNombre(e.target.value)} /></Champ>
              <Champ label="Première échéance" requis aide="Date de la première échéance ; les suivantes sont espacées automatiquement."><input type="date" className={inputCls} value={premiere} onChange={(e) => setPremiere(e.target.value)} required /></Champ>
            </div>
            </SectionFormulaire>
            <PiecesJointes workspaceId={bg.workspaceId} ids={pieces} onChange={setPieces} libelle="Accord signé / reconnaissance" />
            <button type="submit" className={btnCyan}><HandCoins size={15} /> Créer l'accord</button>
          </form>
          <p className="mt-3 text-xs leading-relaxed text-slate-500">L'échéancier est généré en parts égales (la dernière absorbe l'arrondi). Le client reçoit l'accord en clair ; chaque échéance échue réapparaît ici et dans le briefing.</p>
        </Panneau>
        <div className="space-y-5">
          <Panneau titre="Accords en cours">
            {!bg.accords.length && <Vide texte="Aucun accord pour l'instant. Créez-en un dès la prochaine vente à crédit — ou depuis une créance en retard ci-dessous." />}
            <ul className="divide-y divide-white/[0.06]">
              {bg.accords.map((a) => (
                <li key={a.id} className="py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="flex-1 text-sm font-semibold text-white">{a.contactNom || nomContact(bg.contacts, a.contactId)}</span>
                    <span className="text-sm font-bold text-cyan-300">{formatMontant(soldeAccord(a), a.devise)} restant</span>
                    <BadgeStatut texte={a.statut === 'solde' ? 'Soldé' : 'Actif'} ton={a.statut === 'solde' ? 'emerald' : 'cyan'} />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {a.echeances.map((e, i) => (
                      <span key={i} className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2 py-1 text-[11px] text-slate-300">
                        {dateFr(e.date)} · {formatMontant(e.montant, a.devise)}
                        {e.statut === 'payee' ? <span className="text-emerald-300">payée</span> : (
                          <button type="button" className="font-semibold text-cyan-300 hover:text-cyan-200" onClick={() => void payerEcheance(a, i)}>marquer payée</button>
                        )}
                      </span>
                    ))}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <BoutonSupprimer onSupprimer={() => supprimerAccord(a)} confirmation="Supprimer cet accord et ses pièces jointes ?" />
                  </div>
                  <div className="mt-2">
                    <PiecesJointes
                      workspaceId={bg.workspaceId} ids={a.piecesJointes}
                      onChange={(ids) => void changerPieces(a, ids)}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </Panneau>
          <Panneau titre="Créances en retard — relance en un geste">
            {!retards.length && <Vide texte="Aucune créance en retard. Excellent." />}
            <ul className="divide-y divide-white/[0.06]">
              {retards.slice(0, 12).map((v) => {
                const contact = bg.contacts.find((c) => c.id === v.receivable.contactId);
                const texte = messageRelanceImpaye(etapePour(v.daysOverdue), {
                  contact: contact ?? null, entreprise: '', montantDu: v.balance,
                  devise: '', reference: v.receivable.reference, echeance: v.receivable.dueDate,
                });
                const wa = contact ? lienWhatsApp(contact.whatsapp || contact.phone, texte) : null;
                return (
                  <li key={v.receivable.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-white">{contact ? contactDisplayName(contact) : '—'} · {v.receivable.reference}</span>
                      <span className="text-xs text-slate-500">Échéance {dateFr(v.receivable.dueDate)} · {v.daysOverdue} j de retard</span>
                    </span>
                    <span className="font-bold text-amber-200">{formatMontant(v.balance)}</span>
                    {wa && <a href={wa} target="_blank" rel="noreferrer" className={btnGhost}>Relancer (WhatsApp)</a>}
                  </li>
                );
              })}
            </ul>
          </Panneau>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 8. Prix de revient réel                                            */
/* ------------------------------------------------------------------ */

export function PrixRevientPage({ bg }: { bg: BGCharge }) {
  const form = useForm();
  const devises = useMemo(() => [...new Set(bg.invoices.map((f) => f.currency).filter(Boolean))], [bg.invoices]);
  const [devise, setDevise] = useState('');
  const deviseChoisie = devises.includes(devise) ? devise : devises[0] ?? 'XOF';
  const [couts, setCouts] = useState<Record<string, string>>({});
  const rapport = useMemo(() => rapportRentabilite(bg.products, lignesFacturees(bg.invoices, deviseChoisie), deviseChoisie), [bg.products, bg.invoices, deviseChoisie]);
  const fuites = useMemo(
    () => fuitesDetectees(rapport, bg.expenses.map((e) => ({ id: e.id, label: e.label, amount: e.amount, recurrence: e.recurrence, status: e.status }))),
    [rapport, bg.expenses],
  );
  const produitsSansCout = bg.products.filter((p) => rapport.produitsSansCout.includes(p.name) || rapport.produitsSansCout.includes(p.id));

  const saisirCout = async (produitId: string) => {
    const produit = bg.products.find((p) => p.id === produitId);
    const valeur = Number((couts[produitId] ?? '').replace(',', '.'));
    if (!produit || !Number.isFinite(valeur) || valeur < 0) return;
    await form.lancer(async () => { await bg.storesCommuns.products.update(produitId, productToData({ ...produit, cost: valeur })); }, `Coût enregistré pour ${produit.name} — la marge est maintenant calculable.`);
  };

  return (
    <div>
      <EntetePage titre="Prix de revient réel" sousTitre="Votre vraie marge, produit par produit — sur les ventes effectivement facturées. Coût inconnu = marge affichée « — », jamais inventée." aide={<>
          La marge est calculée sur vos ventes facturées, produit par produit. Quand le coût d’achat est inconnu, la marge affiche « — » plutôt qu’un chiffre inventé.
          Renseignez les coûts fournisseurs pour voir la marge réelle de chaque produit.
        </>} />
      <Bandeaux erreur={form.erreur} ok={form.ok} />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Revenu analysé" valeur={formatMontant(rapport.revenuTotal, deviseChoisie)} />
          <Stat label="Marge (coûts connus)" valeur={formatMontant(rapport.margeTotale, deviseChoisie)} sous={`${rapport.couvertureCout} % du revenu couvert`} />
          <Stat label="Ventes à perte" valeur={rapport.ventesAPerte} />
          <Stat label="Produits vendus" valeur={rapport.produits.length} />
        </div>
        {devises.length > 1 && (
          <select className={cn(inputCls, 'w-32')} value={deviseChoisie} onChange={(e) => setDevise(e.target.value)} aria-label="Devise">
            {devises.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        )}
      </div>
      {rapport.ventesAPerte > 0 && (
        <p className="mb-4 flex items-center gap-2 rounded-xl border border-rose-400/30 bg-rose-400/10 px-4 py-2 text-sm text-rose-100">
          <AlertTriangle size={15} /> {rapport.ventesAPerte} produit(s) vendu(s) sous leur coût complet sur la période — corrigez le prix ou le coût avant la prochaine vente.
        </p>
      )}
      <Panneau titre="Marge par produit (ventes facturées)">
        {!rapport.produits.length && <Vide texte="Aucune ligne facturée pour le moment : émettez des factures pour voir vos marges réelles." />}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead><tr className="text-xs uppercase tracking-wide text-slate-500">
              <th className="py-2 pr-3">Produit</th><th className="py-2 pr-3">Vendues</th><th className="py-2 pr-3">Revenu</th><th className="py-2 pr-3">Coût des ventes</th><th className="py-2 pr-3">Marge</th><th className="py-2">Taux</th>
            </tr></thead>
            <tbody className="divide-y divide-white/[0.06]">
              {[...rapport.produits].sort((a, b) => (a.marge ?? -Infinity) - (b.marge ?? -Infinity)).map((p) => (
                <tr key={p.productId} className={p.venteAPerte ? 'text-rose-200' : 'text-slate-300'}>
                  <td className="py-2 pr-3 font-medium text-white">{p.nom} <span className="text-xs font-normal text-slate-500">{p.sku}</span></td>
                  <td className="py-2 pr-3">{p.quantiteVendue}</td>
                  <td className="py-2 pr-3">{formatMontant(p.revenu, deviseChoisie)}</td>
                  <td className="py-2 pr-3">{formatMontant(p.cout, deviseChoisie)}</td>
                  <td className="py-2 pr-3 font-semibold">{formatMontant(p.marge, deviseChoisie)}{p.marge === null ? ' (coût inconnu)' : ''}</td>
                  <td className="py-2 font-semibold">{p.tauxMarge !== null ? `${p.tauxMarge} %` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panneau>
      <Panneau titre="Fuites détectées" className="mt-5">
        {!fuites.length && <Vide texte="Aucune fuite détectée sur vos données : pas de vente à perte, pas de produit vendu sans coût, pas de dépense récurrente en double apparente." />}
        <ul className="divide-y divide-white/[0.06]">
          {fuites.map((f, i) => (
            <li key={`${f.type}-${i}`} className="flex flex-wrap items-center gap-2 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-white">{f.label}</span>
                <span className="block text-xs text-slate-400">{f.detail}</span>
              </span>
              <BadgeStatut
                texte={f.montant === null ? 'Non chiffrée' : formatMontant(f.montant, deviseChoisie)}
                ton={f.montant !== null && f.montant < 0 ? 'rose' : 'amber'}
              />
            </li>
          ))}
        </ul>
      </Panneau>
      {produitsSansCout.length > 0 && (
        <Panneau titre="Complétez les coûts pour débloquer la marge" className="mt-5">
          <ul className="divide-y divide-white/[0.06]">
            {produitsSansCout.slice(0, 15).map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2 py-2.5">
                <span className="min-w-40 flex-1 text-sm font-medium text-white">{p.name}</span>
                <input className={cn(inputCls, 'min-w-48 flex-1 sm:w-44 sm:flex-none')} inputMode="decimal" placeholder={`Coût unitaire (${deviseChoisie})`}
                  value={couts[p.id] ?? ''} onChange={(e) => setCouts({ ...couts, [p.id]: e.target.value })} aria-label={`Coût de ${p.name}`} />
                <button type="button" className={btnGhost} onClick={() => void saisirCout(p.id)}>Enregistrer</button>
              </li>
            ))}
          </ul>
        </Panneau>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 9. Dossier finançable                                              */
/* ------------------------------------------------------------------ */

export function DossierPage({ bg }: { bg: BGCharge }) {
  const devises = useMemo(() => [...new Set(bg.invoices.map((f) => f.currency).filter(Boolean))], [bg.invoices]);
  const [devise, setDevise] = useState('');
  const deviseChoisie = devises.includes(devise) ? devise : devises[0] ?? 'XOF';
  const stats = useMemo(() => {
    const factures = bg.invoices.filter((f) => f.status !== 'brouillon' && f.status !== 'annulee' && f.currency.toUpperCase() === deviseChoisie.toUpperCase());
    const ca = factures.reduce((s, f) => s + f.lines.reduce((x, l) => x + l.quantity * l.unitPrice * (1 - l.discountPct / 100), 0), 0);
    const encaisse = bg.payments.filter((p) => !p.cancelled).reduce((s, p) => s + p.amount, 0);
    const mois = new Set(bg.payments.filter((p) => !p.cancelled && p.paidAt).map((p) => p.paidAt.slice(0, 7)));
    const toutesDates = [...factures.map((f) => f.issuedAt), ...bg.payments.map((p) => p.paidAt)].filter(Boolean).sort();
    const debut = toutesDates[0] ? toutesDates[0].slice(0, 10) : null;
    const fin = toutesDates.length ? toutesDates[toutesDates.length - 1].slice(0, 10) : null;
    const moisActivite = debut && fin
      ? (new Date(`${fin}T00:00:00Z`).getUTCFullYear() - new Date(`${debut}T00:00:00Z`).getUTCFullYear()) * 12
        + (new Date(`${fin}T00:00:00Z`).getUTCMonth() - new Date(`${debut}T00:00:00Z`).getUTCMonth()) + 1
      : 0;
    return { ca: Math.round(ca), encaisse: Math.round(encaisse), moisAvecEncaissements: mois.size, moisActivite, debut, fin, nbFactures: factures.length };
  }, [bg.invoices, bg.payments, deviseChoisie]);
  const regularite = stats.moisActivite > 0 ? Math.round((stats.moisAvecEncaissements / stats.moisActivite) * 100) : null;

  const briefStudio = {
    titre: 'Dossier finançable',
    resume: `Activité ${stats.debut ?? '—'} → ${stats.fin ?? '—'} : ${bg.invoices.length} factures, ${formatMontant(stats.ca, deviseChoisie)} de chiffre d'affaires, ${stats.moisAvecEncaissements} mois d'encaissements réguliers.`,
    points: [
      `Chiffre d'affaires : ${formatMontant(stats.ca, deviseChoisie)}`,
      `Encaissements tracés : ${formatMontant(stats.encaisse, deviseChoisie)}`,
      `Régularité des encaissements : ${regularite !== null ? `${regularite} % des mois` : '—'}`,
    ],
  };

  return (
    <div>
      <EntetePage
        titre="Dossier finançable"
        sousTitre="Le dossier que le prêteur peut lire, assemblé depuis vos données réelles. Plus votre historique est propre, plus il est crédible."
        action={<button type="button" className={btnCyan} onClick={() => window.print()}><Printer size={15} /> Imprimer / PDF</button>}
      aide={<>
          Ce dossier assemble uniquement vos données enregistrées (chiffre d’affaires tracé, encaissements tracés, mois d’activité).
          Imprimez-le ou exportez-le en PDF pour le prêteur : plus votre historique est complet, plus il est crédible.
        </>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Chiffre d'affaires tracé" valeur={formatMontant(stats.ca, deviseChoisie)} sous={`${stats.nbFactures} facture(s)`} />
        <Stat label="Encaissements tracés" valeur={formatMontant(stats.encaisse, deviseChoisie)} />
        <Stat label="Mois d'activité" valeur={stats.moisActivite || '—'} sous={stats.debut ? `depuis ${dateFr(stats.debut)}` : 'aucune donnée'} />
        <Stat label="Régularité d'encaissement" valeur={regularite !== null ? `${regularite} %` : '—'} sous={`${stats.moisAvecEncaissements} mois avec encaissements`} />
      </div>
      {deviseChoisie && devises.length > 1 && (
        <div className="mb-4"><select className={cn(inputCls, 'w-32')} value={deviseChoisie} onChange={(e) => setDevise(e.target.value)} aria-label="Devise du dossier">
          {devises.map((d) => <option key={d} value={d}>{d}</option>)}
        </select></div>
      )}
      <Panneau className="print:border-slate-300 print:bg-white print:text-slate-900">
        <div id="dossier-financable" className="space-y-4 text-slate-200 print:text-slate-900">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-bold"><FileText size={18} className="text-cyan-300 print:text-cyan-700" /> Dossier de financement — synthèse d'activité</h2>
              <p className="mt-1 text-xs text-slate-500">Généré le {dateFr(todayIso())} depuis Business Grow, à partir des enregistrements de l'entreprise.</p>
            </div>
            <BadgeStatut texte={deviseChoisie} ton="cyan" />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-white/10 p-3 print:border-slate-300">
              <p className="text-[11px] uppercase tracking-wide opacity-70">Chiffre d'affaires</p>
              <p className="text-xl font-bold">{formatMontant(stats.ca, deviseChoisie)}</p>
              <p className="text-xs opacity-70">{stats.nbFactures} factures émises</p>
            </div>
            <div className="rounded-xl border border-white/10 p-3 print:border-slate-300">
              <p className="text-[11px] uppercase tracking-wide opacity-70">Encaissements</p>
              <p className="text-xl font-bold">{formatMontant(stats.encaisse, deviseChoisie)}</p>
              <p className="text-xs opacity-70">{bg.payments.filter((p) => !p.cancelled).length} paiements tracés</p>
            </div>
            <div className="rounded-xl border border-white/10 p-3 print:border-slate-300">
              <p className="text-[11px] uppercase tracking-wide opacity-70">Régularité</p>
              <p className="text-xl font-bold">{regularite !== null ? `${regularite} %` : '—'}</p>
              <p className="text-xs opacity-70">{stats.moisAvecEncaissements} mois encaissés sur {stats.moisActivite || '—'}</p>
            </div>
          </div>
          <p className="text-sm leading-relaxed opacity-80">
            Période couverte : {stats.debut ? dateFr(stats.debut) : '—'} → {stats.fin ? dateFr(stats.fin) : '—'}.
            Clients actifs : {bg.contacts.filter((c) => c.type === 'client').length}.
            Créances en retard non soldées : {bg.receivables.filter((r) => r.dueDate && r.dueDate < todayIso() && !['payee', 'annulee'].includes(r.status)).length}.
            Ce dossier est une synthèse automatisée des données saisies dans Business Grow ; il ne vaut pas attestation comptable.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <StudioHandoffLink rawBrief={briefStudio} testId="dossier-studio-handoff">Préparer une présentation pour le prêteur (Studio)</StudioHandoffLink>
          </div>
        </div>
      </Panneau>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 3. Caisse sous contrôle                                            */
/* ------------------------------------------------------------------ */

export function CaissePage({ bg }: { bg: BGCharge }) {
  const form = useForm();
  const [employe, setEmploye] = useState(''); const [attendu, setAttendu] = useState(''); const [declare, setDeclare] = useState('');
  const [devise, setDevise] = useState('XOF'); const [note, setNote] = useState('');
  const [pieces, setPieces] = useState<string[]>([]);
  const parAuteur = useMemo(() => {
    const map = new Map<string, { auteur: string; nombre: number; montant: number }>();
    for (const p of bg.payments.filter((x) => !x.cancelled)) {
      const auteur = p.author || 'Non attribué';
      const actuel = map.get(auteur) ?? { auteur, nombre: 0, montant: 0 };
      actuel.nombre += 1; actuel.montant += p.amount;
      map.set(auteur, actuel);
    }
    return [...map.values()].sort((a, b) => b.montant - a.montant);
  }, [bg.payments]);

  const changerPiecesCloture = async (id: string, ids: string[]) => {
    const c = bg.clotures.find((x) => x.id === id);
    if (!c) return;
    await form.lancer(async () => { await bg.stores.clotures.update(id, { ...c, piecesJointes: ids }); }, 'Pièces jointes mises à jour.');
  };

  const supprimerCloture = async (id: string, ids: string[]) => {
    await bg.stores.clotures.remove(id);
    await supprimerFichiers(ids);
  };

  const cloturer = async (e: FormEvent) => {
    e.preventDefault();
    await form.lancer(async () => {
      await bg.stores.clotures.create({
        date: todayIso(), employe: employe.trim(),
        attendu: attendu ? Number(attendu.replace(',', '.')) : null,
        declare: declare ? Number(declare.replace(',', '.')) : null,
        devise: devise.toUpperCase(), note: note.trim(), creeLe: new Date().toISOString(),
        piecesJointes: pieces,
      });
      setAttendu(''); setDeclare(''); setNote(''); setPieces([]);
    }, 'Clôture du jour enregistrée.');
  };

  return (
    <div>
      <EntetePage titre="Caisse sous contrôle" sousTitre="Chaque clôture est attribuée à un employé, chaque écart est écrit noir sur blanc. Les gestes enregistrés sont traçables ; un écart sans geste enregistré est dit inexpliqué — jamais déguisé." aide={<>
          Chaque ouverture et clôture de caisse est attribuée à un employé et horodatée. L’écart entre espèces attendues et espèces comptées est écrit noir sur blanc.
          S’il n’existe aucun geste enregistré pour l’expliquer, l’écart est dit « inexpliqué » — jamais maquillé.
        </>} />
      <Bandeaux erreur={form.erreur} ok={form.ok} />
      <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
        <Panneau titre="Clôture du soir">
          <form onSubmit={cloturer} className="space-y-3">
          <SectionFormulaire titre="Le comptage" description="Qui clôture la caisse, et que contient-elle réellement par rapport au théorique ?">
            <Champ label="Employé de caisse" requis><input className={inputCls} value={employe} onChange={(e) => setEmploye(e.target.value)} required placeholder="Nom de la personne qui encaisse" /></Champ>
            <div className="grid gap-2 sm:grid-cols-2">
              <Champ label="Attendu (théorique)" aide="Total attendu en caisse d’après les ventes et encaissements du jour."><input className={inputCls} inputMode="decimal" value={attendu} onChange={(e) => setAttendu(e.target.value)} placeholder="0" /></Champ>
              <Champ label="Déclaré (compté)" aide="Montant réellement compté dans la caisse ce soir."><input className={inputCls} inputMode="decimal" value={declare} onChange={(e) => setDeclare(e.target.value)} placeholder="0" /></Champ>
            </div>
            <Champ label="Devise"><input className={inputCls} value={devise} onChange={(e) => setDevise(e.target.value.toUpperCase())} /></Champ>
            </SectionFormulaire>
            <SectionFormulaire titre="Justification" description="Expliquez tout écart entre attendu et déclaré, et joignez la photo du comptage.">
            <Champ label="Note"><ZoneTexte className={inputCls} minRows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Écart expliqué, incident…" /></Champ>
            <PiecesJointes workspaceId={bg.workspaceId} ids={pieces} onChange={setPieces} libelle="Photo du comptage / bordereau" />
            </SectionFormulaire>
            <button type="submit" className={btnCyan}><Lock size={15} /> Enregistrer la clôture</button>
          </form>
        </Panneau>
        <div className="space-y-5">
          <Panneau titre="Clôtures récentes">
            {!bg.clotures.length && <Vide texte="Aucune clôture enregistrée. La première clôture du soir crée votre historique de contrôle." />}
            <ul className="divide-y divide-white/[0.06]">
              {[...bg.clotures].reverse().slice(0, 15).map((c) => {
                const ecart = ecartCloture(c);
                return (
                  <li key={c.id} className="py-2.5 text-sm">
                    <div className="flex flex-wrap items-center gap-3">
                      <ShieldCheck size={16} className="text-cyan-300" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold text-white">{c.employe || '—'} · {dateFr(c.date)}</span>
                        <span className="text-xs text-slate-500">Attendu {formatMontant(c.attendu, c.devise)} · Déclaré {formatMontant(c.declare, c.devise)}{c.note ? ` · ${c.note}` : ''}</span>
                      </span>
                      {ecart === null ? <BadgeStatut texte="Écart non mesurable" ton="neutre" />
                        : ecart === 0 ? <BadgeStatut texte="Conforme" ton="emerald" />
                        : <BadgeStatut texte={`Écart ${formatMontant(ecart, c.devise)}`} ton="rose" />}
                      <BoutonSupprimer onSupprimer={() => supprimerCloture(c.id, c.piecesJointes)} confirmation="Supprimer cette clôture et ses pièces jointes ?" />
                    </div>
                    <div className="mt-2">
                      <PiecesJointes
                        workspaceId={bg.workspaceId} ids={c.piecesJointes}
                        onChange={(ids) => void changerPiecesCloture(c.id, ids)}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </Panneau>
          <Panneau titre="Encaissements par auteur (paiements enregistrés)">
            {!parAuteur.length && <Vide texte="Aucun paiement enregistré pour l'instant." />}
            <ul className="divide-y divide-white/[0.06]">
              {parAuteur.map((a) => (
                <li key={a.auteur} className="flex items-center gap-3 py-2.5 text-sm">
                  <span className="flex-1 font-medium text-white">{a.auteur}</span>
                  <span className="text-slate-400">{a.nombre} paiement(s)</span>
                  <span className="font-bold text-cyan-200">{formatMontant(Math.round(a.montant))}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-slate-500">L'attribution vient du champ « auteur » saisi à l'enregistrement du paiement. Pour un contrôle complet par employé, chaque caissier doit saisir ses encaissements sous son nom.</p>
          </Panneau>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 4. Coffre-fort de preuves                                          */
/* ------------------------------------------------------------------ */

const PREUVE_TYPES = [
  { value: 'paiement', label: 'Paiement reçu' },
  { value: 'livraison', label: 'Livraison effectuée' },
  { value: 'remise', label: 'Remise en main propre' },
  { value: 'document', label: 'Document / autre' },
] as const;

export function PreuvesPage({ bg }: { bg: BGCharge }) {
  const form = useForm();
  const [type, setType] = useState<string>('paiement'); const [reference, setReference] = useState('');
  const [montant, setMontant] = useState(''); const [devise, setDevise] = useState('XOF');
  const [expediteur, setExpediteur] = useState(''); const [destinataire, setDestinataire] = useState('');
  const [description, setDescription] = useState(''); const [datePreuve, setDatePreuve] = useState(todayIso());
  const [pieces, setPieces] = useState<string[]>([]);
  const [recherche, setRecherche] = useState('');
  const liste = useMemo(() => {
    const q = recherche.trim().toLowerCase();
    return [...bg.preuves].reverse().filter((p) => !q || `${p.reference} ${p.expediteur} ${p.destinataire} ${p.description}`.toLowerCase().includes(q));
  }, [bg.preuves, recherche]);

  const changerPiecesPreuve = async (id: string, ids: string[]) => {
    const p = bg.preuves.find((x) => x.id === id);
    if (!p) return;
    await form.lancer(async () => { await bg.stores.preuves.update(id, { ...p, piecesJointes: ids }); }, 'Pièces jointes mises à jour.');
  };

  const supprimerPreuve = async (id: string, ids: string[]) => {
    await bg.stores.preuves.remove(id);
    await supprimerFichiers(ids);
  };

  const ajouter = async (e: FormEvent) => {
    e.preventDefault();
    await form.lancer(async () => {
      await bg.stores.preuves.create({
        type: type as never, reference: reference.trim(),
        montant: montant ? Number(montant.replace(',', '.')) : null, devise: devise.toUpperCase(),
        expediteur: expediteur.trim(), destinataire: destinataire.trim(), description: description.trim(),
        datePreuve, creeLe: new Date().toISOString(), piecesJointes: pieces,
      });
      setReference(''); setMontant(''); setDescription(''); setPieces([]);
    }, 'Preuve archivée dans le coffre-fort.');
  };

  return (
    <div>
      <EntetePage titre="Coffre-fort de preuves" sousTitre="Référence, montant, expéditeur, destinataire : chaque remise et chaque encaissement laisse une trace retrouvable. La concordance des champs saisis est contrôlée ; aucune vérification bancaire opérateur n'est prétendue." aide={<>
          Retrouvez chaque remise et chaque encaissement par sa référence, son montant, son expéditeur et son destinataire, avec les pièces jointes associées.
          Le contrôle vérifie la concordance des champs que vous avez saisis — il ne prétend pas à une vérification bancaire opérateur.
        </>} />
      <Bandeaux erreur={form.erreur} ok={form.ok} />
      <div className="grid gap-5 lg:grid-cols-[380px_1fr]">
        <Panneau titre="Archiver une preuve">
          <form onSubmit={ajouter} className="space-y-3">
            <SectionFormulaire titre="La preuve" description="De quel justificatif s’agit-il, et quel montant atteste-t-il ?">
            <Champ label="Type">
              <select className={inputCls} value={type} onChange={(e) => setType(e.target.value)}>
                {PREUVE_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </Champ>
            <Champ label="Référence (n° de transaction, reçu…)"><input className={inputCls} value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Ex. OM-2026-…, n° de reçu" /></Champ>
            <div className="grid gap-2 sm:grid-cols-[1fr_120px]">
              <Champ label="Montant" aide="Montant attesté par la preuve ; laissez 0 si elle ne concerne pas un paiement."><input className={inputCls} inputMode="decimal" value={montant} onChange={(e) => setMontant(e.target.value)} placeholder="0" /></Champ>
              <Champ label="Devise"><input className={inputCls} value={devise} onChange={(e) => setDevise(e.target.value.toUpperCase())} /></Champ>
            </div>
            </SectionFormulaire>
            <SectionFormulaire titre="Qui a payé, qui a reçu" description="Traçabilité de l’argent : expéditeur, destinataire et contexte.">
            <Champ label="Expéditeur (qui a payé / remis)"><input className={inputCls} value={expediteur} onChange={(e) => setExpediteur(e.target.value)} /></Champ>
            <Champ label="Destinataire (qui a reçu)"><input className={inputCls} value={destinataire} onChange={(e) => setDestinataire(e.target.value)} /></Champ>
            <Champ label="Date"><input type="date" className={inputCls} value={datePreuve} onChange={(e) => setDatePreuve(e.target.value)} /></Champ>
            <Champ label="Description"><ZoneTexte className={inputCls} minRows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Contexte, commande concernée…" /></Champ>
            <PiecesJointes workspaceId={bg.workspaceId} ids={pieces} onChange={setPieces} libelle="Reçu / photo du justificatif" />
            </SectionFormulaire>
            <button type="submit" className={btnCyan}><Lock size={15} /> Archiver la preuve</button>
          </form>
        </Panneau>
        <Panneau titre="Preuves archivées">
          <input className={cn(inputCls, 'mb-3')} value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Rechercher une référence, un nom…" />
          {!liste.length && <Vide texte="Aucune preuve archivée. Photographiez chaque reçu et notez sa référence ici." />}
          <ul className="divide-y divide-white/[0.06]">
            {liste.slice(0, 40).map((p) => {
              const c = concordancePreuve(p);
              return (
                <li key={p.id} className="py-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <ShieldCheck size={17} className={c.niveau === 'complete' ? 'text-emerald-300' : 'text-amber-300'} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-white">
                        {PREUVE_TYPES.find((t) => t.value === p.type)?.label ?? p.type}
                        {p.montant !== null && <span className="ml-2 text-cyan-200">{formatMontant(p.montant, p.devise)}</span>}
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        Réf. {p.reference || '—'} · {p.expediteur || '?'} → {p.destinataire || '?'} · {dateFr(p.datePreuve)}
                        {p.description ? ` · ${p.description}` : ''}
                      </p>
                    </div>
                    <BadgeStatut
                      texte={c.niveau === 'complete' ? 'Concordance complète' : `Manque : ${c.manquants.join(', ')}`}
                      ton={c.niveau === 'complete' ? 'emerald' : 'amber'} />
                    <BoutonSupprimer onSupprimer={() => supprimerPreuve(p.id, p.piecesJointes)} confirmation="Supprimer cette preuve et ses fichiers ?" />
                  </div>
                  <div className="mt-2">
                    <PiecesJointes
                      workspaceId={bg.workspaceId} ids={p.piecesJointes}
                      onChange={(ids) => void changerPiecesPreuve(p.id, ids)}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-xs text-slate-500">« Concordance vérifiée » signifie que référence, montant, expéditeur et destinataire saisis se recoupent dans le dossier. Seuls les contrats marchands directs avec chaque opérateur permettraient une vérification bancaire en temps réel.</p>
        </Panneau>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Dossiers de litige — contestation client                            */
/* ------------------------------------------------------------------ */

/**
 * Sources réelles d'un dossier, lues dans les collections déjà chargées.
 * `commande` vaut toujours `null` : une créance n'est pas rattachée à une
 * commande dans les données actuelles — on ne fabrique pas le lien.
 */
function sourcesPourDossier(bg: BGCharge, dossier: DossierLitige): SourcePreuves {
  const rec = bg.receivables.find((r) => r.id === dossier.dispute.receivableId) ?? null;
  const deviseDefaut = bg.invoices[0]?.currency || 'XOF';
  return {
    creance: rec ? {
      reference: rec.reference,
      montantInitial: rec.initialAmount,
      devise: dossier.devise ?? deviseDefaut,
      dueDate: rec.dueDate,
      conditions: rec.terms,
    } : null,
    relances: (bg.reminders ?? []).filter((r) => r.receivableId === dossier.dispute.receivableId).length,
    paiements: bg.payments.filter((p) => p.receivableId === dossier.dispute.receivableId && !p.cancelled).length,
    commande: null,
    echanges: bg.activities.filter((a) => a.contactId === dossier.dispute.contactId).length,
  };
}

const TON_STATUT_LITIGE: Record<DisputeStatus, 'amber' | 'cyan' | 'emerald' | 'rose'> = {
  ouvert: 'amber', en_cours: 'cyan', resolu: 'emerald', annule: 'rose',
};
const LABEL_STATUT_LITIGE: Record<DisputeStatus, string> = Object.fromEntries(
  DISPUTE_STATUSES.map((s) => [s.value, s.label]),
) as Record<DisputeStatus, string>;

export function LitigesPage({ bg }: { bg: BGCharge }) {
  const form = useForm();
  const aujourdhui = todayIso();
  const deviseDefaut = bg.invoices[0]?.currency || 'XOF';
  const [selectionne, setSelectionne] = useState<string | null>(null);
  const [montant, setMontant] = useState('');
  const [devise, setDevise] = useState('');
  const [echeance, setEcheance] = useState('');
  const [statut, setStatut] = useState<DisputeStatus>('ouvert');
  const [creanceId, setCreanceId] = useState('');
  const [motif, setMotif] = useState('');
  const [descriptionLitige, setDescriptionLitige] = useState('');
  const [montantNouveau, setMontantNouveau] = useState('');
  const [echeanceNouvelle, setEcheanceNouvelle] = useState('');

  const dossiers = useMemo<DossierLitige[]>(() => {
    const brut = new Map((bg.storesCommuns.disputes?.records ?? []).map((r) => [r.id, r.data]));
    return (bg.disputes ?? []).map((d) => dossierFrom(d, brut.get(d.id) ?? {}, aujourdhui));
  }, [bg.storesCommuns.disputes.records, bg.disputes, aujourdhui]);

  const aTraiter = useMemo(() => dossiersAQctiver(dossiers), [dossiers]);
  const dossier = dossiers.find((d) => d.dispute.id === selectionne) ?? aTraiter[0] ?? dossiers[0];

  useEffect(() => {
    if (!dossier) return;
    setMontant(dossier.montant === null ? '' : String(dossier.montant));
    setDevise(dossier.devise ?? '');
    setEcheance(dossier.echeance);
    setStatut(dossier.dispute.status);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dossier?.dispute.id]);

  const preuves = useMemo(
    () => (dossier ? inventorierPreuves(sourcesPourDossier(bg, dossier)) : []),
    [bg, dossier],
  );
  const brouillon = useMemo(
    () => (dossier ? brouillonReponse(dossier, preuves) : null),
    [dossier, preuves],
  );
  const manquantesTotal = useMemo(
    () => dossiers
      .filter((d) => d.dispute.status === 'ouvert' || d.dispute.status === 'en_cours')
      .reduce((somme, d) => somme + preuvesManquantes(inventorierPreuves(sourcesPourDossier(bg, d))).length, 0),
    [bg, dossiers],
  );
  const depassees = dossiers.filter(
    (d) => (d.dispute.status === 'ouvert' || d.dispute.status === 'en_cours') && alerteEcheance(d).niveau === 'depassee',
  ).length;

  const enregistrer = async () => {
    if (!dossier) return;
    await form.lancer(async () => {
      const m = montant.trim() === '' ? null : Number(montant.replace(',', '.'));
      if (m !== null && (!Number.isFinite(m) || m < 0)) throw new Error('Montant contesté invalide : saisissez un nombre positif ou laissez le champ vide.');
      const dev = devise.trim().toUpperCase().slice(0, 8);
      await bg.storesCommuns.disputes.update(dossier.dispute.id, dossierToData({
        ...dossier,
        montant: m,
        devise: dev || null,
        echeance: /^\d{4}-\d{2}-\d{2}$/.test(echeance) ? echeance : '',
        dispute: { ...dossier.dispute, status: statut },
      }));
    }, 'Dossier mis à jour.');
  };

  const copierBrouillon = async () => {
    if (!brouillon) return;
    await form.lancer(async () => {
      try {
        await navigator.clipboard.writeText(brouillon.corps);
      } catch {
        throw new Error('Copie impossible dans ce navigateur : sélectionnez le texte du brouillon et copiez-le manuellement.');
      }
    }, 'Brouillon copié — relisez-le attentivement avant envoi : aucun envoi automatique n’existe.');
  };

  const supprimerDossier = async () => {
    if (!dossier) return;
    const id = dossier.dispute.id;
    await form.lancer(async () => {
      await bg.storesCommuns.disputes.remove(id);
      setSelectionne(null);
    }, 'Dossier de litige supprimé.');
  };

  const creerDossier = async (e: FormEvent) => {
    e.preventDefault();
    await form.lancer(async () => {
      const rec = bg.receivables.find((r) => r.id === creanceId);
      if (!rec) throw new Error('Choisissez d’abord la créance contestée.');
      if (!motif.trim()) throw new Error('Indiquez le motif de la contestation tel que le client l’a exprimé.');
      const m = montantNouveau.trim() === '' ? null : Number(montantNouveau.replace(',', '.'));
      if (m !== null && (!Number.isFinite(m) || m < 0)) throw new Error('Montant contesté invalide : nombre positif ou champ vide.');
      const dispute: ReceivableDispute = {
        id: '', receivableId: rec.id, contactId: rec.contactId,
        reason: motif.trim(), description: descriptionLitige.trim(),
        openedAt: aujourdhui, owner: '', status: 'ouvert', resolution: '',
        createdAt: aujourdhui,
      };
      const nouveau = dossierFrom(dispute, {
        montant: m, devise: deviseDefaut,
        echeance: /^\d{4}-\d{2}-\d{2}$/.test(echeanceNouvelle) ? echeanceNouvelle : '',
      }, aujourdhui);
      const recordId = await bg.storesCommuns.disputes.create(dossierToData(nouveau));
      setSelectionne(recordId);
      setMotif(''); setDescriptionLitige(''); setMontantNouveau(''); setEcheanceNouvelle(''); setCreanceId('');
    }, 'Dossier de litige créé — vérifiez les preuves manquantes ci-dessous.');
  };

  const alerteTon = (niveau: string): 'rose' | 'amber' | 'cyan' =>
    (niveau === 'depassee' ? 'rose' : niveau === 'aujourdhui' || niveau === 'proche' ? 'amber' : 'cyan');

  return (
    <div>
      <EntetePage
        titre="Dossiers de litige"
        sousTitre="Contestation client : montant contesté, échéance suivie, preuves réellement présentes dans vos données et brouillon de réponse à relire. Aucun envoi automatique, aucune évaluation de vos chances, aucun conseil juridique."
      aide={<>
          Chaque dossier suit le montant contesté, son échéance et les pièces que vous y avez réellement jointes.
          Le brouillon de réponse est à relire et à adapter : aucun envoi automatique, aucune évaluation de vos chances, aucun conseil juridique.
        </>} />
      <Bandeaux erreur={form.erreur} ok={form.ok} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Dossiers ouverts" valeur={dossiers.filter((d) => d.dispute.status === 'ouvert' || d.dispute.status === 'en_cours').length} />
        <Stat label="Échéances dépassées" valeur={depassees} sous="à traiter en premier" />
        <Stat label="Preuves manquantes" valeur={manquantesTotal} sous="sur les dossiers ouverts" />
        <Stat label="Tous les dossiers" valeur={dossiers.length} />
      </div>

      {!dossiers.length && (
        <Panneau titre="Aucun dossier pour le moment" className="mb-5">
          <Vide texte="Aucune contestation n’est enregistrée. Ouvrez un dossier ci-dessous dès qu’un client conteste une créance : les preuves présentes dans vos données seront inventoriées honnêtement, les absentes signalées." />
        </Panneau>
      )}

      {aTraiter.length > 0 && (
        <Panneau titre="À traiter" className="mb-5">
          <ul className="divide-y divide-white/[0.06]">
            {aTraiter.map((d) => {
              const alerte = alerteEcheance(d);
              const rec = bg.receivables.find((r) => r.id === d.dispute.receivableId);
              return (
                <li key={d.dispute.id}>
                  <button type="button" onClick={() => setSelectionne(d.dispute.id)}
                    className={cn('flex w-full flex-wrap items-center gap-2 py-2.5 text-left text-sm', dossier?.dispute.id === d.dispute.id && 'text-cyan-200')}>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-white">{d.dispute.reason || 'Contestation'} — {nomContact(bg.contacts, d.dispute.contactId)}{rec ? ` · créance ${rec.reference}` : ''}</span>
                      <span className="block text-xs text-slate-400">
                        {d.montant !== null ? `Contesté : ${formatMontant(d.montant, d.devise ?? deviseDefaut)} · ` : ''}
                        {alerte.label}
                      </span>
                    </span>
                    <BadgeStatut texte={alerte.label} ton={alerteTon(alerte.niveau)} />
                  </button>
                </li>
              );
            })}
          </ul>
        </Panneau>
      )}

      {dossier && (
        <>
          <div className="grid gap-5 lg:grid-cols-2">
            <Panneau titre="Dossier">
              <div className="space-y-3 text-sm">
                <p className="text-slate-300">
                  <span className="font-medium text-white">{dossier.dispute.reason || 'Contestation sans motif précisé'}</span>
                  {' · '}{nomContact(bg.contacts, dossier.dispute.contactId)}
                  {dossier.dispute.description ? <span className="block text-slate-400">{dossier.dispute.description}</span> : null}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <BadgeStatut texte={LABEL_STATUT_LITIGE[dossier.dispute.status]} ton={TON_STATUT_LITIGE[dossier.dispute.status]} />
                  <BadgeStatut texte={alerteEcheance(dossier).label} ton={alerteTon(alerteEcheance(dossier).niveau)} />
                  <BoutonSupprimer onSupprimer={() => supprimerDossier()} confirmation="Supprimer définitivement ce dossier de litige ?" />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Champ label="Montant contesté (vide = inconnu)">
                    <input className={inputCls} inputMode="decimal" value={montant} onChange={(e) => setMontant(e.target.value)} placeholder="Ex. 150000" />
                  </Champ>
                  <Champ label="Devise">
                    <input className={inputCls} value={devise} onChange={(e) => setDevise(e.target.value)} placeholder={deviseDefaut} maxLength={8} />
                  </Champ>
                  <Champ label="Échéance à surveiller">
                    <input type="date" className={inputCls} value={echeance} onChange={(e) => setEcheance(e.target.value)} />
                  </Champ>
                  <Champ label="Statut">
                    <select className={inputCls} value={statut} onChange={(e) => setStatut(e.target.value as DisputeStatus)}>
                      {DISPUTE_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                    </select>
                  </Champ>
                </div>
                <button type="button" className={btnCyan} onClick={() => void enregistrer()}>Enregistrer le dossier</button>
                <p className="text-xs text-slate-500">L’échéance est un rappel calculé depuis la date saisie — jamais un conseil juridique ni une promesse de résultat.</p>
              </div>
            </Panneau>

            <Panneau titre="Preuves réellement présentes">
              <ul className="divide-y divide-white/[0.06] text-sm">
                {preuves.map((p) => (
                  <li key={p.type} className="flex flex-wrap items-center gap-2 py-2">
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-white">{p.label}</span>
                      <span className="block text-xs text-slate-400">
                        {p.disponible ? p.detail : 'Absente de vos données'} · source : {p.source}
                      </span>
                    </span>
                    <BadgeStatut texte={p.disponible ? 'Disponible' : 'Manquante'} ton={p.disponible ? 'emerald' : 'amber'} />
                  </li>
                ))}
              </ul>
              {preuvesManquantes(preuves).length > 0 && (
                <p className="mt-3 text-xs text-slate-500">
                  {preuvesManquantes(preuves).length} élément(s) manquant(s) : réclamez-les au client ou saisissez-les dans les écrans indiqués — ils ne seront jamais fabriqués.
                </p>
              )}
            </Panneau>
          </div>

          {brouillon && (
            <Panneau titre="Brouillon de réponse (à relire avant envoi)" className="mt-5">
              <p className="mb-2 text-sm font-medium text-white">{brouillon.objet}</p>
              <pre className="whitespace-pre-wrap rounded-xl border border-white/[0.06] bg-black/30 p-4 text-sm leading-relaxed text-slate-200">{brouillon.corps}</pre>
              <ul className="mt-3 space-y-1 text-xs text-slate-500">
                {brouillon.avertissements.map((a) => <li key={a}>• {a}</li>)}
              </ul>
              <button type="button" className={`${btnGhost} mt-3`} onClick={() => void copierBrouillon()}>
                <Copy size={14} /> Copier le brouillon
              </button>
            </Panneau>
          )}
        </>
      )}

      <Panneau titre="Tous les dossiers" className="mt-5">
        {!dossiers.length && <Vide texte="Aucun dossier enregistré." />}
        <ul className="divide-y divide-white/[0.06] text-sm">
          {dossiers.map((d) => {
            const rec = bg.receivables.find((r) => r.id === d.dispute.receivableId);
            return (
              <li key={d.dispute.id}>
                <button type="button" onClick={() => setSelectionne(d.dispute.id)}
                  className={cn('flex w-full flex-wrap items-center gap-2 py-2.5 text-left', dossier?.dispute.id === d.dispute.id && 'text-cyan-200')}>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-white">{d.dispute.reason || 'Contestation'} — {nomContact(bg.contacts, d.dispute.contactId)}</span>
                    <span className="block text-xs text-slate-400">
                      {rec ? `Créance ${rec.reference}` : 'Créance introuvable'} · ouvert le {dateFr(d.dispute.openedAt)}
                      {d.montant !== null ? ` · contesté ${formatMontant(d.montant, d.devise ?? deviseDefaut)}` : ''}
                    </span>
                  </span>
                  <BadgeStatut texte={LABEL_STATUT_LITIGE[d.dispute.status]} ton={TON_STATUT_LITIGE[d.dispute.status]} />
                </button>
              </li>
            );
          })}
        </ul>
      </Panneau>

      <Panneau titre="Ouvrir un dossier de litige" className="mt-5">
        <form onSubmit={(e) => void creerDossier(e)} className="grid gap-3 sm:grid-cols-2">
        <SectionFormulaire titre="Le dossier" description="Quelle créance est contestée, et pour quel motif exprimé par le client ?">
          <Champ label="Créance contestée">
            <select className={inputCls} value={creanceId} onChange={(e) => setCreanceId(e.target.value)} required>
              <option value="">Choisir une créance…</option>
              {bg.receivables.map((r) => (
                <option key={r.id} value={r.id}>{r.reference} — {nomContact(bg.contacts, r.contactId)}{r.initialAmount !== null ? ` (${formatMontant(r.initialAmount, deviseDefaut)})` : ''}</option>
              ))}
            </select>
          </Champ>
          <Champ label="Motif exprimé par le client">
            <input className={inputCls} value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="Ex. Marchandise non conforme" required />
          </Champ>
          <Champ label="Description (optionnel)" aide="Précisez ce que le client conteste exactement : quantité, qualité, délai…">
            <ZoneTexte className={inputCls} minRows={3} value={descriptionLitige} onChange={(e) => setDescriptionLitige(e.target.value)} placeholder="Ce que le client a précisément contesté…" />
          </Champ>
          </SectionFormulaire>
          <SectionFormulaire titre="Montant et suivi" description="Le montant contesté et l’échéance à surveiller pendant le litige.">
          <div className="grid gap-3 sm:col-span-2 sm:grid-cols-2">
            <Champ label="Montant contesté" aide="Montant que le client conteste ; vide s’il est inconnu.">
              <input className={inputCls} inputMode="decimal" value={montantNouveau} onChange={(e) => setMontantNouveau(e.target.value)} placeholder="Vide si inconnu" />
            </Champ>
            <Champ label="Échéance à surveiller">
              <input type="date" className={inputCls} value={echeanceNouvelle} onChange={(e) => setEcheanceNouvelle(e.target.value)} />
            </Champ>
          </div>
          </SectionFormulaire>
          <div className="sm:col-span-2">
            <button type="submit" className={btnCyan}>Créer le dossier</button>
          </div>
        </form>
      </Panneau>
    </div>
  );
}
