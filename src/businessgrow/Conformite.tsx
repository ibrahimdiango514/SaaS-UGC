/**
 * Business Grow 2 — Échéances et conformité.
 *
 * Construit sur `src/business/finance/conformite.ts` (logique pure). Principe
 * fondateur, affiché dans l'écran : **aucune obligation légale n'est inventée**.
 * Chaque échéance existe parce que l'entreprise l'a déclarée, avec sa source
 * et sa date de vérification saisies par l'utilisateur. Sans source, l'écran
 * dit « à vérifier » au lieu de présenter un fait.
 */

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, CalendarDays, Check, Pencil, Plus } from 'lucide-react';
import type { BGCharge } from './data';
import { BG2_CATEGORIES } from './model';
import { BadgeStatut, BoutonSupprimer, btnCyan, btnGhost, Champ, dateFr, EntetePage, inputCls, Panneau, SectionFormulaire, Stat, Vide, ZoneTexte } from './ui';
import { PiecesJointes } from './pieces-jointes';
import { useRecords } from '../business/records/useRecords';
import { todayIso } from '../business/crm/model';
import {
  CADENCE_LABELS, STATUT_OCCURRENCE_LABELS, SEUIL_ALERTE_JOURS, construireAgenda,
  decritCadence, prochaineOccurrence, resumeConformite,
  type ActionConformite, type Cadence, type ObligationReglementaire, type Occurrence, type StatutAction,
} from '../business/finance/conformite';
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

const MOIS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const TON_STATUT: Record<Occurrence['statut'], 'emerald' | 'rose' | 'amber' | 'cyan'> = {
  effectue: 'emerald', en_retard: 'rose', a_traiter: 'amber', a_venir: 'cyan',
};
const STATUT_ACTION_LABELS: Record<StatutAction, string> = {
  effectue: 'Effectué', en_cours: 'En cours', annule: 'Annulé',
};

interface ProfilForm {
  pays: string; juridiction: string; formeJuridique: string; regimeFiscal: string; organismePrincipal: string; notes: string;
}
const PROFIL_VIDE: ProfilForm = { pays: '', juridiction: '', formeJuridique: '', regimeFiscal: '', organismePrincipal: '', notes: '' };

interface ObligationForm {
  libelle: string; organisme: string; pays: string; cadence: Cadence;
  jourDuMois: string; moisDepart: string; moisAnnuel: string; dateUnique: string;
  source: string; verifieLe: string; suspendue: boolean; notes: string;
}

interface ActionForm {
  obligationId: string; datePrevue: string; statut: StatutAction;
  dateRealisation: string; reference: string; notes: string; pieces: string[];
}

function parseJour(texte: string): number | null {
  if (texte.trim() === '') return null;
  const n = Number(texte);
  return Number.isFinite(n) && n >= 1 && n <= 31 ? Math.trunc(n) : null;
}

function LigneSource({ obligation }: { obligation: ObligationReglementaire }) {
  if (!obligation.source) {
    return <span className="text-amber-300/90">Source non renseignée — échéance à vérifier avant de vous y fier.</span>;
  }
  return (
    <span>
      Source : {obligation.source}
      {obligation.verifieLe ? ` · vérifié le ${dateFr(obligation.verifieLe)}` : ' · jamais vérifié (renseignez la date de vérification)'}
    </span>
  );
}

export function ConformitePage({ bg }: { bg: BGCharge }) {
  const form = useForm();
  const aujourdhui = todayIso();
  const obligations = useMemo(() => bg.obligations ?? [], [bg.obligations]);
  const actions = useMemo(() => bg.actionsConformite ?? [], [bg.actionsConformite]);

  // --- Profil réglementaire (un seul enregistrement) ---
  const profilStore = useRecords(BG2_CATEGORIES.profilConformite, bg.workspaceId);
  const profilBrut = profilStore.records[0];
  const profil = profilBrut ? {
    id: profilBrut.id,
    pays: typeof profilBrut.data.pays === 'string' ? profilBrut.data.pays : '',
    juridiction: typeof profilBrut.data.juridiction === 'string' ? profilBrut.data.juridiction : '',
    formeJuridique: typeof profilBrut.data.formeJuridique === 'string' ? profilBrut.data.formeJuridique : '',
    regimeFiscal: typeof profilBrut.data.regimeFiscal === 'string' ? profilBrut.data.regimeFiscal : '',
    organismePrincipal: typeof profilBrut.data.organismePrincipal === 'string' ? profilBrut.data.organismePrincipal : '',
    notes: typeof profilBrut.data.notes === 'string' ? profilBrut.data.notes : '',
  } : null;
  const [formProfil, setFormProfil] = useState<ProfilForm>(PROFIL_VIDE);
  useEffect(() => {
    if (profil) {
      setFormProfil({
        pays: profil.pays, juridiction: profil.juridiction, formeJuridique: profil.formeJuridique,
        regimeFiscal: profil.regimeFiscal, organismePrincipal: profil.organismePrincipal, notes: profil.notes,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profil?.id]);

  // --- Agenda et résumé (logique pure conformite.ts) ---
  const agenda = useMemo(
    () => construireAgenda(obligations, actions, aujourdhui),
    [obligations, actions, aujourdhui],
  );
  const resume = useMemo(() => resumeConformite(agenda), [agenda]);
  const agendaParMois = useMemo(() => {
    const groupes = new Map<string, Occurrence[]>();
    for (const o of agenda) {
      const cle = o.datePrevue.slice(0, 7);
      groupes.set(cle, [...(groupes.get(cle) ?? []), o]);
    }
    return [...groupes.entries()].sort(([a], [b]) => (a < b ? -1 : 1));
  }, [agenda]);

  const obligationParId = useMemo(
    () => new Map(obligations.map((o) => [o.id, o])),
    [obligations],
  );

  // --- Formulaires ---
  const [formObligation, setFormObligation] = useState<ObligationForm>({
    libelle: '', organisme: '', pays: '', cadence: 'mensuelle', jourDuMois: '', moisDepart: '1',
    moisAnnuel: '1', dateUnique: '', source: '', verifieLe: '', suspendue: false, notes: '',
  });
  const [editionObligationId, setEditionObligationId] = useState<string | null>(null);
  const [formAction, setFormAction] = useState<ActionForm>({
    obligationId: '', datePrevue: aujourdhui, statut: 'effectue',
    dateRealisation: aujourdhui, reference: '', notes: '', pieces: [],
  });
  const [editionActionId, setEditionActionId] = useState<string | null>(null);

  const sauverProfil = async () => {
    await form.lancer(async () => {
      const data = {
        pays: formProfil.pays.trim(), juridiction: formProfil.juridiction.trim(),
        formeJuridique: formProfil.formeJuridique.trim(), regimeFiscal: formProfil.regimeFiscal.trim(),
        organismePrincipal: formProfil.organismePrincipal.trim(), notes: formProfil.notes.trim(),
        updatedAt: new Date().toISOString(),
      };
      if (profil) await profilStore.update(profil.id, data);
      else await profilStore.create(data);
    }, 'Profil réglementaire enregistré.');
  };

  const sauverObligation = async (e: FormEvent) => {
    e.preventDefault();
    await form.lancer(async () => {
      const f = formObligation;
      if (!f.libelle.trim()) throw new Error('Le libellé de l’obligation est obligatoire.');
      const pays = f.pays.trim() || profil?.pays || '';
      let jourDuMois: number | null = null;
      let moisDepart: number | null = null;
      let moisAnnuel: number | null = null;
      let dateUnique = '';
      if (f.cadence === 'ponctuelle') {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(f.dateUnique)) throw new Error('Indiquez la date unique de cette échéance (format aaaa-mm-jj).');
        dateUnique = f.dateUnique;
      } else {
        jourDuMois = parseJour(f.jourDuMois);
        if (jourDuMois === null) throw new Error('Indiquez le jour du mois (1 à 31) — il sera borné au dernier jour des mois courts.');
        if (f.cadence === 'trimestrielle') {
          moisDepart = Number(f.moisDepart);
          if (!Number.isFinite(moisDepart) || moisDepart < 1 || moisDepart > 12) throw new Error('Indiquez le mois de départ du cycle trimestriel.');
        }
        if (f.cadence === 'annuelle') {
          moisAnnuel = Number(f.moisAnnuel);
          if (!Number.isFinite(moisAnnuel) || moisAnnuel < 1 || moisAnnuel > 12) throw new Error('Indiquez le mois de l’échéance annuelle.');
        }
      }
      const data = {
        libelle: f.libelle.trim().slice(0, 200),
        organisme: f.organisme.trim(),
        pays,
        cadence: f.cadence,
        jourDuMois, moisDepart, moisAnnuel, dateUnique,
        source: f.source.trim(),
        verifieLe: /^\d{4}-\d{2}-\d{2}$/.test(f.verifieLe) ? f.verifieLe : '',
        suspendue: f.suspendue,
        notes: f.notes.trim(),
        updatedAt: new Date().toISOString(),
      };
      if (editionObligationId) await bg.storesCommuns.obligations.update(editionObligationId, data);
      else await bg.storesCommuns.obligations.create(data);
      setEditionObligationId(null);
      setFormObligation({
        libelle: '', organisme: '', pays: '', cadence: 'mensuelle', jourDuMois: '', moisDepart: '1',
        moisAnnuel: '1', dateUnique: '', source: '', verifieLe: '', suspendue: false, notes: '',
      });
    }, editionObligationId ? 'Obligation mise à jour.' : 'Obligation déclarée — pensez à renseigner sa source officielle ci-dessous pour la vérifier.');
  };

  const editerObligation = (o: ObligationReglementaire) => {
    setEditionObligationId(o.id);
    setFormObligation({
      libelle: o.libelle, organisme: o.organisme, pays: o.pays, cadence: o.cadence,
      jourDuMois: o.jourDuMois === null ? '' : String(o.jourDuMois),
      moisDepart: o.moisDepart === null ? '1' : String(o.moisDepart),
      moisAnnuel: o.moisAnnuel === null ? '1' : String(o.moisAnnuel),
      dateUnique: o.dateUnique, source: o.source, verifieLe: o.verifieLe,
      suspendue: o.suspendue, notes: o.notes,
    });
  };

  const supprimerObligation = async (o: ObligationReglementaire) => {
    await bg.storesCommuns.obligations.remove(o.id);
    if (editionObligationId === o.id) setEditionObligationId(null);
    form.setOk(`Obligation « ${o.libelle} » supprimée. L’historique de ses actions est conservé ci-dessous, jamais effacé.`);
  };

  const marquerEffectue = async (occurrence: Occurrence) => {
    await form.lancer(async () => {
      await bg.storesCommuns.actionsConformite.create({
        obligationId: occurrence.obligation.id,
        datePrevue: occurrence.datePrevue,
        statut: 'effectue',
        dateRealisation: aujourdhui,
        reference: '',
        notes: '',
        piecesJointes: [],
        updatedAt: new Date().toISOString(),
      });
    }, `Échéance du ${dateFr(occurrence.datePrevue)} marquée effectuée — ajoutez la référence et les justificatifs dans l’historique si besoin.`);
  };

  const sauverAction = async (e: FormEvent) => {
    e.preventDefault();
    await form.lancer(async () => {
      if (!formAction.obligationId) throw new Error('Choisissez l’obligation concernée.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(formAction.datePrevue)) throw new Error('Indiquez la date d’échéance visée.');
      const data = {
        obligationId: formAction.obligationId,
        datePrevue: formAction.datePrevue,
        statut: formAction.statut,
        dateRealisation: formAction.statut === 'effectue' && /^\d{4}-\d{2}-\d{2}$/.test(formAction.dateRealisation) ? formAction.dateRealisation : '',
        reference: formAction.reference.trim(),
        notes: formAction.notes.trim(),
        piecesJointes: formAction.pieces,
        updatedAt: new Date().toISOString(),
      };
      if (editionActionId) await bg.storesCommuns.actionsConformite.update(editionActionId, data);
      else await bg.storesCommuns.actionsConformite.create(data);
      setEditionActionId(null);
      setFormAction({
        obligationId: '', datePrevue: aujourdhui, statut: 'effectue',
        dateRealisation: aujourdhui, reference: '', notes: '', pieces: [],
      });
    }, editionActionId ? 'Action mise à jour dans l’historique.' : 'Action enregistrée dans l’historique.');
  };

  const editerAction = (a: ActionConformite) => {
    setEditionActionId(a.id);
    setFormAction({
      obligationId: a.obligationId, datePrevue: a.datePrevue, statut: a.statut,
      dateRealisation: a.dateRealisation || aujourdhui, reference: a.reference,
      notes: a.notes, pieces: a.piecesJointes,
    });
  };

  const supprimerAction = async (a: ActionConformite) => {
    await bg.storesCommuns.actionsConformite.remove(a.id);
    if (editionActionId === a.id) setEditionActionId(null);
    form.setOk('Action supprimée de l’historique.');
  };

  const changerPieces = async (action: ActionConformite, ids: string[]) => {
    await bg.storesCommuns.actionsConformite.update(action.id, {
      obligationId: action.obligationId, datePrevue: action.datePrevue, statut: action.statut,
      dateRealisation: action.dateRealisation, reference: action.reference, notes: action.notes,
      piecesJointes: ids, updatedAt: new Date().toISOString(),
    });
  };

  const actionsTriees = useMemo(
    () => [...actions].sort((a, b) => (b.datePrevue || '').localeCompare(a.datePrevue || '')),
    [actions],
  );

  return (
    <div>
      <EntetePage
        titre="Échéances & conformité"
        sousTitre="Vos obligations fiscales et administratives, déclarées par vous-même avec leur source. Aucune échéance légale n’est inventée ici : sans source renseignée, l’écran dit « à vérifier »."
      aide={<>
          Déclarez vos obligations avec leur source (intitulé, échéance réelle, référence). Sans source renseignée, l’écran affiche « à vérifier » plutôt qu’une date inventée.
          Les alertes de retard sont calculées depuis vos déclarations et vos marquages d’accomplissement.
        </>} />
      {form.erreur && <p className="mb-4 rounded-xl border border-rose-400/30 bg-rose-400/10 px-4 py-2 text-sm text-rose-200">{form.erreur}</p>}
      {form.ok && <p className="mb-4 rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-2 text-sm text-emerald-200">{form.ok}</p>}

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="En retard" valeur={resume.enRetard} sous="échéances dépassées non effectuées" />
        <Stat label={`À traiter (≤ ${SEUIL_ALERTE_JOURS} j)`} valeur={resume.aTraiter} sous="alertes anticipées" />
        <Stat label="À venir (90 j)" valeur={resume.aVenir} />
        <Stat label="Effectués (90 j)" valeur={resume.effectues} sous="fenêtre glissante" />
      </div>

      {resume.enRetard > 0 && (
        <p className="mb-5 flex items-center gap-2 rounded-xl border border-rose-400/30 bg-rose-400/10 px-4 py-3 text-sm text-rose-100">
          <AlertTriangle size={16} className="shrink-0" />
          {resume.enRetard} échéance(s) en retard dans votre agenda ci-dessous — traitez-les en premier, puis déclarez-les effectuées avec leur référence.
        </p>
      )}

      <Panneau titre="Profil réglementaire de l’entreprise" className="mb-5">
        <p className="mb-3 text-xs text-slate-500">
          Renseignez ces informations depuis vos documents officiels (immatriculation, avis d’imposition, convention avec votre comptable).
          Elles pré-remplissent vos obligations — elles ne créent aucune règle automatique.
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Champ label="Pays">
            <input className={inputCls} value={formProfil.pays} onChange={(e) => setFormProfil({ ...formProfil, pays: e.target.value })} placeholder="Ex. Mali" />
          </Champ>
          <Champ label="Juridiction / zone">
            <input className={inputCls} value={formProfil.juridiction} onChange={(e) => setFormProfil({ ...formProfil, juridiction: e.target.value })} placeholder="Ex. Bamako, UEMOA…" />
          </Champ>
          <Champ label="Forme juridique">
            <input className={inputCls} value={formProfil.formeJuridique} onChange={(e) => setFormProfil({ ...formProfil, formeJuridique: e.target.value })} placeholder="Ex. SARL, entreprise individuelle…" />
          </Champ>
          <Champ label="Régime fiscal déclaré">
            <input className={inputCls} value={formProfil.regimeFiscal} onChange={(e) => setFormProfil({ ...formProfil, regimeFiscal: e.target.value })} placeholder="Tel que notifié par l’administration" />
          </Champ>
          <Champ label="Organisme principal">
            <input className={inputCls} value={formProfil.organismePrincipal} onChange={(e) => setFormProfil({ ...formProfil, organismePrincipal: e.target.value })} placeholder="Ex. Direction générale des impôts…" />
          </Champ>
          <Champ label="Notes (comptable, échéances négociées…)">
            <input className={inputCls} value={formProfil.notes} onChange={(e) => setFormProfil({ ...formProfil, notes: e.target.value })} />
          </Champ>
        </div>
        <button type="button" className={`${btnCyan} mt-3`} onClick={() => void sauverProfil()}>Enregistrer le profil</button>
        {profil && (profil.pays || profil.formeJuridique) && (
          <p className="mt-2 text-xs text-slate-500">
            Actuel : {[profil.pays, profil.juridiction, profil.formeJuridique].filter(Boolean).join(' · ') || '—'}
          </p>
        )}
      </Panneau>

      <Panneau titre="Agenda des obligations (90 jours passés et à venir)" className="mb-5">
        {!agenda.length && (
          <Vide texte="Aucune échéance calculée : déclarez votre première obligation ci-dessous (avec sa source officielle), ou suspendues seulement. L’agenda apparaîtra dès la première déclaration." />
        )}
        {agendaParMois.map(([moisCle, liste]) => {
          const [annee, mois] = moisCle.split('-');
          return (
            <div key={moisCle} className="mb-4 last:mb-0">
              <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold capitalize text-white">
                <CalendarDays size={14} className="text-cyan-300" />
                {MOIS_FR[Number(mois) - 1]} {annee}
              </h4>
              <ul className="divide-y divide-white/[0.06]">
                {liste.map((o) => (
                  <li key={`${o.obligation.id}-${o.datePrevue}`} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
                    <span className="w-20 shrink-0">
                      <span className="block font-bold text-white">{dateFr(o.datePrevue)}</span>
                      <span className="block text-[11px] text-slate-500">{decritCadence(o.obligation).split('·')[0]}</span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-white">
                        {o.obligation.libelle}
                        {o.obligation.organisme ? <span className="font-normal text-slate-400"> — {o.obligation.organisme}</span> : null}
                      </span>
                      <span className="block text-xs text-slate-500"><LigneSource obligation={o.obligation} /></span>
                    </span>
                    <BadgeStatut texte={STATUT_OCCURRENCE_LABELS[o.statut]} ton={TON_STATUT[o.statut]} />
                    {o.statut !== 'effectue' && (
                      <button type="button" className={btnGhost} onClick={() => void marquerEffectue(o)}>
                        <Check size={13} /> Marquer effectué
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </Panneau>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panneau titre={editionObligationId ? 'Modifier l’obligation' : 'Déclarer une obligation'}>
          <form onSubmit={(e) => void sauverObligation(e)} className="space-y-3">
          <SectionFormulaire titre="L’obligation" description="Quelle échéance officielle devez-vous suivre, auprès de quel organisme ?">
            <Champ label="Libellé de l’obligation *">
              <input className={inputCls} value={formObligation.libelle} onChange={(e) => setFormObligation({ ...formObligation, libelle: e.target.value })} placeholder="Tel que nommé sur le document officiel…" required />
            </Champ>
            <div className="grid gap-3 sm:grid-cols-2">
              <Champ label="Organisme">
                <input className={inputCls} value={formObligation.organisme} onChange={(e) => setFormObligation({ ...formObligation, organisme: e.target.value })} placeholder="Administration destinataire" />
              </Champ>
              <Champ label="Pays concerné">
                <input className={inputCls} value={formObligation.pays} onChange={(e) => setFormObligation({ ...formObligation, pays: e.target.value })} placeholder={profil?.pays || 'Pays de l’entreprise'} />
              </Champ>
            </div>
            </SectionFormulaire>
            <SectionFormulaire titre="Fréquence" description="À quel rythme cette échéance revient-elle ?">
            <Champ label="Cadence déclarée">
              <select className={inputCls} value={formObligation.cadence} onChange={(e) => setFormObligation({ ...formObligation, cadence: e.target.value as Cadence })}>
                {(Object.keys(CADENCE_LABELS) as Cadence[]).map((c) => (
                  <option key={c} value={c}>{CADENCE_LABELS[c]}</option>
                ))}
              </select>
            </Champ>
            {formObligation.cadence === 'ponctuelle' && (
              <Champ label="Date unique de l’échéance *">
                <input type="date" className={inputCls} value={formObligation.dateUnique} onChange={(e) => setFormObligation({ ...formObligation, dateUnique: e.target.value })} required />
              </Champ>
            )}
            {formObligation.cadence !== 'ponctuelle' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <Champ label="Jour du mois (1 à 31) *" aide="Jour du mois où tombe l’échéance.">
                  <input type="number" min={1} max={31} className={inputCls} value={formObligation.jourDuMois} onChange={(e) => setFormObligation({ ...formObligation, jourDuMois: e.target.value })} placeholder="Ex. 15" required />
                </Champ>
                {formObligation.cadence === 'trimestrielle' && (
                  <Champ label="Premier mois du cycle">
                    <select className={inputCls} value={formObligation.moisDepart} onChange={(e) => setFormObligation({ ...formObligation, moisDepart: e.target.value })}>
                      {MOIS_FR.map((nom, i) => <option key={nom} value={i + 1}>{nom}</option>)}
                    </select>
                  </Champ>
                )}
                {formObligation.cadence === 'annuelle' && (
                  <Champ label="Mois de l’échéance">
                    <select className={inputCls} value={formObligation.moisAnnuel} onChange={(e) => setFormObligation({ ...formObligation, moisAnnuel: e.target.value })}>
                      {MOIS_FR.map((nom, i) => <option key={nom} value={i + 1}>{nom}</option>)}
                    </select>
                  </Champ>
                )}
              </div>
            )}
            <p className="text-xs text-slate-500">
              Jour 31 = dernier jour du mois dans les mois courts. Ces paramètres sont les vôtres, lus sur vos documents — l’écran ne connaît aucune règle par pays.
            </p>
            <Champ label="Source de cette échéance (où l’avez-vous lue ?)">
              <input className={inputCls} value={formObligation.source} onChange={(e) => setFormObligation({ ...formObligation, source: e.target.value })} placeholder="Ex. Portail officiel, rubrique déclarations — page « échéances »" />
            </Champ>
            <Champ label="Vérifiée le">
              <input type="date" className={inputCls} value={formObligation.verifieLe} onChange={(e) => setFormObligation({ ...formObligation, verifieLe: e.target.value })} />
            </Champ>
            <label className="flex items-center gap-2 text-sm text-slate-300">
              <input type="checkbox" checked={formObligation.suspendue} onChange={(e) => setFormObligation({ ...formObligation, suspendue: e.target.checked })} />
              Suspendre cette obligation (plus d’occurrences à venir ; l’historique est conservé)
            </label>
            <Champ label="Notes">
              <ZoneTexte className={cn(inputCls, 'min-h-14')} minRows={3} value={formObligation.notes} onChange={(e) => setFormObligation({ ...formObligation, notes: e.target.value })} />
            </Champ>
            </SectionFormulaire>
            <div className="flex items-center gap-2">
              <button type="submit" className={btnCyan}><Plus size={14} /> {editionObligationId ? 'Enregistrer l’obligation' : 'Déclarer l’obligation'}</button>
              {editionObligationId && (
                <button type="button" className={btnGhost} onClick={() => { setEditionObligationId(null); setFormObligation({ libelle: '', organisme: '', pays: '', cadence: 'mensuelle', jourDuMois: '', moisDepart: '1', moisAnnuel: '1', dateUnique: '', source: '', verifieLe: '', suspendue: false, notes: '' }); }}>Annuler</button>
              )}
            </div>
          </form>
        </Panneau>

        <Panneau titre="Vos obligations déclarées">
          {!obligations.length && <Vide texte="Aucune obligation déclarée. Commencez par la première échéance officielle que vous devez suivre (formulaire ci-contre, avec sa source)." />}
          <ul className="divide-y divide-white/[0.06] text-sm">
            {obligations.map((o) => {
              const prochaine = prochaineOccurrence(o, aujourdhui);
              return (
                <li key={o.id} className="py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-white">
                        {o.libelle}
                        {o.suspendue && <span className="ml-2 text-xs font-normal text-slate-500">(suspendue)</span>}
                      </span>
                      <span className="block text-xs text-slate-400">
                        {CADENCE_LABELS[o.cadence]} · {decritCadence(o)}
                        {o.organisme ? ` · ${o.organisme}` : ''}
                        {o.pays ? ` · ${o.pays}` : ''}
                      </span>
                      <span className="block text-xs text-slate-500">
                        {prochaine ? `Prochaine échéance calculée : ${dateFr(prochaine)}` : 'Aucune échéance à venir'}
                        {' · '}<LigneSource obligation={o} />
                      </span>
                    </span>
                    {!o.source && <BadgeStatut texte="À vérifier" ton="amber" />}
                    <button type="button" className={btnGhost} onClick={() => editerObligation(o)}><Pencil size={13} /></button>
                    <BoutonSupprimer onSupprimer={() => supprimerObligation(o)} confirmation="Supprimer cette obligation ? Son historique d’actions est conservé." />
                  </div>
                </li>
              );
            })}
          </ul>
        </Panneau>
      </div>

      <Panneau titre={editionActionId ? 'Modifier l’action' : 'Nouvelle action (déclaration, paiement, démarche…)'} className="mt-5">
        <form onSubmit={(e) => void sauverAction(e)} className="space-y-3">
        <SectionFormulaire titre="La démarche" description="Quelle obligation, pour quelle échéance, et à quel stade en est la démarche ?">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Champ label="Obligation concernée *">
              <select className={inputCls} value={formAction.obligationId} onChange={(e) => setFormAction({ ...formAction, obligationId: e.target.value })} required>
                <option value="">Choisir une obligation…</option>
                {obligations.map((o) => <option key={o.id} value={o.id}>{o.libelle}</option>)}
              </select>
            </Champ>
            <Champ label="Échéance visée *">
              <input type="date" className={inputCls} value={formAction.datePrevue} onChange={(e) => setFormAction({ ...formAction, datePrevue: e.target.value })} required />
            </Champ>
            <Champ label="Statut">
              <select className={inputCls} value={formAction.statut} onChange={(e) => setFormAction({ ...formAction, statut: e.target.value as StatutAction })}>
                {(Object.keys(STATUT_ACTION_LABELS) as StatutAction[]).map((s) => (
                  <option key={s} value={s}>{STATUT_ACTION_LABELS[s]}</option>
                ))}
              </select>
            </Champ>
            <Champ label="Réalisée le" aide="Date à laquelle la déclaration ou le paiement a réellement eu lieu.">
              <input type="date" className={inputCls} value={formAction.dateRealisation} onChange={(e) => setFormAction({ ...formAction, dateRealisation: e.target.value })} />
            </Champ>
            <Champ label="Référence (n° déclaration, quittance…)">
              <input className={inputCls} value={formAction.reference} onChange={(e) => setFormAction({ ...formAction, reference: e.target.value })} placeholder="N° d’accusé ou de dépôt" />
            </Champ>
            <Champ label="Notes">
              <input className={inputCls} value={formAction.notes} onChange={(e) => setFormAction({ ...formAction, notes: e.target.value })} />
            </Champ>
          </div>
          <PiecesJointes workspaceId={bg.workspaceId} ids={formAction.pieces} onChange={(ids) => setFormAction({ ...formAction, pieces: ids })} libelle="Justificatifs (accusé, quittance…)" />
          </SectionFormulaire>
          <div className="flex items-center gap-2">
            <button type="submit" className={btnCyan}><Plus size={14} /> {editionActionId ? 'Enregistrer l’action' : 'Ajouter à l’historique'}</button>
            {editionActionId && (
              <button type="button" className={btnGhost} onClick={() => { setEditionActionId(null); setFormAction({ obligationId: '', datePrevue: aujourdhui, statut: 'effectue', dateRealisation: aujourdhui, reference: '', notes: '', pieces: [] }); }}>Annuler</button>
            )}
          </div>
        </form>
      </Panneau>

      <Panneau titre="Historique des déclarations et actions" className="mt-5">
        {!actionsTriees.length && <Vide texte="Aucune action enregistrée : déclarez vos démarches effectuées ci-dessus (avec références et justificatifs) — elles alimentent l’agenda et les statuts." />}
        <ul className="divide-y divide-white/[0.06] text-sm">
          {actionsTriees.map((a) => {
            const obligation = obligationParId.get(a.obligationId);
            return (
              <li key={a.id} className="py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-white">
                      {obligation ? obligation.libelle : 'Obligation supprimée (historique conservé)'}
                    </span>
                    <span className="block text-xs text-slate-400">
                      Échéance visée : {a.datePrevue ? dateFr(a.datePrevue) : '—'}
                      {a.dateRealisation ? ` · réalisée le ${dateFr(a.dateRealisation)}` : ''}
                      {a.reference ? ` · réf. ${a.reference}` : ''}
                    </span>
                    {a.notes && <span className="block text-xs text-slate-500">{a.notes}</span>}
                  </span>
                  <BadgeStatut
                    texte={STATUT_ACTION_LABELS[a.statut]}
                    ton={a.statut === 'effectue' ? 'emerald' : a.statut === 'en_cours' ? 'cyan' : 'rose'}
                  />
                  <button type="button" className={btnGhost} onClick={() => editerAction(a)}><Pencil size={13} /> Modifier</button>
                  <BoutonSupprimer onSupprimer={() => supprimerAction(a)} confirmation="Supprimer cette action de l’historique ? L’échéance redeviendra non effectuée." />
                </div>
                <div className="mt-2">
                  <PiecesJointes workspaceId={bg.workspaceId} ids={a.piecesJointes} onChange={(ids) => void changerPieces(a, ids)} libelle="Justificatifs" />
                </div>
              </li>
            );
          })}
        </ul>
      </Panneau>
    </div>
  );
}
