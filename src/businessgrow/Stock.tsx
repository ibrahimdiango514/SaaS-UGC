/** Business Grow 2 — Stock & production : Rupture zéro, Déstockage, Production & pertes, Fiabilité fournisseurs, Carnet véhicule. */

import { useMemo, useState, type FormEvent } from 'react';
import { Car, Factory, PackageX, Phone, Truck } from 'lucide-react';
import type { BGCharge } from './data';
import {
  consommationVehicule, fiabiliteFournisseurs, formatMontant, memeTelephone, normaliserTelephone, produitsDormants,
  produitsSousSeuil, resumeProduction, telephoneValide,
} from './model';
import { BadgeStatut, BoutonSupprimer, btnCyan, btnGhost, Champ, dateFr, EntetePage, inputCls, lienWhatsApp, Panneau, SectionFormulaire, Stat, Vide } from './ui';
import { PiecesJointes, supprimerFichiers } from './pieces-jointes';
import { cn } from '../components/ui';
import { nextPurchaseNumber, purchaseToData, supplierToData, type Supplier } from '../business/suppliers/model';
import { contactDisplayName, todayIso } from '../business/crm/model';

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
/* 6. Rupture zéro                                                    */
/* ------------------------------------------------------------------ */

export function RupturePage({ bg }: { bg: BGCharge }) {
  const form = useForm();
  const [fournisseurId, setFournisseurId] = useState('');
  const [quantites, setQuantites] = useState<Record<string, string>>({});
  const [attenduLe, setAttenduLe] = useState('');
  const sousSeuil = useMemo(() => produitsSousSeuil(bg.products, bg.movements), [bg.products, bg.movements]);
  const devise = bg.invoices[0]?.currency || 'XOF';

  const commander = async () => {
    if (!fournisseurId) { form.lancer(async () => { throw new Error('Choisissez un fournisseur pour la commande.'); }, ''); return; }
    const lignes = sousSeuil.map((s) => {
      const saisie = Number((quantites[s.produit.id] ?? '').replace(',', '.'));
      const quantite = Number.isFinite(saisie) && saisie > 0 ? saisie : Math.max(1, s.produit.lowStockThreshold * 2 - s.stock);
      return {
        id: '', productId: s.produit.id, description: s.produit.name, quantity: quantite,
        unitPrice: s.produit.cost ?? s.produit.price ?? 0, discountPct: 0, taxPct: 0,
      };
    }).filter((l) => l.quantity > 0);
    if (!lignes.length) return;
    await form.lancer(async () => {
      await bg.storesCommuns.purchases.create(purchaseToData({
        id: '', number: nextPurchaseNumber(bg.purchases.map((p) => p.number)),
        supplierId: fournisseurId, status: 'confirme', orderedAt: todayIso(), expectedAt: attenduLe,
        receivedAt: '', notes: 'Commande créée depuis Rupture zéro.', currency: devise,
        lines: lignes, expenseId: '', createdAt: '',
      }));
    }, `Commande fournisseur créée (${lignes.length} ligne(s)) — confirmez-la auprès du fournisseur.`);
  };

  return (
    <div>
      <EntetePage titre="Rupture zéro" sousTitre="Les produits sous leur seuil de sécurité, calculés depuis vos mouvements réels. Validez une commande fournisseur pré-remplie en un geste." aide={<>
          Les produits sous leur seuil de sécurité apparaissent avec la quantité à commander, calculée depuis vos mouvements réels.
          La commande fournisseur est pré-remplie : relisez-la, puis validez — c’est vous qui déclenchez l’achat.
        </>} />
      <Bandeaux erreur={form.erreur} ok={form.ok} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="En rupture" valeur={sousSeuil.filter((s) => s.niveau === 'rupture').length} />
        <Stat label="Stock faible" valeur={sousSeuil.filter((s) => s.niveau === 'faible').length} />
        <Stat label="Produits suivis" valeur={bg.products.filter((p) => p.trackStock).length} />
      </div>
      {!sousSeuil.length ? (
        <Vide texte="Aucun produit sous le seuil. Vos niveaux sont sains — Business Grow vous préviendra dès qu'un produit approchera de la rupture." />
      ) : (
        <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
          <Panneau titre="Produits à réassortir" description="Stock passé sous le seuil d’alerte : indiquez la quantité à commander, puis créez la commande fournisseur pré-remplie ci-contre.">
            <ul className="divide-y divide-white/[0.06]">
              {sousSeuil.map((s) => (
                <li key={s.produit.id} className="flex flex-wrap items-center gap-3 py-3">
                  <PackageX size={17} className={s.niveau === 'rupture' ? 'text-rose-300' : 'text-amber-300'} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-white">{s.produit.name}</p>
                    <p className="text-xs text-slate-500">Stock {s.stock} · seuil {s.produit.lowStockThreshold} {s.produit.unit}</p>
                  </div>
                  <BadgeStatut texte={s.niveau === 'rupture' ? 'Rupture' : 'Faible'} ton={s.niveau === 'rupture' ? 'rose' : 'amber'} />
                  <input className={cn(inputCls, 'min-w-40 flex-1 sm:w-36 sm:flex-none')} inputMode="decimal" placeholder={`Qté (${Math.max(1, s.produit.lowStockThreshold * 2 - s.stock)})`}
                    value={quantites[s.produit.id] ?? ''} onChange={(e) => setQuantites({ ...quantites, [s.produit.id]: e.target.value })}
                    aria-label={`Quantité à commander pour ${s.produit.name}`} />
                </li>
              ))}
            </ul>
          </Panneau>
          <Panneau titre="Commande fournisseur">
            <div className="space-y-3">
              <Champ label="Fournisseur">
                <select className={inputCls} value={fournisseurId} onChange={(e) => setFournisseurId(e.target.value)}>
                  <option value="">Choisir…</option>
                  {bg.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </Champ>
              <Champ label="Livraison attendue le"><input type="date" className={inputCls} value={attenduLe} onChange={(e) => setAttenduLe(e.target.value)} /></Champ>
              <button type="button" className={btnCyan} onClick={() => void commander()}><Truck size={15} /> Créer la commande pré-remplie</button>
              <p className="text-xs leading-relaxed text-slate-500">Quantité par défaut : deux fois le seuil moins le stock. La commande est créée en statut « confirmée » dans vos achats ; la réception se fait ensuite normalement.</p>
            </div>
          </Panneau>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 11. Déstockage des dormants                                        */
/* ------------------------------------------------------------------ */

export function DestockagePage({ bg }: { bg: BGCharge }) {
  const dormants = useMemo(() => produitsDormants(bg.products, bg.movements, bg.invoices, 60), [bg.products, bg.movements, bg.invoices]);
  const valeurTotale = dormants.reduce((s, d) => s + (d.valeurImmobilisee ?? 0), 0);
  const clientsJoignables = bg.contacts.filter((c) => c.type === 'client' && (c.phone || c.whatsapp)).slice(0, 3);

  return (
    <div>
      <EntetePage titre="Déstockage des dormants" sousTitre="Ce qui ne s'est pas vendu depuis 60 jours, calculé depuis vos factures réelles — l'argent qui dort sur vos étagères, avec le geste pour le remettre en mouvement." aide={<>
          La liste est calculée depuis vos factures : les produits sans vente depuis 60 jours ou plus, avec la valeur qui dort sur vos étagères.
          Choisissez le geste commercial (promotion, lot, relance client…) : les montants affichés viennent de vos prix enregistrés.
        </>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="Produits dormants" valeur={dormants.length} />
        <Stat label="Valeur immobilisée" valeur={dormants.some((d) => d.valeurImmobilisee !== null) ? formatMontant(Math.round(valeurTotale)) : '—'} sous="aux coûts connus" />
        <Stat label="Seuil de dormance" valeur="60 j" sous="sans vente facturée" />
      </div>
      {!dormants.length ? (
        <Vide texte="Aucun dormant au-delà de 60 jours sans vente facturée. Votre stock tourne." />
      ) : (
        <Panneau titre="Remettre en mouvement" description="Produits sans vente depuis 60 jours ou plus : relancez un client concerné par WhatsApp avec le message préparé sous chaque produit.">
          <ul className="divide-y divide-white/[0.06]">
            {dormants.map((d) => {
              const message = `Bonjour, nous avons encore en boutique le produit « ${d.produit.name} »${d.produit.price !== null ? ` à ${formatMontant(d.produit.price)}` : ''}. Souhaitez-vous en profiter avant qu'il ne parte ?`;
              return (
                <li key={d.produit.id} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-white">{d.produit.name}</p>
                    <p className="text-xs text-slate-500">Stock {d.stock} · sans vente depuis {d.joursSansVente ?? '—'} j{d.dernierMouvement ? ` (dernière vente ${dateFr(d.dernierMouvement)})` : ' (jamais vendu)'}</p>
                  </div>
                  <span className="text-sm font-bold text-amber-200">{formatMontant(d.valeurImmobilisee)}</span>
                  {clientsJoignables.map((c) => {
                    const wa = lienWhatsApp(c.whatsapp || c.phone, message);
                    return wa ? (
                      <a key={c.id} href={wa} target="_blank" rel="noreferrer" className={btnGhost}><Phone size={12} /> {contactDisplayName(c).split(' ')[0]}</a>
                    ) : null;
                  })}
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-xs text-slate-500">Proposez ces produits à vos anciens clients par WhatsApp (boutons ci-dessus). La valeur immobilisée n'est calculée que lorsque le coût du produit est connu.</p>
        </Panneau>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 12. Production du jour & pertes                                    */
/* ------------------------------------------------------------------ */

export function ProductionPage({ bg }: { bg: BGCharge }) {
  const form = useForm();
  const [mode, setMode] = useState<'atelier' | 'cuisine'>('atelier');
  const [produit, setProduit] = useState(''); const [fabriquee, setFabriquee] = useState('');
  const [pertes, setPertes] = useState(''); const [motif, setMotif] = useState('');
  const [pieces, setPieces] = useState<string[]>([]);
  const resume = useMemo(() => resumeProduction(bg.production), [bg.production]);
  const totalPertes = bg.production.reduce((s, j) => s + j.pertes, 0);

  const changerPieces = async (id: string, ids: string[]) => {
    const j = bg.production.find((x) => x.id === id);
    if (!j) return;
    await form.lancer(async () => { await bg.stores.production.update(id, { ...j, piecesJointes: ids }); }, 'Pièces jointes mises à jour.');
  };

  const supprimerJournee = async (id: string, ids: string[]) => {
    await bg.stores.production.remove(id);
    await supprimerFichiers(ids);
  };

  const enregistrer = async (e: FormEvent) => {
    e.preventDefault();
    await form.lancer(async () => {
      await bg.stores.production.create({
        date: todayIso(), mode, produit: produit.trim(),
        fabriquee: Number(fabriquee.replace(',', '.')) || 0,
        pertes: Number(pertes.replace(',', '.')) || 0,
        motifPertes: motif.trim(), note: '', piecesJointes: pieces,
      });
      setProduit(''); setFabriquee(''); setPertes(''); setMotif(''); setPieces([]);
    }, 'Journée de production enregistrée.');
  };

  return (
    <div>
      <EntetePage titre="Production du jour & pertes" sousTitre="Une saisie courte en fin de journée — atelier ou cuisine — pour voir ce qui a été produit… et ce qui a été perdu." aide={<>
          Saisie courte en fin de journée : quantités produites et quantités perdues, atelier ou cuisine.
          Les pertes sont suivies dans le temps et valorisées à partir de vos coûts enregistrés.
        </>} />
      <Bandeaux erreur={form.erreur} ok={form.ok} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="Journées saisies" valeur={bg.production.length} />
        <Stat label="Pertes cumulées" valeur={totalPertes} />
        <Stat label="Produits suivis" valeur={resume.length} />
      </div>
      <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
        <Panneau titre="Saisie du jour">
          <form onSubmit={enregistrer} className="space-y-3">
            <SectionFormulaire titre="La production du jour" description="Ce que vous avez fabriqué aujourd’hui, et ce qui a été perdu ou invendu.">
            <Champ label="Mode">
              <select className={inputCls} value={mode} onChange={(e) => setMode(e.target.value as 'atelier' | 'cuisine')}>
                <option value="atelier">Atelier / fabrication</option>
                <option value="cuisine">Cuisine / restauration</option>
              </select>
            </Champ>
            <Champ label="Produit fabriqué"><input className={inputCls} value={produit} onChange={(e) => setProduit(e.target.value)} required placeholder="Ex. Jus de gingembre 1 L" /></Champ>
            <div className="grid gap-2 sm:grid-cols-2">
              <Champ label="Quantité fabriquée" aide="Quantité produite aujourd’hui, dans l’unité du produit."><input className={inputCls} inputMode="decimal" value={fabriquee} onChange={(e) => setFabriquee(e.target.value)} required /></Champ>
              <Champ label="Pertes / invendus" aide="Part perdue ou invendue, dans la même unité que la quantité fabriquée."><input className={inputCls} inputMode="decimal" value={pertes} onChange={(e) => setPertes(e.target.value)} placeholder="0" /></Champ>
            </div>
            </SectionFormulaire>
            <SectionFormulaire titre="Pertes expliquées" description="Pourquoi une partie de la production n’a pas pu être vendue ?">
            <Champ label="Motif des pertes"><input className={inputCls} value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="Casse, péremption, surproduction…" /></Champ>
            <PiecesJointes workspaceId={bg.workspaceId} ids={pieces} onChange={setPieces} libelle="Photo de production / pertes" />
            </SectionFormulaire>
            <button type="submit" className={btnCyan}><Factory size={15} /> Enregistrer la journée</button>
          </form>
        </Panneau>
        <Panneau titre="Rendement et pertes par produit">
          {!resume.length && <Vide texte="Aucune journée saisie. La première saisie du soir rendra vos pertes visibles." />}
          <ul className="divide-y divide-white/[0.06]">
            {resume.map((r) => (
              <li key={r.produit} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
                <span className="min-w-0 flex-1 truncate font-semibold text-white">{r.produit}</span>
                <span className="text-slate-400">Fabriqué {r.fabriquee} · Perdu {r.pertes}</span>
                <BadgeStatut texte={r.tauxPerte !== null ? `${r.tauxPerte} % de pertes` : '—'} ton={r.tauxPerte !== null && r.tauxPerte > 10 ? 'rose' : r.tauxPerte !== null && r.tauxPerte > 0 ? 'amber' : 'emerald'} />
              </li>
            ))}
          </ul>
          {!!bg.production.length && (
            <details className="mt-4">
              <summary className="cursor-pointer text-xs text-slate-400">Dernières saisies</summary>
              <ul className="mt-2 divide-y divide-white/[0.05] text-xs text-slate-400">
                {[...bg.production].reverse().slice(0, 12).map((j) => (
                  <li key={j.id} className="py-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="flex-1">{dateFr(j.date)} · {j.mode === 'cuisine' ? 'Cuisine' : 'Atelier'} · {j.produit} : {j.fabriquee} fabriquées, {j.pertes} perdues{j.motifPertes ? ` (${j.motifPertes})` : ''}</span>
                      <BoutonSupprimer onSupprimer={() => supprimerJournee(j.id, j.piecesJointes)} confirmation="Supprimer cette journée et ses pièces jointes ?" />
                    </div>
                    <div className="mt-1.5">
                      <PiecesJointes
                        workspaceId={bg.workspaceId} ids={j.piecesJointes}
                        onChange={(ids) => void changerPieces(j.id, ids)}
                      />
                    </div>
                  </li>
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
/* 15. Fiabilité fournisseurs                                         */
/* ------------------------------------------------------------------ */

export function FournisseursPage({ bg }: { bg: BGCharge }) {
  const form = useForm();
  const [nom, setNom] = useState(''); const [contactNom, setContactNom] = useState('');
  const [tel, setTel] = useState(''); const [ville, setVille] = useState('');
  const [editionId, setEditionId] = useState<string | null>(null);
  const [telEdition, setTelEdition] = useState('');
  const fiabilites = useMemo(() => fiabiliteFournisseurs(bg.suppliers, bg.purchases), [bg.suppliers, bg.purchases]);

  /** Numéro normalisé, '' si aucun, null si invalide (à signaler). */
  const telephoneValideOuErreur = (brut: string): string | null => {
    const telephone = normaliserTelephone(brut);
    if (!telephone) return '';
    if (!telephoneValide(telephone)) return null;
    return telephone;
  };

  const creerFournisseur = async (e: FormEvent) => {
    e.preventDefault();
    const telephone = telephoneValideOuErreur(tel);
    if (telephone === null) {
      form.lancer(async () => { throw new Error('Numéro de téléphone invalide : 8 à 15 chiffres, avec l’indicatif pays de préférence (ex. +223 …).'); }, '');
      return;
    }
    if (telephone) {
      const doublon = bg.suppliers.find((s) => memeTelephone(s.phone, telephone));
      if (doublon) {
        form.lancer(async () => { throw new Error(`Ce numéro est déjà enregistré pour le fournisseur ${doublon.name}.`); }, '');
        return;
      }
    }
    await form.lancer(async () => {
      await bg.storesCommuns.suppliers.create(supplierToData({
        id: '', name: nom.trim(), contactName: contactNom.trim(), phone: telephone,
        email: '', address: '', city: ville.trim(), country: '', category: '', notes: '',
        status: 'actif', createdAt: '',
      }));
      setNom(''); setContactNom(''); setTel(''); setVille('');
    }, 'Fournisseur enregistré avec son numéro.');
  };

  const enregistrerNumero = async (fournisseur: Supplier) => {
    const telephone = telephoneValideOuErreur(telEdition);
    if (telephone === null) {
      form.lancer(async () => { throw new Error('Numéro de téléphone invalide : 8 à 15 chiffres, avec l’indicatif pays de préférence (ex. +223 …).'); }, '');
      return;
    }
    if (telephone) {
      const doublon = bg.suppliers.find((s) => s.id !== fournisseur.id && memeTelephone(s.phone, telephone));
      if (doublon) {
        form.lancer(async () => { throw new Error(`Ce numéro est déjà enregistré pour le fournisseur ${doublon.name}.`); }, '');
        return;
      }
    }
    await form.lancer(async () => {
      await bg.storesCommuns.suppliers.update(fournisseur.id, supplierToData({ ...fournisseur, phone: telephone }));
      setEditionId(null);
    }, 'Numéro du fournisseur enregistré.');
  };

  return (
    <div>
      <EntetePage titre="Fiabilité fournisseurs" sousTitre="Délais réels contre délais annoncés, livraisons partielles, retards : vos achats racontent quels fournisseurs tiennent parole." aide={<>
          Délais annoncés contre délais réels, livraisons partielles et retards sont calculés depuis vos réceptions enregistrées.
          La fiabilité affichée ne repose sur aucune donnée externe : uniquement votre historique d’achats.
        </>} />
      <Bandeaux erreur={form.erreur} ok={form.ok} />
      <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
        <Panneau titre="Nouveau fournisseur">
          <form onSubmit={creerFournisseur} className="space-y-3">
          <SectionFormulaire titre="Le fournisseur" description="Coordonnées du fournisseur auprès duquel vous commandez.">
            <Champ label="Nom / raison sociale"><input className={inputCls} value={nom} onChange={(e) => setNom(e.target.value)} required placeholder="Ex. Faso Négoce" /></Champ>
            <Champ label="Personne à contacter"><input className={inputCls} value={contactNom} onChange={(e) => setContactNom(e.target.value)} placeholder="Nom du commercial" /></Champ>
            <Champ label="Téléphone / WhatsApp" aide="Numéro joignable, de préférence au format international."><input className={inputCls} value={tel} onChange={(e) => setTel(e.target.value)} placeholder="+223 …" /></Champ>
            <Champ label="Ville"><input className={inputCls} value={ville} onChange={(e) => setVille(e.target.value)} placeholder="Bamako…" /></Champ>
            </SectionFormulaire>
            <button type="submit" className={btnCyan}><Truck size={15} /> Enregistrer le fournisseur</button>
          </form>
        </Panneau>
        {!fiabilites.length ? (
          <Panneau><Vide texte="Aucun fournisseur enregistré. Ajoutez-en un avec ce formulaire pour suivre sa fiabilité." /></Panneau>
        ) : (
          <Panneau titre="Score par fournisseur">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead><tr className="text-xs uppercase tracking-wide text-slate-500">
                  <th className="py-2 pr-3">Fournisseur</th><th className="py-2 pr-3">Commandes</th><th className="py-2 pr-3">Reçues</th><th className="py-2 pr-3">Partielles</th><th className="py-2 pr-3">En retard</th><th className="py-2 pr-3">Délai moyen</th><th className="py-2">Contact</th>
                </tr></thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {fiabilites.map((f) => {
                    const s = f.fournisseur;
                    const wa = s.phone ? lienWhatsApp(s.phone, `Bonjour ${s.name}, je reviens vers vous au sujet de nos dernières commandes.`) : null;
                    const enEdition = editionId === s.id;
                    return (
                      <tr key={s.id} className="text-slate-300">
                        <td className="py-2.5 pr-3">
                          <span className="font-semibold text-white">{s.name}</span>
                          <span className="block text-xs text-slate-500">{s.city || '—'}{s.contactName ? ` · ${s.contactName}` : ''}</span>
                        </td>
                        <td className="py-2.5 pr-3">{f.commandes}</td>
                        <td className="py-2.5 pr-3 text-emerald-300">{f.recues}</td>
                        <td className="py-2.5 pr-3 text-amber-200">{f.partielles}</td>
                        <td className="py-2.5 pr-3">{f.enRetard > 0 ? <span className="font-bold text-rose-300">{f.enRetard}</span> : '0'}</td>
                        <td className="py-2.5 pr-3">{f.delaiMoyenJours !== null ? `${f.delaiMoyenJours} j` : '—'}</td>
                        <td className="py-2.5">
                          {enEdition ? (
                            <span className="flex flex-wrap items-center gap-1.5">
                              <input className={cn(inputCls, 'min-w-44 flex-1')} value={telEdition} onChange={(e) => setTelEdition(e.target.value)} placeholder="+223 …" aria-label={`Numéro de ${s.name}`} />
                              <button type="button" className={btnGhost} onClick={() => void enregistrerNumero(s)}>Enregistrer</button>
                              <button type="button" className={btnGhost} onClick={() => setEditionId(null)}>Annuler</button>
                            </span>
                          ) : (
                            <span className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs">{s.phone || '—'}</span>
                              {wa && <a href={wa} target="_blank" rel="noreferrer" className={btnGhost}><Phone size={12} /> WhatsApp</a>}
                              <button type="button" className={btnGhost} onClick={() => { setEditionId(s.id); setTelEdition(s.phone || ''); }}>{s.phone ? 'Modifier' : 'Ajouter'}</button>
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-slate-500">Un « retard » compte une commande dont la réception réelle (ou aujourd'hui, si elle n'est pas reçue) dépasse la date annoncée. Servez-vous de ce tableau pour vos réclamations et vos choix de réassort dans Rupture zéro.</p>
          </Panneau>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 13. Carnet véhicule                                                */
/* ------------------------------------------------------------------ */

export function CarnetPage({ bg }: { bg: BGCharge }) {
  const form = useForm();
  const [vehicule, setVehicule] = useState(''); const [conducteur, setConducteur] = useState('');
  const [kmDepart, setKmDepart] = useState(''); const [kmArrivee, setKmArrivee] = useState('');
  const [litres, setLitres] = useState(''); const [cout, setCout] = useState(''); const [motif, setMotif] = useState('');
  const [pieces, setPieces] = useState<string[]>([]);
  const conso = useMemo(() => consommationVehicule(bg.carnet), [bg.carnet]);

  const enregistrer = async (e: FormEvent) => {
    e.preventDefault();
    await form.lancer(async () => {
      await bg.stores.carnet.create({
        vehicule: vehicule.trim(), conducteur: conducteur.trim(), date: todayIso(),
        kmDepart: kmDepart ? Number(kmDepart.replace(',', '.')) : null,
        kmArrivee: kmArrivee ? Number(kmArrivee.replace(',', '.')) : null,
        carburantLitres: litres ? Number(litres.replace(',', '.')) : null,
        carburantCout: cout ? Number(cout.replace(',', '.')) : null,
        motif: motif.trim(), note: '', piecesJointes: pieces,
      });
      setKmDepart(''); setKmArrivee(''); setLitres(''); setCout(''); setMotif(''); setPieces([]);
    }, 'Trajet enregistré au carnet.');
  };

  const changerPieces = async (id: string, ids: string[]) => {
    const e = bg.carnet.find((x) => x.id === id);
    if (!e) return;
    await form.lancer(async () => { await bg.stores.carnet.update(id, { ...e, piecesJointes: ids }); }, 'Pièces jointes mises à jour.');
  };

  const supprimerTrajet = async (id: string, ids: string[]) => {
    await bg.stores.carnet.remove(id);
    await supprimerFichiers(ids);
  };

  return (
    <div>
      <EntetePage titre="Carnet véhicule" sousTitre="Chaque trajet, chaque litre : les consommations anormales deviennent visibles, et le coût réel de vos tournées devient calculable." aide={<>
          Consignez chaque trajet et chaque plein de carburant. Les consommations anormales sont signalées par comparaison à vos propres historiques.
          Le coût réel de vos tournées devient alors calculable, à partir de vos saisies.
        </>} />
      <Bandeaux erreur={form.erreur} ok={form.ok} />
      <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
        <Panneau titre="Nouveau trajet">
          <form onSubmit={enregistrer} className="space-y-3">
            <SectionFormulaire titre="Véhicule et conducteur" description="Quel véhicule est parti, et qui le conduisait ?">
            <Champ label="Véhicule"><input className={inputCls} value={vehicule} onChange={(e) => setVehicule(e.target.value)} required placeholder="Ex. Toyota Hiace — 1234 AB" /></Champ>
            <Champ label="Conducteur"><input className={inputCls} value={conducteur} onChange={(e) => setConducteur(e.target.value)} placeholder="Nom du chauffeur" /></Champ>
            </SectionFormulaire>
            <SectionFormulaire titre="Compteur et carburant" description="Kilométrage du trajet et carburant consommé.">
            <div className="grid gap-2 sm:grid-cols-2">
              <Champ label="Km départ" aide="Compteur kilométrique au départ (km)."><input className={inputCls} inputMode="decimal" value={kmDepart} onChange={(e) => setKmDepart(e.target.value)} placeholder="0" /></Champ>
              <Champ label="Km arrivée" aide="Compteur à l’arrivée (km) : la différence donne la distance du trajet."><input className={inputCls} inputMode="decimal" value={kmArrivee} onChange={(e) => setKmArrivee(e.target.value)} placeholder="0" /></Champ>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <Champ label="Carburant (litres)"><input className={inputCls} inputMode="decimal" value={litres} onChange={(e) => setLitres(e.target.value)} placeholder="0" /></Champ>
              <Champ label="Coût carburant" aide="Montant dépensé en carburant pour ce trajet."><input className={inputCls} inputMode="decimal" value={cout} onChange={(e) => setCout(e.target.value)} placeholder="0" /></Champ>
            </div>
            <Champ label="Motif du déplacement"><input className={inputCls} value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="Tournée zone…, livraison commande…" /></Champ>
            <PiecesJointes workspaceId={bg.workspaceId} ids={pieces} onChange={setPieces} libelle="Reçu carburant / justificatif" />
            </SectionFormulaire>
            <button type="submit" className={btnCyan}><Car size={15} /> Enregistrer le trajet</button>
          </form>
        </Panneau>
        <div className="space-y-5">
          <Panneau titre="Consommation par véhicule">
            {!conso.length && <Vide texte="Aucun trajet au carnet pour l'instant." />}
            <ul className="divide-y divide-white/[0.06]">
              {conso.map((v) => (
                <li key={v.vehicule} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
                  <Car size={16} className="text-cyan-300" />
                  <span className="min-w-0 flex-1 truncate font-semibold text-white">{v.vehicule}</span>
                  <span className="text-slate-400">{v.km} km · {v.litres} L</span>
                  <BadgeStatut texte={v.litresPour100 !== null ? `${v.litresPour100} L/100 km` : 'km manquants'} ton={v.litresPour100 !== null && v.litresPour100 > 20 ? 'amber' : 'cyan'} />
                  <span className="font-bold text-cyan-200">{formatMontant(Math.round(v.cout))}</span>
                </li>
              ))}
            </ul>
          </Panneau>
          <Panneau titre="Derniers trajets">
            {!bg.carnet.length && <Vide texte="Rien à afficher." />}
            <ul className="divide-y divide-white/[0.06] text-sm text-slate-300">
              {[...bg.carnet].reverse().slice(0, 12).map((e) => (
                <li key={e.id} className="py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="flex-1">{dateFr(e.date)} · <strong className="text-white">{e.vehicule}</strong> ({e.conducteur || '—'}) — {e.motif || 'sans motif'}
                      <span className="text-slate-500"> · {e.kmDepart !== null && e.kmArrivee !== null ? `${e.kmArrivee - e.kmDepart} km` : 'km —'} · {e.carburantLitres !== null ? `${e.carburantLitres} L` : 'carburant —'}</span>
                    </span>
                    <BoutonSupprimer onSupprimer={() => supprimerTrajet(e.id, e.piecesJointes)} confirmation="Supprimer ce trajet et ses pièces jointes ?" />
                  </div>
                  <div className="mt-1.5">
                    <PiecesJointes
                      workspaceId={bg.workspaceId} ids={e.piecesJointes}
                      onChange={(ids) => void changerPieces(e.id, ids)}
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
