/** Business Grow 2 — Argent : Sentinelle, Accords échelonnés, Prix de revient, Dossier finançable, Caisse, Preuves. */

import { useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, FileText, HandCoins, Lock, Printer, ShieldCheck } from 'lucide-react';
import type { BGCharge } from './data';
import { nomContact } from './data';
import {
  calculerSentinelle, concordancePreuve, ecartCloture, formatMontant, soldeAccord,
  type AccordEchelonne, type EcheanceAccord, type FeatureKey,
} from './model';
import { BadgeStatut, BoutonSupprimer, btnCyan, btnGhost, Champ, dateFr, EntetePage, inputCls, lienWhatsApp, Panneau, Stat, Vide } from './ui';
import { PiecesJointes, supprimerFichiers } from './pieces-jointes';
import { cn } from '../components/ui';
import { computeReceivableView } from '../business/finance/model';
import { etapePour, messageRelanceImpaye } from '../business/finance/relances';
import { lignesFacturees, rapportRentabilite } from '../business/catalog/rentabilite';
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

export function SentinellePage({ bg, aller }: { bg: BGCharge; aller: (f: FeatureKey) => void }) {
  const s = useMemo(() => (bg.prevision && bg.entreePrevision ? calculerSentinelle(bg.prevision, bg.entreePrevision) : null), [bg.prevision, bg.entreePrevision]);
  if (!s) return <Vide texte="Chargement de la trésorerie…" />;
  const ton = s.niveau === 'critique' ? 'text-rose-300' : s.niveau === 'alerte' ? 'text-amber-300' : s.niveau === 'ok' ? 'text-emerald-300' : 'text-slate-300';
  const sortiesConnues = bg.entreePrevision && bg.entreePrevision.depenses.length
    ? Math.round((bg.entreePrevision.depenses.filter((d) => d.date).length / bg.entreePrevision.depenses.length) * 100)
    : null;
  return (
    <div>
      <EntetePage titre="Sentinelle trésorerie" sousTitre="Le chiffre du jour, avant le trou : quand le cash risque de manquer, et les leviers chiffrés pour l'éviter — le moteur de prévision existant, enfin exécutable en un clic." />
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
      <EntetePage titre="Accords échelonnés" sousTitre="Transformez les impayés en flux planifié : échéancier clair, promesses datées, relance à chaque échéance échue." />
      <Bandeaux erreur={form.erreur} ok={form.ok} />
      <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
        <Panneau titre="Nouvel accord">
          <form onSubmit={creer} className="space-y-3">
            <Champ label="Client">
              <select className={inputCls} value={contactId} onChange={(e) => setContactId(e.target.value)} required>
                <option value="">Choisir un client…</option>
                {bg.contacts.map((c) => <option key={c.id} value={c.id}>{contactDisplayName(c)}</option>)}
              </select>
            </Champ>
            <div className="grid grid-cols-[1fr_80px] gap-2">
              <Champ label="Montant total"><input className={inputCls} inputMode="decimal" required value={total} onChange={(e) => setTotal(e.target.value)} placeholder="300 000" /></Champ>
              <Champ label="Devise"><input className={inputCls} value={devise} onChange={(e) => setDevise(e.target.value.toUpperCase())} /></Champ>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Champ label="Nombre d'échéances"><input type="number" min={1} max={24} className={inputCls} value={nombre} onChange={(e) => setNombre(e.target.value)} /></Champ>
              <Champ label="Première échéance"><input type="date" className={inputCls} value={premiere} onChange={(e) => setPremiere(e.target.value)} required /></Champ>
            </div>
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
  const produitsSansCout = bg.products.filter((p) => rapport.produitsSansCout.includes(p.name) || rapport.produitsSansCout.includes(p.id));

  const saisirCout = async (produitId: string) => {
    const produit = bg.products.find((p) => p.id === produitId);
    const valeur = Number((couts[produitId] ?? '').replace(',', '.'));
    if (!produit || !Number.isFinite(valeur) || valeur < 0) return;
    await form.lancer(async () => { await bg.storesCommuns.products.update(produitId, productToData({ ...produit, cost: valeur })); }, `Coût enregistré pour ${produit.name} — la marge est maintenant calculable.`);
  };

  return (
    <div>
      <EntetePage titre="Prix de revient réel" sousTitre="Votre vraie marge, produit par produit — sur les ventes effectivement facturées. Coût inconnu = marge affichée « — », jamais inventée." />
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
      {produitsSansCout.length > 0 && (
        <Panneau titre="Complétez les coûts pour débloquer la marge" className="mt-5">
          <ul className="divide-y divide-white/[0.06]">
            {produitsSansCout.slice(0, 15).map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2 py-2.5">
                <span className="min-w-40 flex-1 text-sm font-medium text-white">{p.name}</span>
                <input className={cn(inputCls, 'w-36')} inputMode="decimal" placeholder={`Coût unitaire (${deviseChoisie})`}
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
      />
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
      <EntetePage titre="Caisse sous contrôle" sousTitre="Chaque clôture est attribuée à un employé, chaque écart est écrit noir sur blanc. Les gestes enregistrés sont traçables ; un écart sans geste enregistré est dit inexpliqué — jamais déguisé." />
      <Bandeaux erreur={form.erreur} ok={form.ok} />
      <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
        <Panneau titre="Clôture du soir">
          <form onSubmit={cloturer} className="space-y-3">
            <Champ label="Employé de caisse"><input className={inputCls} value={employe} onChange={(e) => setEmploye(e.target.value)} required placeholder="Nom de la personne qui encaisse" /></Champ>
            <div className="grid grid-cols-2 gap-2">
              <Champ label="Attendu (théorique)"><input className={inputCls} inputMode="decimal" value={attendu} onChange={(e) => setAttendu(e.target.value)} placeholder="0" /></Champ>
              <Champ label="Déclaré (compté)"><input className={inputCls} inputMode="decimal" value={declare} onChange={(e) => setDeclare(e.target.value)} placeholder="0" /></Champ>
            </div>
            <Champ label="Devise"><input className={inputCls} value={devise} onChange={(e) => setDevise(e.target.value.toUpperCase())} /></Champ>
            <Champ label="Note"><textarea className={inputCls} rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Écart expliqué, incident…" /></Champ>
            <PiecesJointes workspaceId={bg.workspaceId} ids={pieces} onChange={setPieces} libelle="Photo du comptage / bordereau" />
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
      <EntetePage titre="Coffre-fort de preuves" sousTitre="Référence, montant, expéditeur, destinataire : chaque remise et chaque encaissement laisse une trace retrouvable. La concordance des champs saisis est contrôlée ; aucune vérification bancaire opérateur n'est prétendue." />
      <Bandeaux erreur={form.erreur} ok={form.ok} />
      <div className="grid gap-5 lg:grid-cols-[380px_1fr]">
        <Panneau titre="Archiver une preuve">
          <form onSubmit={ajouter} className="space-y-3">
            <Champ label="Type">
              <select className={inputCls} value={type} onChange={(e) => setType(e.target.value)}>
                {PREUVE_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </Champ>
            <Champ label="Référence (n° de transaction, reçu…)"><input className={inputCls} value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Ex. OM-2026-…, n° de reçu" /></Champ>
            <div className="grid grid-cols-[1fr_80px] gap-2">
              <Champ label="Montant"><input className={inputCls} inputMode="decimal" value={montant} onChange={(e) => setMontant(e.target.value)} placeholder="0" /></Champ>
              <Champ label="Devise"><input className={inputCls} value={devise} onChange={(e) => setDevise(e.target.value.toUpperCase())} /></Champ>
            </div>
            <Champ label="Expéditeur (qui a payé / remis)"><input className={inputCls} value={expediteur} onChange={(e) => setExpediteur(e.target.value)} /></Champ>
            <Champ label="Destinataire (qui a reçu)"><input className={inputCls} value={destinataire} onChange={(e) => setDestinataire(e.target.value)} /></Champ>
            <Champ label="Date"><input type="date" className={inputCls} value={datePreuve} onChange={(e) => setDatePreuve(e.target.value)} /></Champ>
            <Champ label="Description"><textarea className={inputCls} rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Contexte, commande concernée…" /></Champ>
            <PiecesJointes workspaceId={bg.workspaceId} ids={pieces} onChange={setPieces} libelle="Reçu / photo du justificatif" />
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
