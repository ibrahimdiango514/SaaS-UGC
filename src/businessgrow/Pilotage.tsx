/** Business Grow 2 — Centre de pilotage : Briefing quotidien (#17) et Business Intelligence KPI (#18). */

import { useMemo, useState } from 'react';
import { AlertTriangle, Gauge, Sparkles, TrendingDown } from 'lucide-react';
import type { BGCharge } from './data';
import { calculerKpis, construireBriefing, formatMontant, periodePreset, type FeatureKey } from './model';
import { BadgeStatut, Barres, btnCyan, btnGhost, Champ, dateFr, EntetePage, horodatage, inputCls, Panneau, Stat, Vide } from './ui';
import { cn } from '../components/ui';
import { daysBetween, todayIso, type Contact } from '../business/crm/model';
import { construireBriefing as construireBriefingAgent, totalEnJeu, type Priorite } from '../business/agent/socle/briefing';

const PRIORITE_TON = { 1: 'rose', 2: 'amber', 3: 'cyan' } as const;
const PRIORITE_LABEL = { 1: 'Urgent', 2: 'Aujourd\'hui', 3: 'À surveiller' } as const;

/* ------------------------------------------------------------------ */
/* 17. Briefing quotidien intelligent                                 */
/* ------------------------------------------------------------------ */

export function BriefingPage({ bg, aller, demanderAgent }: {
  bg: BGCharge;
  aller: (f: FeatureKey) => void;
  demanderAgent: (question: string) => void;
}) {
  const items = useMemo(() => construireBriefing(bg.data, bg.prevision), [bg.data, bg.prevision]);
  const deviseDefaut = bg.invoices[0]?.currency || 'XOF';
  // Priorités du socle agent (3 maximum, déterministes) — alimentées par les
  // mêmes collections réelles : créances soldées des paiements, tâches, litiges
  // chiffrés et actions CRM dues. Aucun montant n'est inventé.
  const agentPriorites = useMemo<Priorite[]>(() => {
    const aujourd = todayIso();
    const brutLitiges = new Map((bg.storesCommuns.disputes?.records ?? []).map((r) => [r.id, r.data]));
    return construireBriefingAgent({
      aujourdhui: aujourd,
      creances: bg.receivables.map((r) => ({
        id: r.id, reference: r.reference,
        solde: Math.max(0, (r.initialAmount ?? 0) - bg.payments.filter((p) => p.receivableId === r.id && !p.cancelled).reduce((s, p) => s + p.amount, 0)),
        devise: deviseDefaut,
        joursDeRetard: r.dueDate ? Math.max(0, daysBetween(r.dueDate, aujourd) ?? 0) : 0,
        statut: r.status, contactId: r.contactId,
      })),
      taches: bg.tasks.map((t) => ({
        id: t.id, titre: t.title, echeance: t.dueDate ?? '',
        fait: t.status === 'termine', contactId: t.contactId,
      })),
      litiges: (bg.disputes ?? []).flatMap((d) => {
        const data = brutLitiges.get(d.id) ?? {};
        const montant = typeof data.montant === 'number' ? data.montant : null;
        if (montant === null) return [];
        return [{
          id: d.id, creanceId: d.receivableId, montant,
          devise: typeof data.devise === 'string' ? data.devise : deviseDefaut,
          echeance: typeof data.echeance === 'string' ? data.echeance : '',
          statut: d.status,
        }];
      }),
      contacts: bg.contacts.map((c) => ({
        id: c.id, nom: `${c.firstName} ${c.lastName}`.trim() || c.company,
        prochaineAction: c.nextAction ?? '', prochaineActionAt: c.nextActionAt ?? '',
      })),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bg]);
  const totalAgent = useMemo(() => totalEnJeu(agentPriorites), [agentPriorites]);
  const jour = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  return (
    <div>
      <EntetePage
        titre={`Briefing du ${jour}`}
        sousTitre="Ce qui s'est passé, ce qui est urgent, ce qui peut attendre — calculé depuis vos données réelles de ce matin."
        aide={<>
          Le briefing du matin est calculé depuis vos données enregistrées : créances en retard, tâches dues, litiges chiffrés et actions CRM en retard.
          Ouvrez une ligne pour aller à la fiche concernée, ou demandez à l’agent de vous expliquer le détail — il prépare, vous décidez.
        </>}
        action={(
          <button type="button" className={btnCyan} onClick={() => demanderAgent('Quels sont les trois problèmes les plus urgents de mon entreprise aujourd\'hui, et que me proposes-tu pour chacun ?')}>
            <Sparkles size={15} /> Expliquer avec l'agent
          </button>
        )}
      />
      <div className="space-y-3">
        {items.map((item) => (
          <article key={item.id} className="flex flex-wrap items-center gap-4 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4 transition hover:border-cyan-400/30 hover:bg-white/[0.035]">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <BadgeStatut texte={PRIORITE_LABEL[item.priorite]} ton={PRIORITE_TON[item.priorite]} />
                {item.valeur && item.valeur !== '—' && <span className="text-sm font-bold text-cyan-200">{item.valeur}</span>}
              </div>
              <h3 className="mt-1.5 text-base font-semibold text-white">{item.titre}</h3>
              <p className="text-sm text-slate-400">{item.detail}</p>
            </div>
            <button type="button" className={btnGhost} onClick={() => aller(item.feature)}>Ouvrir →</button>
          </article>
        ))}
      </div>
      <Panneau titre="Priorités de l’agent — 3 maximum" className="mt-5">
        {!agentPriorites.length && (
          <Vide texte="Aucune priorité détectée dans vos données du moment : pas de créance en retard, pas d’échéance de litige proche, pas de tâche ni d’action CRM due." />
        )}
        <ul className="divide-y divide-white/[0.06]">
          {agentPriorites.map((p) => (
            <li key={p.cle} className="flex flex-wrap items-center gap-3 py-3">
              <BadgeStatut
                texte={p.gravite === 'critique' ? 'Critique' : p.gravite === 'haute' ? 'Haute' : 'Moyenne'}
                ton={p.gravite === 'critique' ? 'rose' : p.gravite === 'haute' ? 'amber' : 'cyan'}
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-white">{p.titre}</p>
                <p className="text-xs text-slate-400">{p.justification}</p>
              </div>
              {p.montantEnJeu !== null && (
                <span className="text-sm font-bold text-cyan-200">{formatMontant(p.montantEnJeu, p.devise ?? deviseDefaut)}</span>
              )}
              <button
                type="button" className={btnGhost}
                onClick={() => demanderAgent(`Agis sur cette priorité du briefing : ${p.titre}. ${p.justification} Propose-moi une action concrète, sans rien envoyer sans ma confirmation.`)}
              >
                Demander à l’agent
              </button>
            </li>
          ))}
        </ul>
        {totalAgent.devise && (
          <p className="mt-3 text-xs text-slate-500">
            Montant total en jeu sur ces priorités : {formatMontant(totalAgent.montant, totalAgent.devise)} — une seule devise est additionnée, jamais plusieurs mélangées.
          </p>
        )}
      </Panneau>
      <Panneau titre="Le jour en un coup d'œil" className="mt-5">
        <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div><p className="text-slate-500">Demandes en attente</p><p className="text-lg font-bold text-white">{bg.demandes.filter((d) => d.statut === 'en_attente' || d.statut === 'en_traitement').length}</p></div>
          <div><p className="text-slate-500">Rendez-vous du jour</p><p className="text-lg font-bold text-white">{bg.rendezVous.filter((r) => r.date === todayIso() && (r.statut === 'prevu' || r.statut === 'confirme')).length}</p></div>
          <div><p className="text-slate-500">Créances en retard</p><p className="text-lg font-bold text-white">{bg.data ? bg.receivables.filter((r) => r.dueDate && r.dueDate < todayIso() && !['payee', 'annulee'].includes(r.status)).length : '—'}</p></div>
          <div><p className="text-slate-500">Tâches urgentes échues</p><p className="text-lg font-bold text-white">{bg.tasks.filter((t) => t.status === 'a_faire' && (t.priority === 'urgente' || t.priority === 'elevee') && t.dueDate && t.dueDate <= todayIso()).length}</p></div>
        </div>
      </Panneau>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 18. Business Intelligence — centre de pilotage KPI                 */
/* ------------------------------------------------------------------ */

const PRESETS = [
  { cle: '7j', label: '7 jours' }, { cle: '30j', label: '30 jours' },
  { cle: '90j', label: '90 jours' }, { cle: '12m', label: '12 mois' },
] as const;
type Preset = (typeof PRESETS)[number]['cle'];

export function BiPage({ bg }: { bg: BGCharge }) {
  const [preset, setPreset] = useState<Preset>('30j');
  const [depuis, setDepuis] = useState(''); const [vers, setVers] = useState('');
  const [devise, setDevise] = useState('');
  const devises = useMemo(() => [...new Set(bg.invoices.map((f) => f.currency).filter(Boolean))], [bg.invoices]);
  const periode = useMemo(() => {
    if (depuis && vers && depuis <= vers) return { from: depuis, to: vers };
    return periodePreset(preset);
  }, [preset, depuis, vers]);
  const kpis = useMemo(
    () => calculerKpis(bg.data, periode.from, periode.to, devises.includes(devise) ? devise : undefined),
    [bg.data, periode.from, periode.to, devise, devises],
  );
  const kpisPrec = useMemo(() => {
    const debutMs = Date.parse(`${kpis.from}T00:00:00Z`);
    const finMs = Date.parse(`${kpis.to}T00:00:00Z`);
    const dureeMs = finMs - debutMs;
    const fromPrec = new Date(debutMs - dureeMs - 86_400_000).toISOString().slice(0, 10);
    const toPrec = new Date(debutMs - 86_400_000).toISOString().slice(0, 10);
    return calculerKpis(bg.data, fromPrec, toPrec, kpis.devise);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bg.data, kpis.from, kpis.to, kpis.devise]);
  const deltaTxt = (courant: number, precedent: number): string => {
    if (precedent <= 0) return 'aucune référence préc. comparable';
    const pct = Math.round(((courant - precedent) / precedent) * 100);
    const signe = pct > 0 ? '+' : '';
    return `vs préc. ${signe}${pct} %`;
  };
  const margePct = kpis.marge && kpis.marge.revenuTotal > 0 && kpis.marge.couvertureCout > 0
    ? Math.round((kpis.marge.margeTotale / kpis.marge.revenuTotal) * 100)
    : null;

  return (
    <div>
      <EntetePage
        titre="Business Intelligence"
        sousTitre={`Pilotage réel de ${dateFr(kpis.from)} au ${dateFr(kpis.to)} — calculé depuis vos factures, encaissements et dépenses enregistrés.`}
        aide={<>
          Les indicateurs sont calculés sur la période choisie, depuis vos factures, encaissements et dépenses enregistrés.
          Changez de période avec les préréglages ou les dates ; aucun chiffre ne vient de l’extérieur.
        </>}
        action={(
          <div className="flex flex-wrap items-center gap-2">
            {PRESETS.map((p) => (
              <button key={p.cle} type="button" onClick={() => { setPreset(p.cle); setDepuis(''); setVers(''); }}
                className={cn(btnGhost, preset === p.cle && !depuis && 'border-cyan-400/50 bg-cyan-400/10 text-cyan-100')}>
                {p.label}
              </button>
            ))}
          </div>
        )}
      />
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <Champ label="Du"><input type="date" className={cn(inputCls, 'w-44')} value={depuis} onChange={(e) => setDepuis(e.target.value)} /></Champ>
        <Champ label="Au"><input type="date" className={cn(inputCls, 'w-44')} value={vers} onChange={(e) => setVers(e.target.value)} /></Champ>
        {devises.length > 1 && (
          <Champ label="Devise">
            <select className={cn(inputCls, 'w-28')} value={kpis.devise} onChange={(e) => setDevise(e.target.value)}>
              {devises.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </Champ>
        )}
        <p className="pb-2 text-xs text-slate-500">Dernière actualisation : {horodatage(kpis.derniereMaj)} · période {dateFr(kpis.from)} → {dateFr(kpis.to)}</p>
      </div>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Chiffre d'affaires" valeur={formatMontant(kpis.chiffreAffaires, kpis.devise)} sous={`factures émises · ${deltaTxt(kpis.chiffreAffaires, kpisPrec.chiffreAffaires)}`} />
        <Stat label="Encaissements" valeur={formatMontant(kpis.encaissements, kpis.devise)} sous={`paiements non annulés · ${deltaTxt(kpis.encaissements, kpisPrec.encaissements)}`} />
        <Stat label="Dépenses payées" valeur={formatMontant(kpis.depensesPayees, kpis.devise)} sous={deltaTxt(kpis.depensesPayees, kpisPrec.depensesPayees)} />
        <Stat label="Marge sur coûts connus" valeur={margePct !== null ? `${margePct} %` : '—'} sous={kpis.marge ? `${kpis.marge.couvertureCout} % du revenu couvert` : 'coûts manquants'} />
      </div>
      {kpis.facturesEnRetard > 0 && (
        <p className="mb-4 flex items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-2 text-sm text-amber-100">
          <AlertTriangle size={15} /> {kpis.facturesEnRetard} créance(s) en retard pour {formatMontant(kpis.montantEnRetard, kpis.devise)} — voir Accords échelonnés.
        </p>
      )}
      <div className="grid gap-5 lg:grid-cols-2">
        <Panneau titre="Évolution du chiffre d'affaires (vs période précédente)">
          <Barres valeurs={kpis.serie} comparaison={kpisPrec.serie.map((pt) => pt.valeur)} hauteur={150} unite={kpis.devise} />
          <p className="mt-2 text-xs text-slate-500">{kpis.serie.length <= 62 ? 'Par jour' : 'Par mois'} · en {kpis.devise} · survolez une barre pour le détail</p>
        </Panneau>
        <Panneau titre="Meilleurs produits">
          {!kpis.topProduits.length && <Vide texte="Aucune vente facturée sur la période." />}
          <ul className="divide-y divide-white/[0.06] text-sm">
            {kpis.topProduits.map((p, i) => (
              <li key={p.nom} className="flex items-center gap-3 py-2">
                <span className="text-slate-500">#{i + 1}</span>
                <span className="min-w-0 flex-1 truncate font-medium text-white">{p.nom}</span>
                <span className="text-slate-400">{p.quantite} vendue(s)</span>
                <span className="font-bold text-cyan-200">{formatMontant(Math.round(p.revenu), kpis.devise)}</span>
              </li>
            ))}
          </ul>
        </Panneau>
        <Panneau titre="Meilleurs clients">
          {!kpis.topClients.length && <Vide texte="Aucun client sur la période." />}
          <ul className="divide-y divide-white/[0.06] text-sm">
            {kpis.topClients.map((c, i) => (
              <li key={c.nom} className="flex items-center gap-3 py-2">
                <span className="text-slate-500">#{i + 1}</span>
                <span className="min-w-0 flex-1 truncate font-medium text-white">{c.nom}</span>
                <span className="font-bold text-cyan-200">{formatMontant(Math.round(c.chiffreAffaires), kpis.devise)}</span>
              </li>
            ))}
          </ul>
        </Panneau>
        <Panneau titre="Performance des commerciaux">
          {!kpis.commerciaux.length && <Vide texte="Aucune opportunité gagnée sur la période." />}
          <ul className="divide-y divide-white/[0.06] text-sm">
            {kpis.commerciaux.map((c) => (
              <li key={c.owner} className="flex items-center gap-3 py-2">
                <Gauge size={15} className="text-cyan-300" />
                <span className="flex-1 font-medium text-white">{c.owner}</span>
                <span className="text-slate-400">{c.gagnees} gagnée(s)</span>
                <span className="font-bold text-cyan-200">{formatMontant(Math.round(c.montant), kpis.devise)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-500">D'après le responsable indiqué sur les opportunités gagnées.</p>
        </Panneau>
        <Panneau titre="Produits en baisse (vs période précédente)">
          {!kpis.produitsEnBaisse.length && <Vide texte="Aucun produit en baisse par rapport à la période précédente de même durée." />}
          <ul className="divide-y divide-white/[0.06] text-sm">
            {kpis.produitsEnBaisse.map((p) => (
              <li key={p.nom} className="flex items-center gap-3 py-2">
                <TrendingDown size={15} className="text-rose-300" />
                <span className="min-w-0 flex-1 truncate font-medium text-white">{p.nom}</span>
                <span className="text-slate-400">{p.precedent} → <strong className="text-rose-200">{p.ramen}</strong> vendues</span>
              </li>
            ))}
          </ul>
        </Panneau>
        <Panneau titre="Clients inactifs (60 j+ sans achat ni contact)">
          {!kpis.clientsInactifs.length && <Vide texte="Aucun client inactif détecté sur vos données." />}
          <ul className="divide-y divide-white/[0.06] text-sm">
            {kpis.clientsInactifs.slice(0, 10).map((c: Contact) => (
              <li key={c.id} className="flex items-center gap-3 py-2">
                <span className="min-w-0 flex-1 truncate font-medium text-white">{`${c.firstName} ${c.lastName}`.trim() || c.company}</span>
                <span className="text-xs text-slate-500">Dernier contact : {c.lastContactAt ? dateFr(c.lastContactAt) : '—'}</span>
              </li>
            ))}
          </ul>
        </Panneau>
      </div>
    </div>
  );
}
