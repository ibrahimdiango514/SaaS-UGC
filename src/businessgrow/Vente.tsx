/** Business Grow 2 — Vendre : Répondre d'abord, CRM intelligent, Tournée, Rendez-vous, Parrainage. */

import { useMemo, useState, type FormEvent } from 'react';
import { CalendarCheck, Clock3, Copy, Inbox, MapPin, Phone, Target, Trash2, Users } from 'lucide-react';
import type { BGCharge } from './data';
import { nomContact } from './data';
import {
  absencesRepetees, analyserDemandes, attenteMinutes, demandeToData,
  formatMontant, memeTelephone, normaliserTelephone, resumeParrainages, telephoneValide, trierTournee,
  type DemandeEntrante, type FeatureKey,
} from './model';
import { BadgeStatut, BoutonSupprimer, btnCyan, btnDanger, btnGhost, Champ, dateFr, duree, EntetePage, horodatage, inputCls, lienWhatsApp, Panneau, SectionFormulaire, Stat, Vide, ZoneTexte } from './ui';
import { PiecesJointes, supprimerFichiers } from './pieces-jointes';
import { cn } from '../components/ui';
import { contactDisplayName, contactToData, OPPORTUNITY_STAGES, opportunityToData, scoreContact, taskToData, todayIso, type Contact, type OpportunityStage } from '../business/crm/model';
import {
  CHAMPS_CAPTURE, joursDepuisContact, messageRelance, montantEnJeu, prospectsAPiloter,
  validerCapture, type ProspectPrioritaire,
} from '../business/crm/pilote';

const CANAUX = ['Appel manqué', 'WhatsApp', 'Passage en boutique', 'Appel entrant', 'Réseaux sociaux', 'Recommandation'] as const;

function useForm() {
  const [erreur, setErreur] = useState('');
  const [ok, setOk] = useState('');
  const lancer = async (fn: () => Promise<void>, messageOk: string) => {
    setErreur(''); setOk('');
    try { await fn(); setOk(messageOk); }
    catch (e) { setErreur(e instanceof Error ? e.message : 'Échec de l\'enregistrement.'); }
  };
  return { erreur, ok, lancer, setOk, setErreur };
}

/* ------------------------------------------------------------------ */
/* 1. Répondre d'abord                                                */
/* ------------------------------------------------------------------ */

export function RepondrePage({ bg }: { bg: BGCharge }) {
  const form = useForm();
  const [nom, setNom] = useState(''); const [tel, setTel] = useState(''); const [canal, setCanal] = useState<string>(CANAUX[1]);
  const [message, setMessage] = useState('');
  const [pieces, setPieces] = useState<string[]>([]);
  const analyse = useMemo(() => analyserDemandes(bg.demandes), [bg.demandes]);

  const capturer = async (e: FormEvent) => {
    e.preventDefault();
    const telephone = normaliserTelephone(tel);
    if (telephone && !telephoneValide(telephone)) {
      form.setErreur('Numéro de téléphone invalide : 8 à 15 chiffres, avec l’indicatif pays de préférence (ex. +223 …).');
      return;
    }
    await form.lancer(async () => {
      await bg.stores.demandes.create(demandeToData({
        nom: nom.trim(), telephone, canal, message: message.trim(),
        statut: 'en_traitement', resultat: '', creeLe: new Date().toISOString(), reponduLe: '', contactId: '',
        piecesJointes: pieces,
      }));
      setNom(''); setTel(''); setMessage(''); setPieces([]);
    }, 'Demande capturée — elle est en tête de file.');
  };

  const clore = async (d: DemandeEntrante, statut: 'repondu' | 'conclu' | 'perdu') => {
    await form.lancer(async () => {
      await bg.stores.demandes.update(d.id, demandeToData({
        nom: d.nom, telephone: d.telephone, canal: d.canal, message: d.message,
        statut, resultat: statut === 'conclu' ? 'Vente conclue' : statut === 'perdu' ? 'Perdue' : 'Répondu',
        creeLe: d.creeLe, reponduLe: new Date().toISOString(), contactId: d.contactId, piecesJointes: d.piecesJointes,
      }));
    }, 'Demande mise à jour.');
  };

  const changerPieces = async (d: DemandeEntrante, ids: string[]) => {
    await bg.stores.demandes.update(d.id, demandeToData({
      nom: d.nom, telephone: d.telephone, canal: d.canal, message: d.message,
      statut: d.statut, resultat: d.resultat, creeLe: d.creeLe, reponduLe: d.reponduLe, contactId: d.contactId,
      piecesJointes: ids,
    }));
  };

  const supprimerDemande = async (d: DemandeEntrante) => {
    await bg.stores.demandes.remove(d.id);
    await supprimerFichiers(d.piecesJointes);
  };

  return (
    <div>
      <EntetePage titre="Répondre d'abord" sousTitre="Capturez chaque demande entrante en deux gestes — appel manqué, message WhatsApp, passage au comptoir — et répondez avant que le client ne parte ailleurs." aide={<>
          Capturez la demande dès qu’elle arrive (nom, téléphone, canal, message) : elle entre dans le suivi des demandes et peut devenir une fiche client.
          L’analyse affiche le temps d’attente réel de chaque demande non traitée. Rien n’est envoyé au client automatiquement : le premier contact reste votre geste, par téléphone ou WhatsApp depuis la fiche.
        </>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="En attente" valeur={analyse.enAttente.length} sous="à traiter maintenant" />
        <Stat label="Délai médian de réponse" valeur={duree(analyse.delaiMedianMinutes)} sous="sur les demandes répondues" />
        <Stat label="Demandes capturées" valeur={analyse.total} />
        <Stat label="Conclues" valeur={bg.demandes.filter((d) => d.statut === 'conclu').length} />
      </div>
      {form.erreur && <p className="mb-4 rounded-xl border border-rose-400/30 bg-rose-400/10 px-4 py-2 text-sm text-rose-200">{form.erreur}</p>}
      {form.ok && <p className="mb-4 rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-2 text-sm text-emerald-200">{form.ok}</p>}
      <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
        <Panneau titre="Capturer une demande">
          <form onSubmit={capturer} className="space-y-3">
            <SectionFormulaire titre="Le client" description="Qui a fait la demande, et par quel canal est-elle arrivée ?">
            <Champ label="Nom du client"><input className={inputCls} value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Ex. Aïcha Diarra" required /></Champ>
            <Champ label="Téléphone / WhatsApp" aide="Numéro pour la rappeler rapidement ; format international de préférence."><input className={inputCls} value={tel} onChange={(e) => setTel(e.target.value)} placeholder="+223 …" /></Champ>
            <Champ label="Canal">
              <select className={inputCls} value={canal} onChange={(e) => setCanal(e.target.value)}>
                {CANAUX.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Champ>
            </SectionFormulaire>
            <SectionFormulaire titre="Sa demande" description="Ce que le client demande, dans ses mots si possible.">
            <Champ label="Ce qu'il demande" aide="Résumez la demande : produit, quantité souhaitée, délai."><ZoneTexte className={inputCls} minRows={4} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Produit, quantité, urgence…" /></Champ>
            <PiecesJointes workspaceId={bg.workspaceId} ids={pieces} onChange={setPieces} libelle="Capture jointe (écran, photo…)" />
            </SectionFormulaire>
            <button type="submit" className={btnCyan}><Inbox size={16} /> Capturer la demande</button>
          </form>
        </Panneau>
        <Panneau titre="File d'attente — la plus ancienne d'abord">
          {!analyse.enAttente.length && <Vide texte="Aucune demande en attente. Capturez la prochaine dès son arrivée." />}
          <ul className="divide-y divide-white/[0.06]">
            {analyse.enAttente.map((d) => {
              const attente = attenteMinutes(d);
              const wa = lienWhatsApp(d.telephone, `Bonjour ${d.nom || ''}, je reviens vers vous au sujet de votre demande${d.message ? ` : ${d.message}` : ''}.`);
              return (
                <li key={d.id} className="py-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-white">{d.nom || 'Client sans nom'} <span className="ml-1 font-normal text-slate-400">· {d.canal}</span></p>
                      <p className="break-words [overflow-wrap:anywhere] text-xs text-slate-500">{d.message || '—'} · reçue le {horodatage(d.creeLe)}{d.telephone ? ` · ${d.telephone}` : ''}</p>
                    </div>
                    <BadgeStatut texte={`Attend depuis ${duree(attente)}`} ton={attente !== null && attente > 120 ? 'amber' : 'cyan'} />
                    {wa && <a href={wa} target="_blank" rel="noreferrer" className={btnGhost}><Phone size={13} /> WhatsApp</a>}
                    <button type="button" className={btnGhost} onClick={() => void clore(d, 'repondu')}><Clock3 size={13} /> Répondu</button>
                    <button type="button" className={cn(btnGhost, 'text-emerald-200')} onClick={() => void clore(d, 'conclu')}>Conclu</button>
                    <button type="button" className={btnDanger} onClick={() => void clore(d, 'perdu')} aria-label="Marquer perdue"><Trash2 size={13} /></button>
                    <BoutonSupprimer onSupprimer={() => supprimerDemande(d)} confirmation="Supprimer cette demande et ses pièces jointes ?" />
                  </div>
                  <div className="mt-2">
                    <PiecesJointes
                      workspaceId={bg.workspaceId} ids={d.piecesJointes}
                      onChange={(ids) => void changerPieces(d, ids).catch((e) => form.setErreur(e instanceof Error ? e.message : 'Mise à jour de la fiche impossible.'))}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
          {bg.demandes.filter((d) => d.statut === 'repondu' || d.statut === 'conclu' || d.statut === 'perdu').length > 0 && (
            <details className="mt-4">
              <summary className="cursor-pointer text-xs text-slate-400">Demandes traitées ({bg.demandes.length - analyse.enAttente.length})</summary>
              <ul className="mt-2 divide-y divide-white/[0.05] text-xs text-slate-400">
                {bg.demandes.filter((d) => !analyse.enAttente.some((a) => a.id === d.id)).slice(0, 15).map((d) => (
                  <li key={d.id} className="py-1.5">{d.nom || '—'} · {d.resultat || d.statut} · répondu en {duree(d.reponduLe && d.creeLe ? (Date.parse(d.reponduLe) - Date.parse(d.creeLe)) / 60000 : null)}</li>
                ))}
              </ul>
            </details>
          )}
        </Panneau>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 16. CRM intelligent                                                */
/* ------------------------------------------------------------------ */

const STAGE_LABELS: Record<string, string> = Object.fromEntries(OPPORTUNITY_STAGES.map((s) => [s.value, s.label]));

/**
 * Pilote CRM — prospects à traiter aujourd'hui, prochaine action obligatoire
 * (planifiée par l'utilisateur ou proposée, jamais confondues), message de
 * relance prêt à copier (aucun envoi) et capture rapide validée.
 */
function PilotePanel({ bg, form }: { bg: BGCharge; form: ReturnType<typeof useForm> }) {
  const [capture, setCapture] = useState<Record<string, string>>({});
  const [copieId, setCopieId] = useState<string | null>(null);

  const prospects = useMemo<ProspectPrioritaire[]>(() => {
    const retardsParContact = new Map<string, number>();
    for (const r of bg.receivables) {
      if (r.dueDate && r.dueDate < todayIso() && !['payee', 'annulee'].includes(r.status)) {
        retardsParContact.set(r.contactId, (retardsParContact.get(r.contactId) ?? 0) + 1);
      }
    }
    return prospectsAPiloter(bg.contacts, {
      scoreDe: (c) => scoreContact(c, {
        opportunities: bg.opportunities, tasks: bg.tasks,
        overdueReceivables: retardsParContact.get(c.id) ?? 0,
      }).score,
      montantDe: (c) => montantEnJeu(c, bg.opportunities),
      daysSinceContactDe: (c) => joursDepuisContact(c),
    }, 5);
  }, [bg.contacts, bg.opportunities, bg.tasks, bg.receivables]);

  const planifier = async (p: ProspectPrioritaire) => {
    await form.lancer(async () => {
      await bg.storesCommuns.contacts.update(
        p.contact.id,
        contactToData({ ...p.contact, nextAction: p.action.libelle, nextActionAt: p.action.quand }),
      );
    }, `Action planifiée pour ${contactDisplayName(p.contact)} le ${dateFr(p.action.quand)}.`);
  };

  const copierMessage = async (p: ProspectPrioritaire) => {
    try {
      await navigator.clipboard.writeText(messageRelance(p.contact, p.action, p.contact.company));
      setCopieId(p.contact.id);
      form.setOk('Message copié — relisez-le : l’envoi reste manuel, rien n’est parti.');
    } catch {
      form.setErreur('Copie impossible dans ce navigateur : ouvrez l’aperçu du message et copiez le texte manuellement.');
    }
  };

  const enregistrerCapture = async (e: FormEvent) => {
    e.preventDefault();
    const resultat = validerCapture(capture);
    if (!resultat.valide) {
      form.setErreur(resultat.erreurs.join(' '));
      return;
    }
    const telephone = normaliserTelephone(resultat.donnees.telephone);
    if (telephone && !telephoneValide(telephone)) {
      form.setErreur('Numéro de téléphone invalide : 8 à 15 chiffres, avec l’indicatif pays de préférence (ex. +223 …).');
      return;
    }
    await form.lancer(async () => {
      const parties = resultat.donnees.nom.split(/\s+/);
      await bg.storesCommuns.contacts.create(contactToData({
        id: '', firstName: parties[0] ?? '', lastName: parties.slice(1).join(' '),
        company: resultat.donnees.entreprise, jobTitle: '',
        phone: telephone, whatsapp: telephone, email: resultat.donnees.email,
        address: '', city: '', country: '', source: 'capture-pilote',
        type: 'prospect', tags: [], notes: resultat.donnees.besoin, owner: '',
        lastContactAt: '', nextAction: '', nextActionAt: '', status: 'actif',
        createdAt: '', updatedAt: '',
      }));
      setCapture({});
    }, 'Prospect enregistré — il apparaîtra dans le pilote ci-dessus dès qu’un classement le retiendra.');
  };

  return (
    <Panneau
      titre="Pilote du jour — prochaines actions obligatoires"
      className="mb-5"
    >
      <p className="mb-3 flex items-center gap-2 text-xs text-slate-500">
        <Target size={13} className="text-cyan-300" />
        Classés par action due, montant encore en jeu puis score du CRM. « Planifier » écrit l’action proposée sur la fiche — vous gardez la main sur chaque envoi.
      </p>
      {!prospects.length && <Vide texte="Aucun prospect à piloter : tous vos contacts récents ont une action datée, ou aucun contact n’est encore enregistré." />}
      <ul className="divide-y divide-white/[0.06]">
        {prospects.map((p) => (
          <li key={p.contact.id} className="py-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-white">
                  {contactDisplayName(p.contact)}
                  {p.contact.company ? <span className="font-normal text-slate-400"> · {p.contact.company}</span> : null}
                </span>
                <span className="block text-xs text-slate-400">
                  <strong className="font-medium text-cyan-200">{p.action.libelle}</strong>
                  {' — '}{p.action.dejaPlanifiee ? `prévue le ${dateFr(p.action.quand)}` : `à planifier pour le ${dateFr(p.action.quand)}`}
                  {' · '}{p.action.pourquoi}
                </span>
              </span>
              {p.montantEnJeu !== null && (
                <span className="text-sm font-bold text-cyan-200">{formatMontant(p.montantEnJeu, bg.invoices[0]?.currency || 'XOF')}</span>
              )}
              <BadgeStatut
                texte={p.action.dejaPlanifiee ? 'Action planifiée' : 'Action à planifier'}
                ton={p.action.dejaPlanifiee ? 'emerald' : p.action.quand <= todayIso() ? 'rose' : 'amber'}
              />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {!p.action.dejaPlanifiee && (
                <button type="button" className={btnCyan} onClick={() => void planifier(p)}>Planifier cette action</button>
              )}
              <button type="button" className={btnGhost} onClick={() => void copierMessage(p)}>
                <Copy size={13} /> {copieId === p.contact.id ? 'Copié ✓' : 'Copier le message de relance'}
              </button>
              <details className="text-xs text-slate-500">
                <summary className="cursor-pointer hover:text-slate-300">Aperçu du message</summary>
                <pre className="mt-2 max-w-xl whitespace-pre-wrap rounded-xl border border-white/[0.06] bg-black/30 p-3 text-xs leading-relaxed text-slate-300">
                  {messageRelance(p.contact, p.action, p.contact.company)}
                </pre>
              </details>
            </div>
          </li>
        ))}
      </ul>

      <form onSubmit={(e) => void enregistrerCapture(e)} className="mt-4 border-t border-white/[0.06] pt-4">
        <h4 className="mb-2 text-sm font-semibold text-white">Capture rapide d’un prospect</h4>
        <p className="mb-3 text-xs text-slate-500">Le nom suffit ; le reste est optionnel. Rien n’est enregistré sans votre clic — et l’e-mail, s’il est saisi, est seulement vérifié en forme.</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {CHAMPS_CAPTURE.map((champ) => (
            <Champ key={champ.nom} label={champ.label + (champ.obligatoire ? ' *' : '')}>
              {champ.type === 'textarea' ? (
                <ZoneTexte className={cn(inputCls, 'min-h-16')} minRows={4}
                  value={capture[champ.nom] ?? ''}
                  onChange={(e) => setCapture({ ...capture, [champ.nom]: e.target.value })}
                  placeholder={champ.nom === 'besoin' ? 'Ce que la personne recherche…' : undefined} />
              ) : (
                <input className={inputCls} type={champ.type}
                  value={capture[champ.nom] ?? ''}
                  onChange={(e) => setCapture({ ...capture, [champ.nom]: e.target.value })}
                  placeholder={champ.nom === 'telephone' ? '+223 …' : undefined} />
              )}
            </Champ>
          ))}
        </div>
        <button type="submit" className={`${btnCyan} mt-3`}>Enregistrer le prospect</button>
      </form>
    </Panneau>
  );
}

export function CrmPage({ bg, aller }: { bg: BGCharge; aller: (f: FeatureKey) => void }) {
  const form = useForm();
  const [recherche, setRecherche] = useState('');
  const [selectionne, setSelectionne] = useState<string | null>(null);
  const [nom, setNom] = useState(''); const [tel, setTel] = useState(''); const [ville, setVille] = useState('');
  const [type, setType] = useState<'prospect' | 'client'>('prospect');
  const [tacheTitre, setTacheTitre] = useState('');
  const [telFiche, setTelFiche] = useState('');

  const filtres = useMemo(() => {
    const q = recherche.trim().toLowerCase();
    return bg.contacts.filter((c) => !q || `${c.firstName} ${c.lastName} ${c.company} ${c.email} ${c.phone} ${c.city}`.toLowerCase().includes(q));
  }, [bg.contacts, recherche]);
  const fiche: Contact | undefined = bg.contacts.find((c) => c.id === selectionne);
  const aRisque = useMemo(() => bg.contacts.filter((c) => {
    const jours = c.lastContactAt ? Math.floor((Date.now() - Date.parse(`${c.lastContactAt}T00:00:00Z`)) / 86400000) : null;
    return (jours !== null && jours >= 60 && c.status === 'actif') || bg.receivables.some((r) => r.contactId === c.id && r.dueDate && r.dueDate < todayIso() && !['payee', 'annulee'].includes(r.status));
  }), [bg.contacts, bg.receivables]);

  const creerContact = async (e: FormEvent) => {
    e.preventDefault();
    const telephone = normaliserTelephone(tel);
    if (telephone && !telephoneValide(telephone)) {
      form.setErreur('Numéro de téléphone invalide : 8 à 15 chiffres, avec l’indicatif pays de préférence (ex. +223 …).');
      return;
    }
    if (telephone) {
      const doublon = bg.contacts.find((c) => memeTelephone(c.phone, telephone) || memeTelephone(c.whatsapp, telephone));
      if (doublon) {
        form.setErreur(`Ce numéro est déjà enregistré sur la fiche de ${contactDisplayName(doublon)}. Ouvrez cette fiche plutôt que d’en créer une seconde.`);
        return;
      }
    }
    await form.lancer(async () => {
      const parties = nom.trim().split(/\s+/);
      await bg.storesCommuns.contacts.create(contactToData({
        id: '', firstName: parties[0] ?? '', lastName: parties.slice(1).join(' '), company: '', jobTitle: '',
        phone: telephone, whatsapp: telephone, email: '', address: '', city: ville.trim(), country: '', source: 'saisie',
        type, tags: [], notes: '', owner: '', lastContactAt: '', nextAction: '', nextActionAt: '', status: 'actif',
        createdAt: '', updatedAt: '',
      }));
      setNom(''); setTel(''); setVille('');
    }, 'Fiche client créée.');
  };

  const enregistrerTelephone = async (contact: Contact, brut: string) => {
    const telephone = normaliserTelephone(brut);
    if (telephone && !telephoneValide(telephone)) {
      form.setErreur('Numéro de téléphone invalide : 8 à 15 chiffres, avec l’indicatif pays de préférence (ex. +223 …).');
      return;
    }
    if (telephone) {
      const doublon = bg.contacts.find((c) => c.id !== contact.id && (memeTelephone(c.phone, telephone) || memeTelephone(c.whatsapp, telephone)));
      if (doublon) {
        form.setErreur(`Ce numéro est déjà sur la fiche de ${contactDisplayName(doublon)}.`);
        return;
      }
    }
    await form.lancer(async () => {
      await bg.storesCommuns.contacts.update(contact.id, contactToData({ ...contact, phone: telephone, whatsapp: telephone }));
    }, 'Numéro enregistré sur la fiche.');
  };

  const planifierTache = async (contact: Contact) => {
    if (!tacheTitre.trim()) return;
    await form.lancer(async () => {
      await bg.storesCommuns.tasks.create(taskToData({
        id: '', title: tacheTitre.trim(), type: 'suivi', contactId: contact.id, opportunityId: '', owner: contact.owner,
        priority: 'normale', dueDate: todayIso(), dueTime: '', status: 'a_faire', notes: '', outcome: '',
        nextAction: '', nextActionAt: '', completedAt: '', createdAt: '', updatedAt: '',
      }));
      setTacheTitre('');
    }, 'Prochaine action planifiée dans le CRM.');
  };

  return (
    <div>
      <EntetePage titre="CRM intelligent" sousTitre="Vos clients et prospects : fiches, historique d'achats, pipeline, prochaines actions et clients à risque — le centre de la relation client."
        aide={<>
          Chaque fiche client rassemble coordonnées, historique d’achats et prochaines actions. Le score et les alertes « à risque » sont calculés depuis vos enregistrements (récence, montants, échéances).
          Ouvrez une fiche pour voir le détail avant d’agir ; l’agent peut préparer une relance, vous confirmez avant tout envoi.
        </>}
        action={(
          <div className="flex items-center gap-2">
            <BadgeStatut texte={bg.sync.mode === 'direct' ? 'Synchronisation directe' : 'Actualisation automatique'} ton={bg.sync.mode === 'direct' ? 'emerald' : 'cyan'} />
            {bg.sync.derniereMaj && <span className="text-xs text-slate-500">maj {horodatage(bg.sync.derniereMaj)}</span>}
          </div>
        )} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Contacts" valeur={bg.contacts.length} />
        <Stat label="Clients" valeur={bg.contacts.filter((c) => c.type === 'client').length} />
        <Stat label="Opportunités ouvertes" valeur={bg.opportunities.filter((o) => ['nouveau', 'contacte', 'qualifie', 'besoin', 'proposition', 'negociation'].includes(o.stage)).length} />
        <Stat label="Clients à risque / inactifs" valeur={aRisque.length} sous="relance recommandée" />
      </div>
      {form.erreur && <p className="mb-4 rounded-xl border border-rose-400/30 bg-rose-400/10 px-4 py-2 text-sm text-rose-200">{form.erreur}</p>}
      {form.ok && <p className="mb-4 rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-2 text-sm text-emerald-200">{form.ok}</p>}
      <PilotePanel bg={bg} form={form} />
      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        <div className="space-y-5">
          <Panneau>
            <div className="mb-3 flex flex-wrap gap-2">
              <input className={cn(inputCls, 'min-w-48 flex-1')} value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Rechercher un client, une ville, un téléphone…" />
              {aRisque.length > 0 && <BadgeStatut texte={`${aRisque.length} à relancer`} ton="amber" />}
            </div>
            {!filtres.length && <Vide texte="Aucun contact ne correspond. Créez votre première fiche à droite." />}
            <ul className="divide-y divide-white/[0.06]">
              {filtres.slice(0, 80).map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => { setSelectionne(c.id); setTelFiche(c.phone || ''); }} className={cn('flex w-full flex-wrap items-center gap-3 py-2.5 text-left', fiche?.id === c.id && 'text-cyan-200')}>
                    <Users size={16} className="text-cyan-300" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-white">{contactDisplayName(c)}</span>
                      <span className="block text-xs text-slate-500">{c.type === 'client' ? 'Client' : 'Prospect'} · {c.city || '—'} · {c.phone || c.email || '—'}</span>
                    </span>
                    {c.nextActionAt && <BadgeStatut texte={`Action le ${dateFr(c.nextActionAt)}`} ton="cyan" />}
                    {aRisque.some((r) => r.id === c.id) && <BadgeStatut texte="À risque" ton="amber" />}
                  </button>
                </li>
              ))}
            </ul>
          </Panneau>
          <Panneau titre="Pipeline commercial">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {OPPORTUNITY_STAGES.filter((s) => s.open).map((stage) => {
                const des = bg.opportunities.filter((o) => o.stage === stage.value);
                return (
                  <div key={stage.value} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                    <p className="text-xs font-semibold text-slate-300">{stage.label} <span className="text-slate-500">({des.length})</span></p>
                    <ul className="mt-2 space-y-1.5">
                      {des.slice(0, 5).map((o) => (
                        <li key={o.id} className="rounded-lg bg-white/[0.03] px-2 py-1.5 text-xs">
                          <span className="block truncate text-white">{o.title}</span>
                          <span className="text-slate-500">{o.amount !== null ? formatMontant(o.amount, o.currency) : '—'} · {nomContact(bg.contacts, o.contactId)}</span>
                          <select className="mt-1 w-full rounded bg-slate-900 px-1 py-0.5 text-[11px] text-slate-300"
                            value={o.stage}
                            onChange={async (e) => { await bg.storesCommuns.opportunities.update(o.id, opportunityToData({ ...o, stage: e.target.value as OpportunityStage })); }}
                            aria-label={`Avancer ${o.title}`}>
                            {OPPORTUNITY_STAGES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                          </select>
                        </li>
                      ))}
                      {!des.length && <li className="text-[11px] text-slate-600">Aucune</li>}
                    </ul>
                  </div>
                );
              })}
            </div>
          </Panneau>
        </div>
        <div className="space-y-5">
          <Panneau titre="Nouvelle fiche">
            <form onSubmit={creerContact} className="space-y-3">
              <Champ label="Nom" requis aide="Nom et prénom d’une personne, ou raison sociale d’une entreprise."><input className={inputCls} value={nom} onChange={(e) => setNom(e.target.value)} required placeholder="Nom et prénom ou entreprise" /></Champ>
              <Champ label="Téléphone" aide="Numéro joignable, de préférence au format international."><input className={inputCls} value={tel} onChange={(e) => setTel(e.target.value)} placeholder="+223 …" /></Champ>
              <Champ label="Ville" aide="Ville ou zone d’activité principale du contact."><input className={inputCls} value={ville} onChange={(e) => setVille(e.target.value)} placeholder="Bamako…" /></Champ>
              <Champ label="Type">
                <select className={inputCls} value={type} onChange={(e) => setType(e.target.value as 'prospect' | 'client')}>
                  <option value="prospect">Prospect</option><option value="client">Client</option>
                </select>
              </Champ>
              <button type="submit" className={btnCyan}>Créer la fiche</button>
            </form>
          </Panneau>
          {fiche ? (
            <Panneau titre="Fiche client">
              <p className="text-base font-bold text-white">{contactDisplayName(fiche)}</p>
              <p className="mt-1 text-xs text-slate-400">{fiche.phone || '—'} · {fiche.email || '—'} · {fiche.city || '—'}</p>
              <div className="mt-3 flex gap-2">
                <input className={cn(inputCls, 'flex-1')} value={telFiche} onChange={(e) => setTelFiche(e.target.value)} placeholder="Téléphone / WhatsApp (+223 …)" aria-label="Numéro de téléphone du contact" />
                <button type="button" className={btnGhost} onClick={() => void enregistrerTelephone(fiche, telFiche)}>Enregistrer le numéro</button>
              </div>
              <div className="mt-2">
                <BoutonSupprimer
                  onSupprimer={async () => { await bg.storesCommuns.contacts.remove(fiche.id); setSelectionne(null); }}
                  confirmation="Supprimer définitivement cette fiche contact ?"
                />
              </div>
              {fiche.nextAction && <p className="mt-3 rounded-xl bg-cyan-400/10 px-3 py-2 text-xs text-cyan-100">Prochaine action : {fiche.nextAction}{fiche.nextActionAt ? ` (${dateFr(fiche.nextActionAt)})` : ''}</p>}
              <div className="mt-3 space-y-2 text-xs text-slate-400">
                <p>Factures : {bg.invoices.filter((f) => f.contactId === fiche.id).length} · Créances ouvertes : {bg.receivables.filter((r) => r.contactId === fiche.id && !['payee', 'annulee'].includes(r.status)).length}</p>
                <p>Opportunités : {bg.opportunities.filter((o) => o.contactId === fiche.id).map((o) => `${o.title} (${STAGE_LABELS[o.stage] ?? o.stage})`).join(' · ') || 'aucune'}</p>
                <p>Activités récentes : {bg.activities.filter((a) => a.contactId === fiche.id).slice(0, 3).map((a) => a.summary).join(' · ') || 'aucune'}</p>
              </div>
              <div className="mt-4 flex gap-2">
                <input className={cn(inputCls, 'flex-1')} value={tacheTitre} onChange={(e) => setTacheTitre(e.target.value)} placeholder="Prochaine action (relance, appel…)" />
                <button type="button" className={btnCyan} onClick={() => void planifierTache(fiche)}>Planifier</button>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" className={btnGhost} onClick={() => aller('repondre')}>Demandes</button>
                <button type="button" className={btnGhost} onClick={() => aller('tournee')}>Tournée</button>
                <button type="button" className={btnGhost} onClick={() => aller('rendez-vous')}>Rendez-vous</button>
                <button type="button" className={btnGhost} onClick={() => aller('accords')}>Accords</button>
                <button type="button" className={btnGhost} onClick={() => aller('parrainage')}>Parrainage</button>
              </div>
            </Panneau>
          ) : (
            <Panneau><Vide texte="Sélectionnez un contact pour voir sa fiche complète : achats, opportunités, activités et prochaines actions." /></Panneau>
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 5. Tournée commerciale                                             */
/* ------------------------------------------------------------------ */

export function TourneePage({ bg }: { bg: BGCharge }) {
  const form = useForm();
  const [contactId, setContactId] = useState(''); const [nomLibre, setNomLibre] = useState('');
  const [zone, setZone] = useState(''); const [repere, setRepere] = useState(''); const [ville, setVille] = useState('');
  const [jour, setJour] = useState(todayIso());
  const [pieces, setPieces] = useState<string[]>([]);
  const [encaisseSaisi, setEncaisseSaisi] = useState<Record<string, string>>({});
  const duJour = useMemo(() => trierTournee(bg.visites.filter((v) => v.jour === jour)), [bg.visites, jour]);

  const ajouter = async (e: FormEvent) => {
    e.preventDefault();
    await form.lancer(async () => {
      const contact = bg.contacts.find((c) => c.id === contactId);
      await bg.stores.visites.create({
        jour, contactId, nom: contact ? contactDisplayName(contact) : nomLibre.trim(), zone: zone.trim(),
        repere: repere.trim(), ville: ville.trim(), statut: 'planifiee', commandeRef: '', encaissement: null, note: '',
        piecesJointes: pieces,
      });
      setContactId(''); setNomLibre(''); setRepere(''); setPieces([]);
    }, 'Visite ajoutée à la tournée.');
  };

  const supprimerVisite = async (id: string, ids: string[]) => {
    await bg.stores.visites.remove(id);
    await supprimerFichiers(ids);
  };

  const maj = async (id: string, patch: Record<string, unknown>) => {
    const v = bg.visites.find((x) => x.id === id);
    if (!v) return;
    await form.lancer(async () => { await bg.stores.visites.update(id, { ...v, ...patch, encaissement: patch.encaissement ?? v.encaissement }); }, 'Tournée mise à jour.');
  };

  return (
    <div>
      <EntetePage titre="Tournée commerciale" sousTitre="Organisez les visites du jour par zone, encaissez sur place et rendez compte le soir. L'adresse se saisit en texte et repère — aucun itinéraire n'est promis." aide={<>
          Composez la tournée du jour, saisissez les adresses en texte libre (aucun itinéraire n’est calculé), pointez les visites et enregistrez les encaissements sur place.
          Le compte rendu du soir s’appuie sur vos pointages réels : ce qui est fait, ce qui reste, ce qui a été encaissé.
        </>} />
      {form.erreur && <p className="mb-4 rounded-xl border border-rose-400/30 bg-rose-400/10 px-4 py-2 text-sm text-rose-200">{form.erreur}</p>}
      {form.ok && <p className="mb-4 rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-2 text-sm text-emerald-200">{form.ok}</p>}
      <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
        <Panneau titre="Ajouter une visite">
          <form onSubmit={ajouter} className="space-y-3">
          <SectionFormulaire titre="Qui visiter" description="Le client à visiter ce jour-là, depuis le CRM ou en nom libre.">
            <Champ label="Client (CRM)">
              <select className={inputCls} value={contactId} onChange={(e) => setContactId(e.target.value)}>
                <option value="">— Nom libre ci-dessous —</option>
                {bg.contacts.map((c) => <option key={c.id} value={c.id}>{contactDisplayName(c)}</option>)}
              </select>
            </Champ>
            {!contactId && <Champ label="Ou nom libre"><input className={inputCls} value={nomLibre} onChange={(e) => setNomLibre(e.target.value)} placeholder="Nom du client visité" /></Champ>}
            </SectionFormulaire>
            <SectionFormulaire titre="L’adresse de la visite" description="Où se rendre, et quel jour ?">
            <Champ label="Zone de tournée" aide="Zone ou marché où se trouve le client."><input className={inputCls} value={zone} onChange={(e) => setZone(e.target.value)} placeholder="Ex. Marché central, rue 12…" required /></Champ>
            <Champ label="Repère d'adresse"><input className={inputCls} value={repere} onChange={(e) => setRepere(e.target.value)} placeholder="Près de la mosquée, 3ᵉ boutique…" /></Champ>
            <Champ label="Ville"><input className={inputCls} value={ville} onChange={(e) => setVille(e.target.value)} /></Champ>
            <Champ label="Jour" aide="Jour prévu de la visite."><input type="date" className={inputCls} value={jour} onChange={(e) => setJour(e.target.value)} required /></Champ>
            <PiecesJointes workspaceId={bg.workspaceId} ids={pieces} onChange={setPieces} libelle="Photo / document de la visite" />
            </SectionFormulaire>
            <button type="submit" className={btnCyan}><MapPin size={15} /> Ajouter à la tournée</button>
          </form>
        </Panneau>
        <Panneau titre={`Tournée du ${dateFr(jour)}`}>
          <div className="mb-3 flex items-center gap-2">
            <span className="text-xs text-slate-400">Voir un autre jour :</span>
            <input type="date" className={cn(inputCls, 'w-44')} value={jour} onChange={(e) => setJour(e.target.value)} />
            <BadgeStatut texte={`${duJour.filter((v) => v.statut === 'faite').length}/${duJour.length} faites`} ton="cyan" />
          </div>
          {!duJour.length && <Vide texte="Aucune visite ce jour-là. Ajoutez-en une depuis le formulaire." />}
          <ol className="divide-y divide-white/[0.06]">
            {duJour.map((v, i) => (
              <li key={v.id} className="py-3">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-cyan-400/15 text-xs font-bold text-cyan-200">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-white">{v.nom || '—'} <span className="font-normal text-slate-400">· {v.zone}</span></p>
                    <p className="break-words [overflow-wrap:anywhere] text-xs text-slate-500">{v.repere || v.ville || '—'}{v.commandeRef ? ` · commande ${v.commandeRef}` : ''}</p>
                  </div>
                  {v.statut === 'faite' && <BadgeStatut texte={v.encaissement !== null ? `Encaissé ${formatMontant(v.encaissement)}` : 'Fait'} ton="emerald" />}
                  {v.statut === 'planifiee' && (
                    <>
                      <input className={cn(inputCls, 'min-w-44 flex-1')} inputMode="decimal" placeholder="Encaissé" value={encaisseSaisi[v.id] ?? ''}
                        onChange={(e) => setEncaisseSaisi({ ...encaisseSaisi, [v.id]: e.target.value })} aria-label="Montant encaissé" />
                      <button type="button" className={btnCyan} onClick={() => void maj(v.id, { statut: 'faite', encaissement: encaisseSaisi[v.id] ? Number(encaisseSaisi[v.id].replace(',', '.')) : null })}>Marquer fait</button>
                      <button type="button" className={btnDanger} onClick={() => void maj(v.id, { statut: 'annulee' })}>Annuler</button>
                    </>
                  )}
                  {v.statut === 'annulee' && <BadgeStatut texte="Annulée" ton="rose" />}
                  <BoutonSupprimer onSupprimer={() => supprimerVisite(v.id, v.piecesJointes)} confirmation="Supprimer cette visite et ses pièces jointes ?" />
                </div>
                <div className="mt-2">
                  <PiecesJointes
                    workspaceId={bg.workspaceId} ids={v.piecesJointes}
                    onChange={(ids) => void maj(v.id, { piecesJointes: ids })}
                  />
                </div>
              </li>
            ))}
          </ol>
        </Panneau>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 10. Rendez-vous tenus                                              */
/* ------------------------------------------------------------------ */

export function RendezVousPage({ bg }: { bg: BGCharge }) {
  const form = useForm();
  const [contactId, setContactId] = useState(''); const [date, setDate] = useState(todayIso());
  const [heure, setHeure] = useState(''); const [motif, setMotif] = useState('');
  const [pieces, setPieces] = useState<string[]>([]);
  const [filtreJour, setFiltreJour] = useState(todayIso());
  const liste = useMemo(() => bg.rendezVous.filter((r) => r.date === filtreJour)
    .sort((a, b) => a.heure.localeCompare(b.heure)), [bg.rendezVous, filtreJour]);
  const absents = useMemo(() => absencesRepetees(bg.rendezVous), [bg.rendezVous]);

  const ajouter = async (e: FormEvent) => {
    e.preventDefault();
    await form.lancer(async () => {
      const contact = bg.contacts.find((c) => c.id === contactId);
      await bg.stores.rendezVous.create({
        contactId, nom: contact ? contactDisplayName(contact) : '', date, heure, motif: motif.trim(),
        statut: 'prevu', rappeleLe: '', piecesJointes: pieces,
      });
      setMotif(''); setHeure(''); setPieces([]);
    }, 'Rendez-vous créé.');
  };

  const changerPieces = async (id: string, ids: string[]) => {
    const r = bg.rendezVous.find((x) => x.id === id);
    if (!r) return;
    await form.lancer(async () => { await bg.stores.rendezVous.update(id, { ...r, piecesJointes: ids }); }, 'Pièces jointes mises à jour.');
  };

  const supprimerRdv = async (id: string, ids: string[]) => {
    await bg.stores.rendezVous.remove(id);
    await supprimerFichiers(ids);
  };

  const majStatut = async (id: string, statut: string, rappeleLe = '') => {
    const r = bg.rendezVous.find((x) => x.id === id);
    if (!r) return;
    await form.lancer(async () => { await bg.stores.rendezVous.update(id, { ...r, statut, rappeleLe: rappeleLe || r.rappeleLe }); }, 'Rendez-vous mis à jour.');
  };

  return (
    <div>
      <EntetePage titre="Rendez-vous tenus" sousTitre="Confirmez par WhatsApp, rappelez la veille, suivez honoré ou absent. Les absents répétés sont signalés pour protéger vos créneaux." aide={<>
          Créez le rendez-vous, confirmez avec le client (lien WhatsApp pré-rempli), rappelez la veille, puis marquez « honoré » ou « absent ».
          Un client absent à plusieurs reprises est signalé pour protéger vos créneaux futurs.
        </>} />
      {form.erreur && <p className="mb-4 rounded-xl border border-rose-400/30 bg-rose-400/10 px-4 py-2 text-sm text-rose-200">{form.erreur}</p>}
      {form.ok && <p className="mb-4 rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-2 text-sm text-emerald-200">{form.ok}</p>}
      {absents.length > 0 && (
        <p className="mb-4 rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-2 text-sm text-amber-100">
          Absences répétées : {absents.map((a) => `${a.nom} (${a.absences}×)`).join(' · ')} — pensez à une confirmation plus stricte.
        </p>
      )}
      <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
        <Panneau titre="Nouveau rendez-vous">
          <form onSubmit={ajouter} className="space-y-3">
          <SectionFormulaire titre="Le rendez-vous" description="Avec quel client, et à quel moment ?">
            <Champ label="Client">
              <select className={inputCls} value={contactId} onChange={(e) => setContactId(e.target.value)} required>
                <option value="">Choisir un client…</option>
                {bg.contacts.map((c) => <option key={c.id} value={c.id}>{contactDisplayName(c)}</option>)}
              </select>
            </Champ>
            <div className="grid gap-2 sm:grid-cols-2">
              <Champ label="Date"><input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} required /></Champ>
              <Champ label="Heure"><input type="time" className={inputCls} value={heure} onChange={(e) => setHeure(e.target.value)} /></Champ>
            </div>
            </SectionFormulaire>
            <SectionFormulaire titre="Objet du rendez-vous" description="Ce qui sera traité pendant le rendez-vous.">
            <Champ label="Motif"><input className={inputCls} value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="Remise, démonstration, signature…" /></Champ>
            <PiecesJointes workspaceId={bg.workspaceId} ids={pieces} onChange={setPieces} libelle="Document du rendez-vous" />
            </SectionFormulaire>
            <button type="submit" className={btnCyan}><CalendarCheck size={15} /> Créer le rendez-vous</button>
          </form>
        </Panneau>
        <Panneau titre={`Agenda du ${dateFr(filtreJour)}`}>
          <div className="mb-3 flex items-center gap-2">
            <input type="date" className={cn(inputCls, 'w-44')} value={filtreJour} onChange={(e) => setFiltreJour(e.target.value)} />
            <BadgeStatut texte={`${liste.filter((r) => r.statut === 'honore').length} honoré(s)`} ton="emerald" />
            <BadgeStatut texte={`${liste.filter((r) => r.statut === 'absent').length} absent(s)`} ton="rose" />
          </div>
          {!liste.length && <Vide texte="Aucun rendez-vous ce jour-là." />}
          <ul className="divide-y divide-white/[0.06]">
            {liste.map((r) => {
              const contact = bg.contacts.find((c) => c.id === r.contactId);
              const wa = contact ? lienWhatsApp(contact.whatsapp || contact.phone, `Bonjour ${contactDisplayName(contact)}, je vous confirme notre rendez-vous du ${dateFr(r.date)}${r.heure ? ` à ${r.heure}` : ''}${r.motif ? ` (${r.motif})` : ''}. Merci de me confirmer votre présence.`) : null;
              return (
                <li key={r.id} className="py-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-sm font-bold text-cyan-200">{r.heure || '--:--'}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-white">{r.nom || (contact ? contactDisplayName(contact) : '—')}</p>
                      <p className="truncate text-xs text-slate-500">{r.motif || '—'}{r.rappeleLe ? ' · rappelé ✓' : ''}</p>
                    </div>
                    {r.statut === 'prevu' && <BadgeStatut texte="Prévu" ton="neutre" />}
                    {r.statut === 'confirme' && <BadgeStatut texte="Confirmé" ton="cyan" />}
                    {r.statut === 'honore' && <BadgeStatut texte="Honoré" ton="emerald" />}
                    {r.statut === 'absent' && <BadgeStatut texte="Absent" ton="rose" />}
                    {r.statut === 'prevu' && wa && <a className={btnGhost} href={wa} target="_blank" rel="noreferrer" onClick={() => void majStatut(r.id, 'confirme', new Date().toISOString())}><Phone size={13} /> Confirmer</a>}
                    {(r.statut === 'prevu' || r.statut === 'confirme') && (
                      <>
                        <button type="button" className={btnGhost} onClick={() => void majStatut(r.id, 'honore')}>Honoré</button>
                        <button type="button" className={btnDanger} onClick={() => void majStatut(r.id, 'absent')}>Absent</button>
                      </>
                    )}
                    <BoutonSupprimer onSupprimer={() => supprimerRdv(r.id, r.piecesJointes)} confirmation="Supprimer ce rendez-vous et ses pièces jointes ?" />
                  </div>
                  <div className="mt-2">
                    <PiecesJointes
                      workspaceId={bg.workspaceId} ids={r.piecesJointes}
                      onChange={(ids) => void changerPieces(r.id, ids)}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </Panneau>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 14. Parrainage mesuré                                              */
/* ------------------------------------------------------------------ */

export function ParrainagePage({ bg }: { bg: BGCharge }) {
  const form = useForm();
  const [prescripteurId, setPrescripteurId] = useState(''); const [filleulNom, setFilleulNom] = useState('');
  const [montant, setMontant] = useState(''); const [devise, setDevise] = useState('XOF');
  const [pieces, setPieces] = useState<string[]>([]);
  const resume = useMemo(() => resumeParrainages(bg.parrainages), [bg.parrainages]);

  const ajouter = async (e: FormEvent) => {
    e.preventDefault();
    await form.lancer(async () => {
      const prescripteur = bg.contacts.find((c) => c.id === prescripteurId);
      await bg.stores.parrainages.create({
        prescripteurId, prescripteurNom: prescripteur ? contactDisplayName(prescripteur) : '',
        filleulId: '', filleulNom: filleulNom.trim(), statut: 'nouveau',
        montant: montant ? Number(montant.replace(',', '.')) : null, devise, date: todayIso(),
        piecesJointes: pieces,
      });
      setFilleulNom(''); setMontant(''); setPieces([]);
    }, 'Parrainage enregistré.');
  };

  const majStatut = async (id: string, statut: 'converti' | 'client' | 'nouveau') => {
    const p = bg.parrainages.find((x) => x.id === id);
    if (!p) return;
    await form.lancer(async () => { await bg.stores.parrainages.update(id, { ...p, statut }); }, 'Parrainage mis à jour.');
  };

  const changerPieces = async (id: string, ids: string[]) => {
    const p = bg.parrainages.find((x) => x.id === id);
    if (!p) return;
    await form.lancer(async () => { await bg.stores.parrainages.update(id, { ...p, piecesJointes: ids }); }, 'Pièces jointes mises à jour.');
  };

  const supprimerParrainage = async (id: string, ids: string[]) => {
    await bg.stores.parrainages.remove(id);
    await supprimerFichiers(ids);
  };

  return (
    <div>
      <EntetePage titre="Parrainage mesuré" sousTitre="Notez qui vous recommande à qui, et comptez les ventes réellement issues du bouche-à-oreille — votre canal le moins cher." aide={<>
          Notez le parrain et le filleul à chaque recommandation ; les ventes issues d’un parrainage sont comptées depuis vos factures réelles.
          Aucune récompense n’est versée automatiquement : ce calcul sert à décider, pas à payer.
        </>} />
      {form.erreur && <p className="mb-4 rounded-xl border border-rose-400/30 bg-rose-400/10 px-4 py-2 text-sm text-rose-200">{form.erreur}</p>}
      {form.ok && <p className="mb-4 rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-2 text-sm text-emerald-200">{form.ok}</p>}
      <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
        <Panneau titre="Enregistrer un parrainage">
          <form onSubmit={ajouter} className="space-y-3">
          <SectionFormulaire titre="Le parrainage" description="Qui recommande qui ?">
            <Champ label="Prescripteur (client existant)">
              <select className={inputCls} value={prescripteurId} onChange={(e) => setPrescripteurId(e.target.value)} required>
                <option value="">Choisir…</option>
                {bg.contacts.map((c) => <option key={c.id} value={c.id}>{contactDisplayName(c)}</option>)}
              </select>
            </Champ>
            <Champ label="Personne recommandée"><input className={inputCls} value={filleulNom} onChange={(e) => setFilleulNom(e.target.value)} required placeholder="Nom du nouveau client" /></Champ>
            </SectionFormulaire>
            <SectionFormulaire titre="Montant conclu" description="Si la personne recommandée est déjà devenue cliente.">
            <div className="grid gap-2 sm:grid-cols-[1fr_120px]">
              <Champ label="Montant conclu (si déjà vendu)" aide="Montant de la première vente conclue grâce à ce parrainage ; vide si rien n’a encore été vendu."><input className={inputCls} inputMode="decimal" value={montant} onChange={(e) => setMontant(e.target.value)} placeholder="0" /></Champ>
              <Champ label="Devise"><input className={inputCls} value={devise} onChange={(e) => setDevise(e.target.value.toUpperCase())} /></Champ>
            </div>
            <PiecesJointes workspaceId={bg.workspaceId} ids={pieces} onChange={setPieces} libelle="Note ou document joint" />
            </SectionFormulaire>
            <button type="submit" className={btnCyan}>Enregistrer</button>
          </form>
        </Panneau>
        <div className="space-y-5">
          <Panneau titre="Vos meilleurs prescripteurs">
            {!resume.length && <Vide texte="Aucun parrainage enregistré pour l'instant." />}
            <ul className="divide-y divide-white/[0.06]">
              {resume.map((r) => (
                <li key={r.prescripteur} className="flex items-center gap-3 py-2.5 text-sm">
                  <span className="flex-1 font-semibold text-white">{r.prescripteur}</span>
                  <span className="text-slate-400">{r.filleuls} filleul(s) · {r.convertis} converti(s)</span>
                  <span className="font-semibold text-cyan-200">{formatMontant(r.montant)}</span>
                </li>
              ))}
            </ul>
          </Panneau>
          <Panneau titre="Parrainages récents">
            {!bg.parrainages.length && <Vide texte="Rien à afficher." />}
            <ul className="divide-y divide-white/[0.06]">
              {bg.parrainages.slice(0, 20).map((p) => (
                <li key={p.id} className="py-2.5 text-sm">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="min-w-0 flex-1 truncate text-slate-200">{p.prescripteurNom || '—'} → <strong className="text-white">{p.filleulNom}</strong></span>
                    <BadgeStatut texte={p.statut === 'client' ? 'Client' : p.statut === 'converti' ? 'Converti' : 'Nouveau'} ton={p.statut === 'nouveau' ? 'amber' : 'emerald'} />
                    {p.statut === 'nouveau' && <button type="button" className={btnGhost} onClick={() => void majStatut(p.id, 'converti')}>Marquer vendu</button>}
                    {p.statut === 'converti' && <button type="button" className={btnGhost} onClick={() => void majStatut(p.id, 'client')}>Devenu client</button>}
                    <BoutonSupprimer onSupprimer={() => supprimerParrainage(p.id, p.piecesJointes)} confirmation="Supprimer ce parrainage et ses pièces jointes ?" />
                  </div>
                  <div className="mt-2">
                    <PiecesJointes
                      workspaceId={bg.workspaceId} ids={p.piecesJointes}
                      onChange={(ids) => void changerPieces(p.id, ids)}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </Panneau>
        </div>
      </div>
    </div>
  );
}

