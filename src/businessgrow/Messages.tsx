/**
 * Business Grow — Modèles de messages commerciaux.
 *
 * Bibliothèque de messages prêts à personnaliser (11 scénarios × WhatsApp,
 * SMS, e-mail), variables remplies depuis le CRM (client, produit, document,
 * montants, dates). L'utilisateur peut enregistrer ses propres versions,
 * persistées dans le workspace (`bg2_message_templates`) ; elles priment sur
 * les modèles de base.
 *
 * Règle affichée et appliquée partout : copier ou ouvrir un modèle
 * n'envoie RIEN. Les boutons « ouvrir dans WhatsApp/SMS/e-mail » ouvrent
 * l'application choisie avec le texte pré-rempli — l'envoi reste le geste de
 * l'utilisateur, et aucun statut d'envoi n'est jamais écrit.
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useLocation } from 'react-router-dom';
import { Copy, Mail, MessageCircle, Pencil, Save, Smartphone } from 'lucide-react';
import type { BGCharge } from './data';
import { businessGrowApi } from '../business/api';
import { contactDisplayName, todayIso } from '../business/crm/model';
import { computeTotals } from '../business/sales/model';
import {
  CANAUX_MESSAGE, SCENARIOS_MESSAGE, libelleVariable, remplirModele, resoudreModele,
  type CanalMessage, type ModelePersonnalise, type ScenarioMessage,
} from '../business/growth/messages';
import { BG2_CATEGORIES, modeleMessageToData } from './model';
import {
  BadgeStatut, BoutonSupprimer, Champ, EntetePage, Panneau, Vide,
  btnCyan, btnGhost, dateFr, inputCls, lienWhatsApp, ZoneTexte,
} from './ui';
import { cn } from '../components/ui';

function formatMontant(v: number, devise: string): string {
  return `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(v)} ${devise || 'XOF'}`;
}

export function MessagesPage({ bg }: { bg: BGCharge }) {
  const workspaceId = bg.workspaceId;
  const aujourd = todayIso();
  const [scenario, setScenario] = useState<ScenarioMessage>('premier_contact');
  const [canal, setCanal] = useState<CanalMessage>('whatsapp');
  const [contactId, setContactId] = useState('');
  const [entreprise, setEntreprise] = useState('');
  const [produit, setProduit] = useState('');
  // Pont Studio → message : une création terminée peut pré-remplir le produit.
  const location = useLocation();
  useEffect(() => {
    const etat = location.state as { produit?: unknown } | null;
    if (typeof etat?.produit === 'string' && etat.produit.trim()) setProduit(produit => produit || etat.produit as string);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [documentRef, setDocumentRef] = useState('');
  const [date, setDate] = useState(aujourd);
  const [montantLibre, setMontantLibre] = useState('');
  const [lien, setLien] = useState('');
  const [erreur, setErreur] = useState('');
  const [ok, setOk] = useState('');
  const [copieFait, setCopieFait] = useState(false);
  const [edition, setEdition] = useState<null | { id: string | null; nom: string; objet: string; texte: string }>(null);

  const personnalises = useMemo(() => bg.modelesMessages ?? [], [bg.modelesMessages]);
  const modele = useMemo(
    () => resoudreModele(scenario, canal, personnalises),
    [scenario, canal, personnalises],
  );
  const persoGagnant = useMemo<ModelePersonnalise | null>(() => {
    const candidats = personnalises
      .filter((p) => p.scenario === scenario && p.canal === canal)
      .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    return candidats[0] ?? null;
  }, [personnalises, scenario, canal]);

  const contact = bg.contacts.find((c) => c.id === contactId) ?? null;
  const documentsClient = useMemo(() => {
    const devis = bg.quotes
      .filter((q) => !contactId || q.contactId === contactId)
      .map((q) => ({ ref: `devis:${q.id}`, libelle: `Devis ${q.number} — ${formatMontant(computeTotals(q.lines).total, q.currency)}`, numero: q.number, montant: formatMontant(computeTotals(q.lines).total, q.currency), date: q.issuedAt, echeance: q.expiresAt }));
    const factures = bg.invoices
      .filter((f) => !contactId || f.contactId === contactId)
      .map((f) => ({ ref: `facture:${f.id}`, libelle: `Facture ${f.number} — ${formatMontant(computeTotals(f.lines).total, f.currency)}`, numero: f.number, montant: formatMontant(computeTotals(f.lines).total, f.currency), date: f.issuedAt, echeance: f.dueDate }));
    return [...devis, ...factures];
  }, [bg.quotes, bg.invoices, contactId]);
  const documentChoisi = documentsClient.find((d) => d.ref === documentRef) ?? null;

  const variables = useMemo<Record<string, string>>(() => ({
    client: contact ? contactDisplayName(contact) : '',
    entreprise,
    produit,
    numero: documentChoisi?.numero ?? '',
    montant: documentChoisi?.montant ?? montantLibre,
    date: date ? dateFr(date) : '',
    echeance: documentChoisi?.echeance ? dateFr(documentChoisi.echeance) : '',
    lien,
  }), [contact, entreprise, produit, documentChoisi, montantLibre, date, lien]);

  const rendu = useMemo(() => {
    if (!modele) return { texte: '', objet: '', manquantes: [] as string[] };
    const t = remplirModele(modele.texte, variables);
    const o = remplirModele(modele.objet, variables);
    return { texte: t.texte, objet: o.texte, manquantes: [...new Set([...t.manquantes, ...o.manquantes])] };
  }, [modele, variables]);

  useEffect(() => { setCopieFait(false); }, [scenario, canal, rendu.texte]);

  const lancer = async (fn: () => Promise<void>, messageOk: string) => {
    setErreur(''); setOk('');
    try {
      await fn();
      await bg.rechargerTout();
      setOk(messageOk);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Échec de l’enregistrement.');
    }
  };

  const copier = async () => {
    const complet = canal === 'email' && rendu.objet ? `Objet : ${rendu.objet}\n\n${rendu.texte}` : rendu.texte;
    try {
      await navigator.clipboard.writeText(complet);
      setCopieFait(true);
      setOk('Message copié. Rien n’a été envoyé : collez-le dans l’application de votre choix.');
    } catch {
      setErreur('Copie impossible dans ce navigateur (permissions). Sélectionnez le texte dans l’aperçu et copiez-le manuellement.');
    }
  };

  const telephoneClient = contact?.whatsapp || contact?.phone || '';
  const lienWa = canal === 'whatsapp' ? lienWhatsApp(telephoneClient, rendu.texte) : null;
  const lienSms = canal === 'sms' && telephoneClient
    ? `sms:${telephoneClient.replace(/[^\d+]/g, '')}?&body=${encodeURIComponent(rendu.texte)}`
    : null;
  const lienMail = canal === 'email'
    ? `mailto:${contact?.email ?? ''}?subject=${encodeURIComponent(rendu.objet)}&body=${encodeURIComponent(rendu.texte)}`
    : null;

  const enregistrerPerso = (e: FormEvent) => {
    e.preventDefault();
    if (!workspaceId || !edition) return;
    if (!edition.texte.trim()) { setErreur('Le texte du modèle ne peut pas être vide.'); return; }
    void lancer(async () => {
      const donnees = modeleMessageToData({
        scenario, canal, nom: edition.nom.trim() || 'Mon modèle',
        objet: canal === 'email' ? edition.objet : '', texte: edition.texte,
        updatedAt: new Date().toISOString(),
      });
      if (edition.id) {
        await businessGrowApi.updateModuleRecord(BG2_CATEGORIES.messageTemplates, edition.id, donnees, workspaceId);
      } else {
        await businessGrowApi.createModuleRecord(BG2_CATEGORIES.messageTemplates, donnees, null, workspaceId);
      }
      setEdition(null);
    }, 'Modèle personnalisé enregistré dans votre espace.');
  };

  const supprimerPerso = async (id: string) => {
    if (!workspaceId) return;
    await lancer(async () => {
      await businessGrowApi.deleteModuleRecord(BG2_CATEGORIES.messageTemplates, id, workspaceId);
    }, 'Modèle personnalisé supprimé : le modèle de base est de nouveau utilisé.');
  };

  const persosDuScenario = personnalises.filter((p) => p.scenario === scenario);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6" data-testid="messages-page">
      <EntetePage
        titre="Modèles de messages"
        sousTitre="Des messages commerciaux prêts à copier, adaptés à chaque client et à chaque canal. Copier n’envoie rien : l’envoi reste votre geste, dans votre application."
      aide={<>
          Choisissez un modèle, adaptez-le au client et au canal, puis copiez-le : la copie n’envoie rien et ne contacte personne.
          L’envoi reste votre geste, dans votre application de messagerie habituelle.
        </>} />
      {erreur && <p className="mb-3 rounded-xl border border-rose-400/30 bg-rose-400/10 px-4 py-2 text-sm text-rose-100">{erreur}</p>}
      {ok && <p className="mb-3 rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-2 text-sm text-emerald-100">{ok}</p>}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
        {/* Bibliothèque */}
        <Panneau titre="Bibliothèque — 11 situations">
          <div className="space-y-1">
            {SCENARIOS_MESSAGE.map((s) => {
              const nbPerso = personnalises.filter((p) => p.scenario === s.value).length;
              return (
                <button key={s.value} type="button" onClick={() => { setScenario(s.value); setEdition(null); }}
                  className={cn('w-full rounded-xl px-3 py-2 text-left transition hover:bg-white/[0.04]',
                    scenario === s.value && 'bg-cyan-400/[0.08] ring-1 ring-cyan-400/30')}>
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-white">{s.label}</span>
                    {nbPerso > 0 && <BadgeStatut ton="cyan" texte={`${nbPerso} perso`} />}
                  </span>
                  <span className="block text-xs text-slate-400">{s.description}</span>
                </button>
              );
            })}
          </div>

          {persosDuScenario.length > 0 && (
            <div className="mt-4 border-t border-white/[0.06] pt-3">
              <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-slate-500">Vos versions ({persosDuScenario.length})</p>
              <ul className="space-y-1.5">
                {persosDuScenario.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.03] px-2.5 py-1.5 text-xs">
                    <span className="min-w-0 truncate text-slate-200">{p.nom} <span className="text-slate-500">· {CANAUX_MESSAGE.find((c) => c.value === p.canal)?.label}</span></span>
                    <span className="flex shrink-0 items-center gap-1">
                      <button type="button" className="rounded p-1 text-slate-400 hover:text-cyan-300"
                        aria-label={`Modifier ${p.nom}`}
                        onClick={() => { setCanal(p.canal); setEdition({ id: p.id, nom: p.nom, objet: p.objet, texte: p.texte }); }}>
                        <Pencil size={13} />
                      </button>
                      <BoutonSupprimer libelle={`Supprimer ${p.nom}`} confirmation="Supprimer ce modèle personnalisé ? Le modèle de base sera de nouveau utilisé."
                        onSupprimer={() => supprimerPerso(p.id)} />
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Panneau>

        {/* Composition */}
        <div className="space-y-4">
          <Panneau titre="Contexte du message (depuis votre CRM)">
            <div className="grid gap-2 sm:grid-cols-2">
              <Champ label="Client">
                <select className={inputCls} value={contactId} onChange={(e) => { setContactId(e.target.value); setDocumentRef(''); }}>
                  <option value="">Choisir un client…</option>
                  {bg.contacts.filter((c) => c.status !== 'archive').map((c) => (
                    <option key={c.id} value={c.id}>{contactDisplayName(c)}{c.company ? ` — ${c.company}` : ''}</option>
                  ))}
                </select>
              </Champ>
              <Champ label="Votre entreprise">
                <input className={inputCls} value={entreprise} onChange={(e) => setEntreprise(e.target.value)} placeholder="Affichée dans la signature du message" />
              </Champ>
              <Champ label="Produit / service">
                <input className={inputCls} value={produit} onChange={(e) => setProduit(e.target.value)} placeholder="Ex. Riz parfumé 25 kg" list="produits-messages" />
                <datalist id="produits-messages">
                  {bg.products.filter((p) => p.active).map((p) => <option key={p.id} value={p.name} />)}
                </datalist>
              </Champ>
              <Champ label="Document lié (devis / facture)">
                <select className={inputCls} value={documentRef} onChange={(e) => setDocumentRef(e.target.value)}>
                  <option value="">Aucun document</option>
                  {documentsClient.map((d) => <option key={d.ref} value={d.ref}>{d.libelle}</option>)}
                </select>
              </Champ>
              <Champ label="Date du message">
                <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} />
              </Champ>
              <Champ label="Montant libre (si aucun document)">
                <input className={inputCls} value={montantLibre} onChange={(e) => setMontantLibre(e.target.value)} placeholder="Ex. 37 000 XOF" />
              </Champ>
              <Champ label="Lien du document (si vous en avez créé un)">
                <input className={inputCls} value={lien} onChange={(e) => setLien(e.target.value)} placeholder="Collez le lien de partage créé dans Devis & factures" />
              </Champ>
            </div>
            {contact && (
              <p className="mt-2 text-xs text-slate-500">
                Coordonnées de {contactDisplayName(contact)} : WhatsApp {contact.whatsapp || '—'} · Téléphone {contact.phone || '—'} · E-mail {contact.email || '—'}
              </p>
            )}
          </Panneau>

          <Panneau titre="Message">
            <div className="mb-3 flex flex-wrap gap-1.5" role="tablist" aria-label="Canal">
              {CANAUX_MESSAGE.map((c) => (
                <button key={c.value} type="button" role="tab" aria-selected={canal === c.value}
                  onClick={() => setCanal(c.value)}
                  className={cn('rounded-full px-3.5 py-1.5 text-xs font-semibold transition',
                    canal === c.value ? 'bg-cyan-400 text-slate-950' : 'border border-white/10 text-slate-300 hover:border-cyan-400/40')}>
                  {c.label}
                </button>
              ))}
              {modele && (
                <span className="ml-auto">
                  {modele.source === 'personnalise'
                    ? <BadgeStatut ton="cyan" texte={`Votre modèle « ${modele.nom} »`} />
                    : <BadgeStatut ton="neutre" texte="Modèle de base" />}
                </span>
              )}
            </div>

            {rendu.manquantes.length > 0 && (
              <p className="mb-2 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-1.5 text-xs text-amber-100">
                À renseigner avant envoi : {rendu.manquantes.map((v) => libelleVariable(v)).join(', ')}. Ces variables restent visibles (&#123;&#123;…&#125;&#125;) dans l’aperçu — rien n’est inventé.
              </p>
            )}

            <div className={cn('rounded-2xl border p-4',
              canal === 'whatsapp' ? 'border-emerald-400/20 bg-emerald-400/[0.05]' : 'border-white/[0.08] bg-white/[0.03]')}>
              {canal === 'email' && (
                <p className="mb-2 text-sm text-slate-200"><span className="text-slate-500">Objet : </span><strong className="text-white">{rendu.objet}</strong></p>
              )}
              <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-100">{rendu.texte}</div>
              <p className="mt-2 text-right text-[11px] text-slate-500">
                {canal === 'sms' ? `${rendu.texte.length} caractères` : `${rendu.texte.split(/\s+/).filter(Boolean).length} mots`}
              </p>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className={btnCyan} onClick={() => void copier()}>
                <Copy size={14} /> {copieFait ? 'Copié ✓' : 'Copier le message'}
              </button>
              {canal === 'whatsapp' && (lienWa ? (
                <a href={lienWa} target="_blank" rel="noreferrer" className={btnGhost}>
                  <MessageCircle size={14} /> Ouvrir dans WhatsApp
                </a>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs text-amber-300"><Smartphone size={13} /> Numéro WhatsApp du client manquant pour ouvrir la conversation</span>
              ))}
              {canal === 'sms' && (lienSms ? (
                <a href={lienSms} className={btnGhost}><Smartphone size={14} /> Ouvrir dans SMS</a>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs text-amber-300"><Smartphone size={13} /> Numéro du client manquant</span>
              ))}
              {canal === 'email' && (
                <a href={lienMail ?? '#'} className={btnGhost}><Mail size={14} /> Ouvrir dans l’e-mail{contact?.email ? '' : ' (adresse du client manquante)'}</a>
              )}
              <button type="button" className={btnGhost}
                onClick={() => setEdition(modele?.source === 'personnalise' && persoGagnant
                  ? { id: persoGagnant.id, nom: persoGagnant.nom, objet: persoGagnant.objet, texte: persoGagnant.texte }
                  : { id: null, nom: '', objet: modele?.objet ?? '', texte: modele?.texte ?? '' })}>
                <Pencil size={14} /> {modele?.source === 'personnalise' ? 'Modifier ma version' : 'Créer ma version'}
              </button>
              {modele?.source === 'personnalise' && persoGagnant && (
                <BoutonSupprimer libelle="Supprimer ma version" confirmation="Supprimer cette version personnalisée ? Le modèle de base sera de nouveau utilisé."
                  onSupprimer={() => supprimerPerso(persoGagnant.id)} />
              )}
            </div>

            {edition && (
              <form onSubmit={enregistrerPerso} className="mt-4 space-y-2 rounded-xl border border-cyan-400/25 bg-cyan-400/[0.04] p-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                  {edition.id ? 'Modifier mon modèle' : 'Créer ma version'} — {SCENARIOS_MESSAGE.find((s) => s.value === scenario)?.label} · {CANAUX_MESSAGE.find((c) => c.value === canal)?.label}
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Champ label="Nom du modèle"><input className={inputCls} value={edition.nom} onChange={(e) => setEdition({ ...edition, nom: e.target.value })} placeholder="Ex. Ma relance devis WhatsApp" /></Champ>
                  {canal === 'email' && (
                    <Champ label="Objet"><input className={inputCls} value={edition.objet} onChange={(e) => setEdition({ ...edition, objet: e.target.value })} /></Champ>
                  )}
                </div>
                <Champ label="Texte (variables : client, entreprise, produit, montant, date, echeance, numero, lien)" aide="Lors de la préparation d’un envoi, chaque variable est remplie avec les données de la fiche concernée (nom du client, montant, date…).">
                  <ZoneTexte className={inputCls} minRows={6} value={edition.texte} onChange={(e) => setEdition({ ...edition, texte: e.target.value })} required />
                </Champ>
                <div className="flex gap-2">
                  <button type="submit" className={btnCyan}><Save size={14} /> Enregistrer mon modèle</button>
                  <button type="button" className={btnGhost} onClick={() => setEdition(null)}>Annuler</button>
                </div>
                <p className="text-[11px] text-slate-500">Ce modèle sera utilisé pour ce scénario et ce canal, dans tout votre espace. Il ne change rien aux modèles des autres entreprises.</p>
              </form>
            )}
            {!edition && <p className="mt-3 text-[11px] text-slate-500">Copier ou ouvrir un modèle n’enregistre aucun envoi : seul votre geste dans WhatsApp, SMS ou votre messagerie déclenche l’envoi réel.</p>}
          </Panneau>

          {personnalises.length === 0 && (
            <Vide texte="Aucun modèle personnalisé pour le moment : la bibliothèque utilise les textes de base, adaptables via « Créer ma version »." />
          )}
        </div>
      </div>
    </div>
  );
}
