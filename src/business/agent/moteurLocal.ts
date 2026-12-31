/**
 * Moteur local de l'agent Business Grow — analyses déterministes et
 * propositions d'actions construites depuis les données RÉELLES des modules.
 *
 * Ce module est le repli opérationnel quand aucun fournisseur IA n'est
 * disponible (ou quand la demande est une action métier précise) : il ne
 * simule rien. Chaque constat cite sa source (référence de facture/créance,
 * date, enregistrement) ; chaque proposition pointe vers un outil existant
 * (`construireFiche` du socle, handlers BG2 de l'écran Agent) et n'est écrite
 * qu'après confirmation explicite de l'utilisateur.
 *
 * Règles : aucune donnée d'une autre entreprise (l'appelant ne passe que les
 * collections déjà scopées à son workspace), aucun montant inventé (les
 * `null` restent affichés comme inconnus), aucune collecte externe.
 */
import { contactDisplayName, daysBetween, type Contact, type CrmTask, type Opportunity } from '../crm/model';
import type { Invoice } from '../sales/model';
import { stockLevel, stockOf, type Product, type StockMovement } from '../catalog/model';
import { lignesFacturees, rapportRentabilite, fuitesDetectees } from '../catalog/rentabilite';
import type { CollectionReminder, Payment, Receivable } from '../finance/model';
import type { Expense } from '../cash/model';
import type { Prevision } from '../cash/prevision';
import { relancesDues, totalRelancable, type RelanceDue } from '../finance/relances';
import { construireAgenda, resumeConformite, type ActionConformite, type ObligationReglementaire } from '../finance/conformite';
import { construireBriefing as construireBriefingAgent } from './socle/briefing';
import { construireBriefStudio, chiffresParProduit } from '../growth/briefStudio';
import { fichesConcurrents, syntheseVeille, type ConcurrentImporte } from '../growth/veille';
import type { GrowthSignal } from '../growth/model';

export interface ConcurrentAgent {
  id: string; name: string; url?: string; positioning?: string;
  strengths?: string; weaknesses?: string; prix: number | null;
  devise?: string; releveLe?: string;
}
export type SignalAgent = GrowthSignal & { competitorId: string };

export interface LitigeChiffre {
  id: string; creanceId: string; montant: number; devise: string;
  echeance: string; statut: string;
}

export interface DonneesAgent {
  aujourdHui: string;
  entreprise?: string;
  contacts: readonly Contact[];
  taches: readonly CrmTask[];
  opportunites: readonly Opportunity[];
  factures: readonly Invoice[];
  produits: readonly Product[];
  mouvements: readonly StockMovement[];
  creances: readonly Receivable[];
  paiements: readonly Payment[];
  relances: readonly CollectionReminder[];
  litigesChiffres: readonly LitigeChiffre[];
  depenses: readonly Expense[];
  obligations: readonly ObligationReglementaire[];
  actionsConformite: readonly ActionConformite[];
  concurrents: readonly ConcurrentAgent[];
  signaux: readonly SignalAgent[];
  prevision?: Prevision | null;
}

export interface PropositionLocale {
  id: string;
  outil: string;
  resume: string;
  arguments: Record<string, unknown>;
}

export interface ReponseLocale {
  /** Texte structuré (`##` titres, `-` puces, `**gras**`) rendu par l'écran. */
  texte: string;
  propositions: PropositionLocale[];
  /** Intention reconnue, `null` en repli générique. */
  intention: string | null;
}

const sansAccents = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const normaliser = (s: string): string => sansAccents(s).replace(/\s+/g, ' ').trim();

function dateFr(dateIso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}/.test(dateIso)) return 'date inconnue';
  const d = new Date(`${dateIso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return 'date inconnue';
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(d);
}
function montant(v: number | null | undefined, devise: string): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'montant inconnu';
  return `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(v)} ${devise || 'XOF'}`;
}
function ajouterJours(dateIso: string, jours: number): string {
  const d = new Date(`${dateIso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + jours);
  return d.toISOString().slice(0, 10);
}
function deviseDefaut(d: DonneesAgent): string {
  return d.factures.find((f) => f.currency)?.currency || 'XOF';
}
function piedSource(d: DonneesAgent): string {
  return `\n\nSources : données de votre entreprise relues le ${dateFr(d.aujourdHui)} (modules Business Grow). Aucune autre entreprise, aucune donnée externe.`;
}
function prop(outil: string, resume: string, arguments_: Record<string, unknown>, index: number): PropositionLocale {
  return { id: `locale-${outil}-${index}`, outil, resume, arguments: arguments_ };
}
function trouverContact(d: DonneesAgent, questionNorm: string): Contact | null {
  let meilleur: Contact | null = null;
  let meilleurScore = 0;
  for (const c of d.contacts) {
    const nom = sansAccents(contactDisplayName(c)).trim();
    if (!nom) continue;
    const morceaux = nom.split(/\s+/).filter((m) => m.length >= 3);
    const score = morceaux.filter((m) => questionNorm.includes(m)).length;
    const complet = nom.length >= 4 && questionNorm.includes(nom);
    const s = complet ? morceaux.length + 2 : score;
    if (s > meilleurScore) { meilleurScore = s; meilleur = c; }
  }
  return meilleurScore >= 2 ? meilleur : null;
}
function trouverConcurrent(d: DonneesAgent, questionNorm: string): ConcurrentAgent | null {
  let meilleur: ConcurrentAgent | null = null;
  let meilleurScore = 0;
  for (const c of d.concurrents) {
    const nom = sansAccents(c.name).trim();
    if (nom.length < 3) continue;
    const morceaux = nom.split(/\s+/).filter((m) => m.length >= 3);
    const score = morceaux.filter((m) => questionNorm.includes(m)).length + (questionNorm.includes(nom) ? 2 : 0);
    if (score > meilleurScore) { meilleurScore = score; meilleur = c; }
  }
  return meilleurScore >= 2 ? meilleur : null;
}
function extraireMontant(question: string): number | null {
  // Le prix relevé est en pratique le plus grand nombre cité (« … à 17 500 ») ;
  // un délai (« dans 30 jours ») ne doit pas être pris pour un prix.
  const candidats = [...question.matchAll(/\d{1,3}(?:[ .]\d{3})+(?:,\d+)?|\b\d+(?:,\d+)?\b/g)]
    .map((m) => Number(m[0].replace(/[ .]/g, '').replace(',', '.')))
    .filter((n) => Number.isFinite(n) && n > 0);
  return candidats.length ? Math.max(...candidats) : null;
}
function tonPour(etape: RelanceDue['etape']): string {
  return etape === 'rappel_court' ? 'courtois' : 'ferme';
}

/* ------------------------------------------------------------------ */
/* Analyses par intention                                              */
/* ------------------------------------------------------------------ */

function reponseUrgences(d: DonneesAgent): ReponseLocale {
  const devise = deviseDefaut(d);
  const priorites = construireBriefingAgent({
    aujourdhui: d.aujourdHui,
    creances: d.creances.map((r) => ({
      id: r.id, reference: r.reference,
      solde: Math.max(0, (r.initialAmount ?? 0) - d.paiements.filter((p) => p.receivableId === r.id && !p.cancelled).reduce((s, p) => s + p.amount, 0)),
      devise,
      joursDeRetard: r.dueDate ? Math.max(0, daysBetween(r.dueDate, d.aujourdHui) ?? 0) : 0,
      statut: r.status, contactId: r.contactId,
    })),
    taches: d.taches.map((t) => ({ id: t.id, titre: t.title, echeance: t.dueDate ?? '', fait: t.status === 'termine', contactId: t.contactId })),
    litiges: d.litigesChiffres.map((l) => ({ id: l.id, creanceId: l.creanceId, montant: l.montant, devise: l.devise, echeance: l.echeance, statut: l.statut })),
    contacts: d.contacts.map((c) => ({ id: c.id, nom: contactDisplayName(c), prochaineAction: c.nextAction ?? '', prochaineActionAt: c.nextActionAt ?? '' })),
  });
  const lignes = priorites.map((p) => `- **${p.gravite === 'critique' ? 'Critique' : p.gravite === 'haute' ? 'Haute' : 'Moyenne'}** — ${p.titre}${p.montantEnJeu !== null ? ` (${montant(p.montantEnJeu, p.devise ?? devise)})` : ''} · ${p.justification}`);
  const texte = priorites.length
    ? `## Vos priorités du moment\n${lignes.join('\n')}`
    : `## Vos priorités du moment\nAucune priorité détectée dans vos données actuelles : pas de créance en retard, pas d'échéance de litige proche, pas de tâche ni d'action CRM due.`;
  const propositions = priorites
    .filter((p) => p.outil && Object.keys(p.argumentsOutil).length > 0)
    .map((p, i) => prop(p.outil as string, `Action préparée pour : ${p.titre}`, p.argumentsOutil, i));
  return { texte: texte + piedSource(d), propositions, intention: 'urgences' };
}

function reponseRelances(d: DonneesAgent, cible: Contact | null): ReponseLocale {
  const devise = deviseDefaut(d);
  const dues = relancesDues(d.creances, d.paiements, d.relances, d.contacts, { aujourdHui: d.aujourdHui, entreprise: d.entreprise ?? '' });
  const total = totalRelancable(dues, devise);
  if (!dues.length) {
    return { texte: `## Relances\nAucune créance échue et impayée dans vos données actuelles : rien à relancer pour le moment.${piedSource(d)}`, propositions: [], intention: 'relances' };
  }
  const liste = cible ? dues.filter((x) => x.contact?.id === cible.id) : dues;
  if (cible && !liste.length) {
    return { texte: `## Relances\n**${contactDisplayName(cible)}** n'a aucune créance échue et impayée dans vos données actuelles : rien à relancer pour ce client.${piedSource(d)}`, propositions: [], intention: 'relances' };
  }
  const limite = liste.slice(0, 5);
  const lignes = limite.map((due) => {
    const nom = due.contact ? contactDisplayName(due.contact) : 'Client inconnu';
    return `- **${nom}** · ${due.receivable.reference} · échéance ${dateFr(due.receivable.dueDate)} · ${due.joursDeRetard} j de retard · ${montant(due.montantDu, devise)} restant dû · étape « ${due.etapeLabel} » (${due.dejaFaite ? 'déjà relancée à cette étape' : 'à relancer'})`;
  });
  let texte = `## Relances à traiter\n${lignes.join('\n')}\n- **Total réellement dû : ${montant(total, devise)}** sur ${dues.length} créance(s) — les montants d'origine inconnus sont exclus, jamais estimés.`;
  const premiere = limite.find((x) => !x.dejaFaite) ?? limite[0];
  if (premiere) {
    const nom = premiere.contact ? contactDisplayName(premiere.contact) : 'ce client';
    texte += `\n\nMessage prêt à copier pour ${nom} (${premiere.etapeLabel}) :\n${premiere.message}`;
  }
  const propositions: PropositionLocale[] = [];
  if (premiere && !premiere.dejaFaite) {
    propositions.push(prop('planifier_relance',
      `Planifier la prochaine relance pour ${premiere.contact ? contactDisplayName(premiere.contact) : ''} (${premiere.receivable.reference})`,
      { creanceId: premiere.receivable.id, date: ajouterJours(d.aujourdHui, 1), ton: tonPour(premiere.etape) }, 0));
  }
  return { texte: texte + piedSource(d), propositions, intention: 'relances' };
}

function reponseInactifs(d: DonneesAgent): ReponseLocale {
  const enRetard = new Set(relancesDues(d.creances, d.paiements, d.relances, d.contacts, { aujourdHui: d.aujourdHui }).map((x) => x.receivable.contactId));
  const risques = d.contacts
    .filter((c) => c.status !== 'archive' && c.type !== 'fournisseur' && c.type !== 'partenaire')
    .map((c) => {
      const jours = c.lastContactAt ? daysBetween(c.lastContactAt, d.aujourdHui) : null;
      const sansAction = !(c.nextAction && c.nextActionAt);
      return { contact: c, jours, sansAction, enRetard: enRetard.has(c.id) };
    })
    .filter((r) => r.enRetard || r.jours === null || r.jours >= 45)
    .sort((a, b) => Number(b.enRetard) - Number(a.enRetard) || (b.jours ?? 999) - (a.jours ?? 999))
    .slice(0, 6);
  if (!risques.length) {
    return { texte: `## Clients à risque\nAucun client inactif détecté dans vos données (contacts récents ou action planifiée pour chacun).${piedSource(d)}`, propositions: [], intention: 'inactifs' };
  }
  const lignes = risques.map((r) => {
    const nom = contactDisplayName(r.contact);
    const detail = r.enRetard
      ? 'créance en retard en cours'
      : r.jours === null ? 'dernier contact inconnu' : `aucun contact depuis ${r.jours} jour(s)`;
    return `- **${nom}** (${r.contact.type}) — ${detail}${r.sansAction ? ' · aucune prochaine action planifiée' : ` · action prévue : ${r.contact.nextAction}`}`;
  });
  const texte = `## Clients qui risquent de devenir inactifs\n${lignes.join('\n')}\n\nRelancer tôt coûte moins cher que reconquérir.`;
  const propositions: PropositionLocale[] = [];
  const cible = risques.find((r) => r.sansAction) ?? risques[0];
  if (cible) {
    propositions.push(prop('creer_tache',
      `Créer une tâche de rappel pour ${contactDisplayName(cible.contact)}`,
      { titre: `Rappeler ${contactDisplayName(cible.contact)}`, echeance: ajouterJours(d.aujourdHui, 1), contactId: cible.contact.id }, 0));
  }
  return { texte: texte + piedSource(d), propositions, intention: 'inactifs' };
}

function reponseMarges(d: DonneesAgent): ReponseLocale {
  const devise = deviseDefaut(d);
  const rapport = rapportRentabilite(d.produits, lignesFacturees(d.factures, devise), devise);
  const fuites = fuitesDetectees(rapport, d.depenses.map((e) => ({ id: e.id, label: e.label, amount: e.amount, recurrence: e.recurrence, status: e.status })));
  if (!rapport.produits.length) {
    return { texte: `## Marges\nAucune ligne facturée exploitable pour le moment : émettez des factures pour obtenir une marge réelle par produit.${piedSource(d)}`, propositions: [], intention: 'marges' };
  }
  const lignes = [...rapport.produits]
    .sort((a, b) => (a.marge ?? -Infinity) - (b.marge ?? -Infinity))
    .slice(0, 6)
    .map((p) => `- **${p.nom}** — revenu ${montant(p.revenu, devise)} · marge ${p.marge === null ? 'inconnue (coût non renseigné)' : `${montant(p.marge, devise)}${p.tauxMarge !== null ? ` (${p.tauxMarge} %)` : ''}`}${p.venteAPerte ? ' · **vendu à perte**' : ''}`);
  let texte = `## Marge réelle par produit\n- Revenu analysé : **${montant(rapport.revenuTotal, devise)}** · marge (coûts connus) : **${montant(rapport.margeTotale, devise)}** (${rapport.couvertureCout} % du revenu couvert) · ventes à perte : **${rapport.ventesAPerte}**\n${lignes.join('\n')}`;
  if (fuites.length) {
    texte += `\n\n## Fuites détectées\n${fuites.slice(0, 5).map((f) => `- ${f.label} — ${f.detail}`).join('\n')}`;
  }
  const propositions: PropositionLocale[] = [];
  const perte = rapport.produits.find((p) => p.venteAPerte);
  if (perte) {
    propositions.push(prop('creer_tache', `Revoir le prix ou le coût de « ${perte.nom} » (vendu à perte)`,
      { titre: `Revoir prix/coût de ${perte.nom}`, echeance: ajouterJours(d.aujourdHui, 2), contactId: '' }, 0));
  }
  return { texte: texte + piedSource(d), propositions, intention: 'marges' };
}

function reponseStocks(d: DonneesAgent): ReponseLocale {
  const suivis = d.produits.filter((p) => p.trackStock && p.active);
  const analyses = suivis.map((p) => ({ produit: p, stock: stockOf(p, d.mouvements), niveau: stockLevel(p, stockOf(p, d.mouvements)) }));
  const critiques = analyses.filter((a) => a.niveau === 'rupture' || a.niveau === 'faible')
    .sort((a, b) => a.stock - b.stock);
  if (!suivis.length) {
    return { texte: `## Stocks\nAucun produit avec suivi de stock actif : activez le suivi sur vos produits pour anticiper les ruptures.${piedSource(d)}`, propositions: [], intention: 'stocks' };
  }
  if (!critiques.length) {
    return { texte: `## Stocks\nAucune rupture ni stock faible sur les ${suivis.length} produit(s) suivi(s) : vos seuils sont respectés partout.${piedSource(d)}`, propositions: [], intention: 'stocks' };
  }
  const lignes = critiques.slice(0, 6).map((a) => `- **${a.produit.name}** — stock ${a.stock} ${a.produit.unit} (seuil ${a.produit.lowStockThreshold}) · ${a.niveau === 'rupture' ? 'rupture' : 'faible'}`);
  const propositions: PropositionLocale[] = [];
  const premier = critiques[0];
  if (premier) {
    propositions.push(prop('creer_tache', `Réapprovisionner « ${premier.produit.name} » (stock ${premier.stock})`,
      { titre: `Réapprovisionner ${premier.produit.name}`, echeance: ajouterJours(d.aujourdHui, 1), contactId: '' }, 0));
  }
  return { texte: `## Anticipation des ruptures\n${lignes.join('\n')}` + piedSource(d), propositions, intention: 'stocks' };
}

function reponseTaches(d: DonneesAgent): ReponseLocale {
  const ouvertes = d.taches.filter((t) => t.status !== 'termine');
  const urgentes = ouvertes
    .filter((t) => (t.dueDate && t.dueDate <= d.aujourdHui) || t.priority === 'urgente' || t.priority === 'elevee')
    .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
  if (!ouvertes.length) {
    return { texte: `## Tâches\nAucune tâche ouverte dans vos données.${piedSource(d)}`, propositions: [], intention: 'taches' };
  }
  const lignes = (urgentes.length ? urgentes : ouvertes).slice(0, 6).map((t) => {
    const contact = t.contactId ? d.contacts.find((c) => c.id === t.contactId) : undefined;
    return `- **${t.title}**${contact ? ` (${contactDisplayName(contact)})` : ''} · priorité ${t.priority} · échéance ${t.dueDate ? dateFr(t.dueDate) : 'non datée'}`;
  });
  return { texte: `## Tâches prioritaires\n${lignes.join('\n')}\n- ${ouvertes.length} tâche(s) ouverte(s) au total, dont ${urgentes.length} urgente(s) ou échue(s).` + piedSource(d), propositions: [], intention: 'taches' };
}

function reponseEcheances(d: DonneesAgent): ReponseLocale {
  const agenda = construireAgenda(d.obligations, d.actionsConformite, d.aujourdHui);
  const resume = resumeConformite(agenda);
  if (!d.obligations.length) {
    return { texte: `## Échéances et conformité\nAucune obligation déclarée pour le moment. Déclarez votre première échéance (avec sa source officielle) dans l'écran « Échéances & conformité » : l'agenda et les alertes apparaîtront ici. Aucune échéance légale n'est inventée.${piedSource(d)}`, propositions: [], intention: 'echeances' };
  }
  const lignes = agenda
    .filter((o) => o.statut === 'en_retard' || o.statut === 'a_traiter')
    .slice(0, 6)
    .map((o) => `- **${o.obligation.libelle}** — ${dateFr(o.datePrevue)} · ${o.statut === 'en_retard' ? 'en retard' : 'à traiter'}${o.obligation.source ? ` · source : ${o.obligation.source}` : ' · source non renseignée (à vérifier)'}`);
  let texte = `## Échéances et conformité\n- **${resume.enRetard} en retard** · ${resume.aTraiter} à traiter (≤ 30 jours) · ${resume.aVenir} à venir (90 jours) · ${resume.effectues} effectué(s) sur la fenêtre.`;
  texte += lignes.length ? `\n${lignes.join('\n')}` : '\nAucune échéance en retard ni à traiter dans les 30 jours.';
  const propositions: PropositionLocale[] = [];
  const retard = agenda.find((o) => o.statut === 'en_retard');
  if (retard) {
    propositions.push(prop('creer_tache', `Traiter l'échéance en retard « ${retard.obligation.libelle} » du ${dateFr(retard.datePrevue)}`,
      { titre: `Traiter échéance ${retard.obligation.libelle}`, echeance: d.aujourdHui, contactId: '' }, 0));
  }
  return { texte: texte + piedSource(d), propositions, intention: 'echeances' };
}

function versImporte(c: ConcurrentAgent): ConcurrentImporte {
  return {
    nom: c.name, url: c.url || undefined, positionnement: c.positioning || undefined,
    forces: c.strengths || undefined, faiblesses: c.weaknesses || undefined,
    prix: c.prix, devise: c.devise || undefined, releveLe: c.releveLe || undefined,
  };
}

function reponseVeille(d: DonneesAgent): ReponseLocale {
  const devise = deviseDefaut(d);
  const fiches = fichesConcurrents(d.concurrents.map(versImporte), null, devise);
  const synthese = syntheseVeille(fiches, d.signaux, d.aujourdHui);
  if (synthese.vide) {
    return { texte: `## Veille concurrentielle\nAucune donnée de veille pour le moment : ajoutez un concurrent ou une première observation dans l'écran « Veille concurrentielle ». Aucune collecte automatique n'est faite.${piedSource(d)}`, propositions: [], intention: 'veille' };
  }
  const lignes = fiches.slice(0, 6).map((f) => `- **${f.nom}** — prix relevé ${f.prix === null || f.prix === undefined ? 'inconnu' : montant(f.prix, f.devise || devise)}${f.releveLe ? ` (relevé le ${dateFr(f.releveLe)})` : ''}${f.incompletudes.length ? ` · à compléter : ${f.incompletudes.join(', ')}` : ''}`);
  let texte = `## Veille concurrentielle\n${lignes.join('\n')}`;
  if (synthese.constats.length) texte += `\n\nConstats appuyés sur vos saisies :\n${synthese.constats.map((c) => `- ${c}`).join('\n')}`;
  if (synthese.manques.length) texte += `\n\nManques à combler :\n${synthese.manques.map((m) => `- ${m}`).join('\n')}`;
  return { texte: texte + piedSource(d), propositions: [], intention: 'veille' };
}

function reponseVentes(d: DonneesAgent): ReponseLocale {
  const devise = deviseDefaut(d);
  const totalLigne = (f: Invoice) => f.lines.reduce((s, l) => s + l.quantity * l.unitPrice * (1 - (l.discountPct ?? 0) / 100), 0);
  const dans = (jDebut: number, jFin: number) => d.factures
    .filter((f) => f.status !== 'brouillon' && f.status !== 'annulee' && f.currency.toUpperCase() === devise.toUpperCase())
    .filter((f) => {
      const jours = f.issuedAt ? daysBetween(f.issuedAt, d.aujourdHui) : null;
      return jours !== null && jours >= jDebut && jours < jFin;
    })
    .reduce((s, f) => s + totalLigne(f), 0);
  const semaine = dans(0, 7);
  const avant = dans(7, 14);
  const mois = dans(0, 30);
  const chiffres = chiffresParProduit(d.factures, d.produits).slice(0, 3);
  const ecartPct = avant > 0 ? Math.round(((semaine - avant) / avant) * 1000) / 10 : null;
  let texte = `## Performance commerciale\n- Revenu facturé sur 7 jours : **${montant(semaine, devise)}** (7 jours précédents : ${montant(avant, devise)}${ecartPct !== null ? `, soit ${ecartPct > 0 ? '+' : ''}${ecartPct} %` : ', variation non calculable sans période comparable'}).\n- Revenu facturé sur 30 jours : **${montant(mois, devise)}**.`;
  if (chiffres.length) {
    texte += `\n\nProduits les plus facturés :\n${chiffres.map((c) => `- **${c.produit}** — ${c.quantite} unité(s), ${montant(c.chiffreAffaires, devise)}${c.marge !== null ? `, marge ${montant(c.marge, devise)}` : ''}`).join('\n')}`;
  }
  if (d.opportunites.length) {
    const ouvertes = d.opportunites.filter((o) => !['gagne', 'perdu'].includes(o.stage));
    texte += `\n- Pipeline ouvert : **${ouvertes.length} opportunité(s)**${ouvertes.some((o) => o.amount !== null) ? ` pour ${montant(ouvertes.reduce((s, o) => s + (o.amount ?? 0), 0), devise)}` : ''}.`;
  }
  return { texte: texte + piedSource(d), propositions: [], intention: 'ventes' };
}

function reponseTresorerie(d: DonneesAgent): ReponseLocale {
  const devise = deviseDefaut(d);
  const dues = relancesDues(d.creances, d.paiements, d.relances, d.contacts, { aujourdHui: d.aujourdHui });
  const total = totalRelancable(dues, devise);
  const depensesMois = d.depenses
    .filter((e) => e.status === 'payee' && e.paidAt && (daysBetween(e.paidAt, d.aujourdHui) ?? 999) < 30)
    .reduce((s, e) => s + e.amount, 0);
  let texte = `## Trésorerie\n- Créances échues restant dues : **${montant(total, devise)}** sur ${dues.length} créance(s) en retard.\n- Dépenses payées sur 30 jours : **${montant(depensesMois, devise)}**.`;
  if (d.prevision && !d.prevision.vide) {
    const p = d.prevision;
    texte += `\n- Prévision à ${p.horizon} semaines : trésorerie projetée **${montant(p.tresorerieFin, p.devise)}**${p.premiereSemaineNegative !== null ? `, avec un **trou dès la semaine ${p.premiereSemaineNegative}**` : ', sans semaine négative projetée'}${p.creancesNonDatees ? ` · ${p.creancesNonDatees} créance(s) non datée(s) (${montant(p.montantNonDate, p.devise)}) non projetée(s)` : ''}.`;
  } else {
    texte += `\n- Prévision : données insuffisantes pour projeter (créances datées et dépenses récurrentes requises) — aucun chiffre inventé.`;
  }
  return { texte: texte + piedSource(d), propositions: [], intention: 'tresorerie' };
}

/**
 * Script proposé à partir du brief (accroche, angle, appel à l'action) —
 * uniquement des éléments du brief, aucun chiffre ni promesse inventés.
 * L'utilisateur le relit avant de confirmer la demande Studio.
 */
export function composerScriptVideo(brief: {
  product?: unknown; hook?: unknown; angle?: unknown; cta?: unknown; summary?: unknown;
}): string {
  const produit = typeof brief.product === 'string' && brief.product.trim() ? brief.product.trim() : 'votre produit';
  const accroche = typeof brief.hook === 'string' && brief.hook.trim() ? brief.hook.trim() : `« ${produit} » : à quoi ça sert vraiment`;
  const angle = typeof brief.angle === 'string' && brief.angle.trim() ? brief.angle.trim() : `Présenter « ${produit} » à partir de son usage réel.`;
  const cta = typeof brief.cta === 'string' && brief.cta.trim() ? brief.cta.trim() : 'Découvrir le produit';
  const resume = typeof brief.summary === 'string' ? brief.summary.trim() : '';
  return [
    'Script proposé (à valider avant la demande Studio) :',
    `1. Accroche — ${accroche}`,
    `2. Démonstration — ${angle}`,
    resume ? `3. Preuve par l’usage — ${resume}` : `3. Preuve par l’usage — montrer « ${produit} » en situation réelle, sans promesse chiffrée.`,
    `4. Appel à l’action — ${cta}`,
  ].join('\n');
}

function reponseStudio(d: DonneesAgent): ReponseLocale {
  const brief = construireBriefStudio({ invoices: d.factures, produits: d.produits, nomEntreprise: d.entreprise ?? '' });
  if (brief.vide) {
    return { texte: `## Du chiffre à la vidéo\n${brief.manques.join('\n')}\nChoisissez d'abord un produit dans le catalogue ou émettez une facture, puis redemandez-moi un brief vidéo.${piedSource(d)}`, propositions: [], intention: 'studio' };
  }
  const propositions = [prop('preparer_video_studio',
    `Préparer la demande vidéo Studio pour « ${String(brief.state.ugcBrief.product ?? 'le produit retenu')} » (aucune génération, devis dans Studio)`,
    { brief: brief.state.ugcBrief }, 0)];
  const script = composerScriptVideo(brief.state.ugcBrief);
  return { texte: `## Brief vidéo préparé depuis vos chiffres\n${brief.texte}\n\n${script}` + piedSource(d), propositions, intention: 'studio' };
}

function reponseRapport(d: DonneesAgent): ReponseLocale {
  const ventes = reponseVentes(d);
  const relances = reponseRelances(d, null);
  const stocks = reponseStocks(d);
  const echeances = reponseEcheances(d);
  const texte = `## Rapport de situation\n${ventes.texte.replace(piedSource(d), '').trim()}\n\n${relances.texte.replace(piedSource(d), '').trim()}\n\n${stocks.texte.replace(piedSource(d), '').trim()}\n\n${echeances.texte.replace(piedSource(d), '').trim()}` + piedSource(d);
  return {
    texte,
    propositions: [prop('preparer_rapport', 'Enregistrer ce rapport de situation dans l’historique de l’agent', { titre: `Rapport du ${dateFr(d.aujourdHui)}` }, 0)],
    intention: 'rapport',
  };
}

/* ------------------------------------------------------------------ */
/* Routage des intentions                                              */
/* ------------------------------------------------------------------ */

export function analyserQuestion(question: string, d: DonneesAgent): ReponseLocale {
  const q = normaliser(question);

  // Studio / vidéo — avant les ventes (« vidéo pour mon produit le plus vendu »).
  if (q.includes('video') || q.includes('studio') || q.includes('brief')) {
    return reponseStudio(d);
  }

  // Observation concurrentielle explicite : concurrent nommé + montant relevé.
  if (q.includes('observation') || (q.includes('concurrent') && q.includes('prix'))) {
    const concurrent = trouverConcurrent(d, q);
    const montantReleve = extraireMontant(question);
    if (concurrent && montantReleve !== null) {
      const texte = `## Observation concurrentielle préparée\n- Concurrent : **${concurrent.name}**\n- Prix relevé signalé : **${montant(montantReleve, concurrent.devise || deviseDefaut(d))}** le ${dateFr(d.aujourdHui)}\nConfirmez ci-dessous pour enregistrer cette observation dans la Veille (source « Saisie manuelle », modifiable ensuite).`;
      return {
        texte: texte + piedSource(d),
        propositions: [prop('enregistrer_observation_veille', `Enregistrer l'observation « ${concurrent.name} » à ${montant(montantReleve, concurrent.devise || deviseDefaut(d))}`,
          { competitorId: concurrent.id, titre: `Prix relevé signalé pour ${concurrent.name}`, metricValue: montantReleve, date: d.aujourdHui }, 0)],
        intention: 'veille-observation',
      };
    }
    return reponseVeille(d);
  }

  // Création de tâche explicite (« crée une tâche : … » / « crée une tâche pour … »).
  const mTache = question.match(/cr[ée]e(?:z)?\s+une\s+t[âa]che\s*(?:pour|:|-)?\s*(.+)/i);
  if (mTache?.[1]?.trim()) {
    const titre = mTache[1].trim().slice(0, 160);
    return {
      texte: `## Tâche préparée\n- **${titre}**\nConfirmez ci-dessous pour la créer dans le CRM (échéance demain, modifiable ensuite).` + piedSource(d),
      propositions: [prop('creer_tache', `Créer la tâche « ${titre} »`, { titre, echeance: ajouterJours(d.aujourdHui, 1), contactId: '' }, 0)],
      intention: 'tache-creer',
    };
  }

  // Planification CRM pour un contact nommé.
  if (q.includes('planif')) {
    const contact = trouverContact(d, q);
    if (contact) {
      const apresDeuxPoints = question.split(':')[1]?.trim();
      const verbe = q.includes('appeler') ? 'Appeler le client'
        : q.includes('visiter') ? 'Visiter le client'
          : q.includes('relancer') ? 'Relancer le client'
            : q.includes('envoyer') ? 'Envoyer le message préparé au client'
              : 'Rappeler le client';
      const action = (apresDeuxPoints && apresDeuxPoints.length >= 4 ? apresDeuxPoints : verbe).slice(0, 120);
      const texte = `## Prochaine action CRM préparée\n- Client : **${contactDisplayName(contact)}**\n- Action : ${action}\n- Date proposée : ${dateFr(ajouterJours(d.aujourdHui, 1))}\nConfirmez ci-dessous pour l'écrire sur la fiche du contact (aucun message n'est envoyé).`;
      return {
        texte: texte + piedSource(d),
        propositions: [prop('planifier_action_crm', `Planifier « ${action} » pour ${contactDisplayName(contact)} demain`,
          { contactId: contact.id, action, date: ajouterJours(d.aujourdHui, 1) }, 0)],
        intention: 'crm-planifier',
      };
    }
  }

  // Relance pour un client nommé, sinon relances générales.
  if (q.includes('relanc')) {
    return reponseRelances(d, trouverContact(d, q));
  }

  if (q.includes('urgent') || q.includes('priorite') || q.includes('probleme')) return reponseUrgences(d);
  if (q.includes('marge') || q.includes('perd') || q.includes('fuite') || q.includes('rentab')) return reponseMarges(d);
  if (q.includes('stock') || q.includes('rupture') || q.includes('reappro')) return reponseStocks(d);
  if (q.includes('echeance') || q.includes('conformite') || q.includes('obligation') || q.includes('fiscal')) return reponseEcheances(d);
  if (q.includes('concurrent') || q.includes('veille')) return reponseVeille(d);
  if (q.includes('inactif') || q.includes('risque de devenir') || q.includes('sans nouvelles') || q.includes('aucun contact')) return reponseInactifs(d);
  if (q.includes('tache')) return reponseTaches(d);
  if (q.includes('rapport')) return reponseRapport(d);
  if (q.includes('tresorerie') || q.includes('cash')) return reponseTresorerie(d);
  if (q.includes('vente') || q.includes('performance') || q.includes('chiffre')) return reponseVentes(d);

  if (q.includes('bonjour') || q.includes('salut') || q.includes('que peux') || q.includes('aide') || q.startsWith('qui es')) {
    const urg = reponseUrgences(d);
    const texte = `## Je peux analyser vos modules et préparer des actions\n- « Quels clients dois-je relancer aujourd'hui ? »\n- « Analyse mes marges et les ventes à perte »\n- « Quels produits risquent une rupture ? »\n- « Quelles échéances sont en retard ? »\n- « Que disent mes observations sur mes concurrents ? »\n- « Prépare une vidéo Studio pour mon produit le plus vendu »\n- « Crée une tâche : … » ou « Planifie une action pour [nom du client] »\nChaque action préparée attend votre confirmation ; rien n'est envoyé ni écrit sans elle.\n\n${urg.texte}`;
    return { texte, propositions: urg.propositions, intention: 'aide' };
  }

  // Repli : priorités du moment + capacités, jamais de réponse inventée.
  const urg = reponseUrgences(d);
  return {
    texte: `Je n'ai pas d'analyse toute faite pour cette demande précise, mais voici vos priorités du moment et ce que je sais faire dans vos modules : relances, marges, stocks, tâches, échéances, veille, ventes, trésorerie, rapport et brief vidéo Studio.\n\n${urg.texte}`,
    propositions: urg.propositions,
    intention: null,
  };
}
