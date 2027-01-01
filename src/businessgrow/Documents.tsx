/**
 * Business Grow — Devis & factures partageables.
 *
 * Construit sur le modèle pur ventes (`src/business/sales/model.ts` : totaux,
 * numérotation, conversions, vues de facture) et le document imprimable
 * (`src/business/sales/document.ts`). Principes affichés dans l'écran :
 *
 * - un statut n'avance que sur une action réelle enregistrée (lien créé,
 *   paiement écrit, réponse client reçue par RPC) ;
 * - « Consulté » ne vient que d'une consultation enregistrée côté serveur
 *   par un partage sécurisé (migration `bg_document_shares`, en attente
 *   d'autorisation d'application) — jamais d'un simple lien fragment ;
 * - « Envoyé » est marqué explicitement par le vendeur, jamais déduit de la
 *   copie d'un lien.
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, Copy, FileText, Link2, Printer, Send, Trash2, X } from 'lucide-react';
import type { BGCharge } from './data';
import { businessGrowApi } from '../business/api';
import { contactDisplayName, todayIso } from '../business/crm/model';
import {
  addDays, computeInvoiceView, computeTotals, conversionErrors, invoiceToData,
  invoiceToReceivableData, nextNumber, orderToInvoiceDraft, quoteIsExpired,
  quoteToData, quoteToOrderDraft, statusLabel, statusTone,
  SALES_CATEGORIES, type Invoice, type Quote, type SalesLine, type SalesOrder,
} from '../business/sales/model';
import {
  documentImprimable, lienPartageable, ouvrirImprimable, type DocumentPartageable,
} from '../business/sales/document';
import {
  creerPartageSecurise, lienPartageSecurise, listerPartagesSecurises, revoquerPartageSecurise,
  type StatistiquesPartage,
} from '../business/sales/shareApi';
import {
  computeReceivableView, paymentToData, validatePayment,
  type Payment, type PaymentMethod,
} from '../business/finance/model';
import { FINANCE_CATEGORIES } from '../business/records/useRecords';
import { orderStockMovements } from '../business/catalog/model';
import {
  BG2_CATEGORIES, LIBELLES_EVENEMENT_DOCUMENT, LIBELLES_SUIVI_DEVIS, SEUIL_RELANCE_DEVIS_JOURS,
  consultationReelle, evenementDocumentToData, evenementsPourDocument, lignesSuiviDevis,
  partageToData, partagesPourDocument,
  type CategorieSuiviDevis, type LigneSuiviDevis, type TypeEvenementDocument,
} from './model';
import {
  CANAUX_MESSAGE, LIBELLES_VARIABLES, remplirModele, resoudreModele, type CanalMessage,
} from '../business/growth/messages';
import { BadgeStatut, BoutonSupprimer, Champ, EntetePage, Panneau, SectionFormulaire, Stat, Vide, btnCyan, btnGhost, dateFr, horodatage, inputCls, lienWhatsApp, ZoneTexte } from './ui';
import { cn } from '../components/ui';

type Onglet = 'devis' | 'factures' | 'commandes';
type KindDoc = 'devis' | 'facture' | 'commande';

interface LigneForm {
  productId: string; description: string; quantity: string;
  unitPrice: string; discountPct: string; taxPct: string;
}
const ligneVide = (): LigneForm => ({ productId: '', description: '', quantity: '1', unitPrice: '', discountPct: '0', taxPct: '0' });

async function ecrireEvenement(
  workspaceId: string, kind: KindDoc, documentId: string, documentNumber: string,
  type: TypeEvenementDocument, detail: string, auteur = 'Propriétaire',
): Promise<void> {
  try {
    await businessGrowApi.createModuleRecord(BG2_CATEGORIES.documentEvents, evenementDocumentToData({
      documentKind: kind, documentId, documentNumber, type, detail,
      date: new Date().toISOString(), auteur,
    }), null, workspaceId);
  } catch { /* l'historique ne bloque jamais l'action déjà réalisée */ }
}

type TonBadge = 'emerald' | 'rose' | 'amber' | 'cyan' | 'neutre';
function tonAssure(ton: string): TonBadge {
  return (['emerald', 'rose', 'amber', 'cyan'].includes(ton) ? ton : 'neutre') as TonBadge;
}
function conditionsDe(kind: KindDoc, doc: Quote | Invoice | SalesOrder): string {
  return kind === 'commande' ? '' : (doc as Quote | Invoice).terms;
}

function documentPartageableDe(
  kind: KindDoc, numero: string, date: string, echeance: string, devise: string,
  conditions: string, lignes: readonly SalesLine[], clientNom: string, entreprise: string,
): DocumentPartageable {
  return {
    kind, number: numero, issuedAt: date, dueDate: echeance, currency: devise,
    terms: conditions, clientNom, entreprise,
    lines: lignes.map((l) => ({
      description: l.description, quantity: l.quantity, unitPrice: l.unitPrice,
      discountPct: l.discountPct, taxPct: l.taxPct,
    })),
  };
}

export function DocumentsPage({ bg }: { bg: BGCharge }) {
  const aujourdhui = todayIso();
  const workspaceId = bg.workspaceId;
  const [onglet, setOnglet] = useState<Onglet>('devis');
  const [selection, setSelection] = useState<{ kind: KindDoc; id: string } | null>(null);
  const [erreur, setErreur] = useState('');
  const [ok, setOk] = useState('');
  const [occuper, setOccuper] = useState(false);
  const [lienCopie, setLienCopie] = useState('');
  const [expireJours, setExpireJours] = useState('');
  const [statsPartages, setStatsPartages] = useState<StatistiquesPartage[] | null>(null);
  const [partageSecuriseActif, setPartageSecuriseActif] = useState<boolean | null>(null);

  const lancer = async (fn: () => Promise<void>, messageOk: string) => {
    setErreur(''); setOk(''); setOccuper(true);
    try {
      await fn();
      await bg.rechargerTout();
      setOk(messageOk);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Échec de l’enregistrement.');
    } finally { setOccuper(false); }
  };

  // Statistiques réelles des partages sécurisés (RPC). `null` = migration pas
  // encore appliquée : l'écran le dit et ne fabrique aucun « consulté ».
  const chargerStats = async () => {
    if (!workspaceId) return;
    try {
      const stats = await listerPartagesSecurises(workspaceId);
      setStatsPartages(stats);
      setPartageSecuriseActif(stats !== null);
    } catch { setStatsPartages(null); setPartageSecuriseActif(false); }
  };
  useEffect(() => { void chargerStats(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [workspaceId]);

  const statsParShareId = useMemo(() => {
    const m = new Map<string, StatistiquesPartage>();
    for (const s of statsPartages ?? []) m.set(s.id, s);
    return m;
  }, [statsPartages]);

  // Partages du miroir (bg2_document_shares) enrichis des stats RPC réelles.
  const partagesEnrichis = useMemo(() => (bg.partagesDocuments ?? []).map((p) => {
    const stats = p.mode === 'securise' && p.shareId ? statsParShareId.get(p.shareId) : undefined;
    if (!stats) return p;
    return {
      ...p, vues: stats.vues, premierApercuLe: stats.premierApercuLe,
      dernierApercuLe: stats.dernierApercuLe, reponse: stats.reponse, reponduLe: stats.reponduLe,
    };
  }), [bg.partagesDocuments, statsParShareId]);

  const nomClient = (contactId: string): string => {
    const c = bg.contacts.find((x) => x.id === contactId);
    return c ? contactDisplayName(c) : 'Client inconnu';
  };
  const entrepriseDefaut = '';

  const devis = useMemo(() => [...bg.quotes].sort((a, b) => (b.issuedAt || '').localeCompare(a.issuedAt || '')), [bg.quotes]);
  const factures = useMemo(() => [...bg.invoices].sort((a, b) => (b.issuedAt || '').localeCompare(a.issuedAt || '')), [bg.invoices]);
  const commandes = useMemo(() => [...bg.orders].sort((a, b) => (b.orderedAt || '').localeCompare(a.orderedAt || '')), [bg.orders]);

  const vuesFactures = useMemo(() => {
    const m = new Map<string, ReturnType<typeof computeInvoiceView>>();
    for (const f of bg.invoices) m.set(f.id, computeInvoiceView(f, bg.payments, aujourdhui));
    return m;
  }, [bg.invoices, bg.payments, aujourdhui]);

  const impayes = useMemo(() => bg.invoices.reduce((s, f) => {
    const v = vuesFactures.get(f.id);
    return s + ((v && f.status !== 'brouillon' && f.status !== 'annulee') ? v.balance : 0);
  }, 0), [bg.invoices, vuesFactures]);

  const selectionne = useMemo(() => {
    if (!selection) return null;
    if (selection.kind === 'devis') return bg.quotes.find((q) => q.id === selection.id) ?? null;
    if (selection.kind === 'facture') return bg.invoices.find((f) => f.id === selection.id) ?? null;
    return bg.orders.find((o) => o.id === selection.id) ?? null;
  }, [selection, bg.quotes, bg.invoices, bg.orders]);

  /**
   * Enregistre la préparation d'une relance de devis dans son historique.
   * Contrairement aux autres événements, une relance n'est pas un effet
   * secondaire : si l'enregistrement échoue, l'erreur remonte à l'écran pour
   * ne jamais laisser croire à une relance tracée. Le détail dit exactement
   * ce qui s'est passé (copie ou ouverture de canal) sans inventer ni envoi,
   * ni consultation, ni réponse du client.
   */
  const enregistrerRelance = async (quote: Quote, canal: CanalMessage, action: 'copie' | 'ouverture') => {
    if (!workspaceId) throw new Error('Aucune entreprise active.');
    const contactRelance = bg.contacts.find((c) => c.id === quote.contactId);
    const canalLabel = CANAUX_MESSAGE.find((c) => c.value === canal)?.label ?? canal;
    const detail = `Relance ${action === 'copie' ? 'copiée' : 'préparée (ouverture du canal)'} via ${canalLabel} pour ${quote.number}${contactRelance ? ` (${contactDisplayName(contactRelance)})` : ''} — aucun envoi automatique ; aucune consultation ni réponse du client n’est enregistrée.`;
    await businessGrowApi.createModuleRecord(BG2_CATEGORIES.documentEvents, evenementDocumentToData({
      documentKind: 'devis', documentId: quote.id, documentNumber: quote.number,
      type: 'relance', detail, date: new Date().toISOString(), auteur: 'Propriétaire',
    }), null, workspaceId);
  };

  /* ------------------------------ actions ------------------------------ */

  const creerDocument = async (valeurs: {
    kind: 'devis' | 'facture'; contactId: string; entreprise: string;
    date: string; echeance: string; devise: string; conditions: string; lignes: SalesLine[];
  }) => {
    if (!workspaceId) throw new Error('Aucune entreprise active.');
    const erreurs = conversionErrors(valeurs.kind, { lines: valeurs.lignes, contactId: valeurs.contactId });
    if (erreurs.length) throw new Error(erreurs.join(' '));
    if (valeurs.kind === 'devis') {
      const numero = nextNumber('devis', bg.quotes.map((q) => q.number));
      const quote: Omit<Quote, 'id' | 'createdAt' | 'updatedAt'> = {
        number: numero, contactId: valeurs.contactId, status: 'brouillon',
        issuedAt: valeurs.date, expiresAt: valeurs.echeance, terms: valeurs.conditions,
        notes: valeurs.entreprise ? `Entreprise : ${valeurs.entreprise}` : '',
        currency: valeurs.devise, lines: valeurs.lignes, orderId: '',
      };
      const cree = await businessGrowApi.createModuleRecord(SALES_CATEGORIES.quotes, quoteToData({ ...quote, id: '', createdAt: '', updatedAt: '' }), null, workspaceId);
      await ecrireEvenement(workspaceId, 'devis', cree.recordId, numero, 'cree', `Devis ${numero} créé pour ${nomClient(valeurs.contactId)} (brouillon).`);
      setSelection({ kind: 'devis', id: cree.recordId });
    } else {
      const numero = nextNumber('facture', bg.invoices.map((f) => f.number));
      const facture: Omit<Invoice, 'id' | 'createdAt' | 'updatedAt'> = {
        number: numero, contactId: valeurs.contactId, orderId: '', quoteId: '', status: 'brouillon',
        issuedAt: valeurs.date, dueDate: valeurs.echeance, terms: valeurs.conditions,
        notes: valeurs.entreprise ? `Entreprise : ${valeurs.entreprise}` : '',
        currency: valeurs.devise, lines: valeurs.lignes, receivableId: '',
      };
      const cree = await businessGrowApi.createModuleRecord(SALES_CATEGORIES.invoices, invoiceToData({ ...facture, id: '', createdAt: '', updatedAt: '' }), null, workspaceId);
      await ecrireEvenement(workspaceId, 'facture', cree.recordId, numero, 'cree', `Facture ${numero} créée pour ${nomClient(valeurs.contactId)} (brouillon).`);
      setSelection({ kind: 'facture', id: cree.recordId });
    }
  };

  const majDevis = async (quote: Quote, patch: Partial<Quote>, type: TypeEvenementDocument, detail: string) => {
    if (!workspaceId) throw new Error('Aucune entreprise active.');
    const maj = { ...quote, ...patch, updatedAt: new Date().toISOString() };
    await businessGrowApi.updateModuleRecord(SALES_CATEGORIES.quotes, quote.id, quoteToData(maj), workspaceId);
    await ecrireEvenement(workspaceId, 'devis', quote.id, quote.number, type, detail);
  };

  const majFacture = async (facture: Invoice, patch: Partial<Invoice>, type: TypeEvenementDocument, detail: string) => {
    if (!workspaceId) throw new Error('Aucune entreprise active.');
    const maj = { ...facture, ...patch, updatedAt: new Date().toISOString() };
    await businessGrowApi.updateModuleRecord(SALES_CATEGORIES.invoices, facture.id, invoiceToData(maj), workspaceId);
    await ecrireEvenement(workspaceId, 'facture', facture.id, facture.number, type, detail);
    return maj;
  };

  const emettreFacture = async (facture: Invoice) => {
    if (!workspaceId) throw new Error('Aucune entreprise active.');
    let receivableId = facture.receivableId;
    if (!receivableId) {
      const cree = await businessGrowApi.createModuleRecord(
        FINANCE_CATEGORIES.receivables, invoiceToReceivableData(facture), null, workspaceId,
      );
      receivableId = cree.recordId;
    }
    // Sorties de stock liées à la vente (meme fonction que le module Catalogue,
    // idempotente par facture) : les produits sans stock suffisant ne creent
    // aucun mouvement — ils sont signales explicitement, jamais forces en negatif.
    const sorties = orderStockMovements(
      { id: facture.id, number: facture.number, lines: facture.lines },
      bg.products, bg.movements,
    );
    for (const sortie of sorties.movements) {
      await bg.storesCommuns.movements.create(sortie.data, sortie.dedupeKey);
    }
    const nomsSortis = sorties.movements.map((m) => {
      const produit = bg.products.find((pr) => pr.id === (m.data.productId as string));
      return produit ? produit.name : 'produit';
    });
    const detailStock = [
      nomsSortis.length ? ` Sorties de stock enregistrées (${nomsSortis.join(', ')}).` : ' Aucune sortie de stock (produits non suivis).',
      sorties.shortages.length ? ` Attention stock insuffisant : ${sorties.shortages.join(' ')}` : '',
    ].join('');
    await majFacture(facture, { status: 'envoyee', receivableId }, 'emis', `Facture ${facture.number} émise (créance liée créée, encaissements suivis depuis l'écran Argent).${detailStock}`);
  };

  const enregistrerPaiement = async (facture: Invoice, montant: number, date: string, methode: PaymentMethod, reference: string) => {
    if (!workspaceId) throw new Error('Aucune entreprise active.');
    if (!facture.receivableId) throw new Error('Émettez d’abord la facture pour encaisser un paiement.');
    const receivable = bg.receivables.find((r) => r.id === facture.receivableId);
    if (!receivable) throw new Error('Créance liée introuvable : vérifiez l’écran Argent avant d’encaisser.');
    const vue = computeReceivableView(receivable, bg.payments);
    const clientRequestId = `doc-${facture.id}-${Date.now()}`;
    const validation = validatePayment({ receivableId: receivable.id, amount: montant, paidAt: date, reference: reference || undefined, clientRequestId }, vue, bg.payments, aujourdhui);
    if (!validation.ok) throw new Error(validation.errors.join(' '));
    const paiement: Payment = {
      id: '', receivableId: receivable.id, amount: montant, paidAt: date, method: methode,
      reference: reference.trim(), note: `Paiement facture ${facture.number}`, author: '',
      clientRequestId, cancelled: false, cancellationReason: '', cancelledAt: '',
      createdAt: new Date().toISOString(),
    };
    await businessGrowApi.createModuleRecord(FINANCE_CATEGORIES.payments, paymentToData(paiement), null, workspaceId);
    await ecrireEvenement(workspaceId, 'facture', facture.id, facture.number, 'paiement', `Paiement de ${montant} ${facture.currency} enregistré le ${dateFr(date)}${reference.trim() ? ` (réf. ${reference.trim()})` : ''}.`);
  };

  const partager = async (kind: KindDoc, doc: Quote | Invoice | SalesOrder) => {
    if (!workspaceId) throw new Error('Aucune entreprise active.');
    const numero = doc.number;
    const lignes = doc.lines;
    const echeance = kind === 'devis' ? (doc as Quote).expiresAt : kind === 'facture' ? (doc as Invoice).dueDate : '';
    const date = kind === 'devis' ? (doc as Quote).issuedAt : kind === 'facture' ? (doc as Invoice).issuedAt : (doc as SalesOrder).orderedAt;
    const entreprise = doc.notes?.startsWith('Entreprise : ') ? doc.notes.slice('Entreprise : '.length).trim() : entrepriseDefaut;
    const snapshot = documentPartageableDe(kind, numero, date, echeance, doc.currency, conditionsDe(kind, doc), lignes, nomClient(doc.contactId), entreprise);
    const cree = await creerPartageSecurise({ workspaceId, documentKind: kind, documentId: doc.id, documentNumber: numero, snapshot, expireJours: expireJours ? Number(expireJours) : null });
    let lien = '';
    if (cree) {
      lien = lienPartageSecurise(cree.token);
      setPartageSecuriseActif(true);
      await businessGrowApi.createModuleRecord(BG2_CATEGORIES.documentShares, partageToData({
        documentKind: kind, documentId: doc.id, documentNumber: numero, mode: 'securise',
        shareId: cree.shareId, creeLe: new Date().toISOString(), vues: 0,
        premierApercuLe: '', dernierApercuLe: '', reponse: '', reponduLe: '',
      }), null, workspaceId);
      await ecrireEvenement(workspaceId, kind, doc.id, numero, 'lien_partage', `Lien de partage sécurisé créé pour consultation suivie (${numero})${expireJours ? `, valable ${expireJours} jours.` : ', sans expiration.'}`);
    } else {
      lien = lienPartageable(snapshot);
      await businessGrowApi.createModuleRecord(BG2_CATEGORIES.documentShares, partageToData({
        documentKind: kind, documentId: doc.id, documentNumber: numero, mode: 'fragment',
        shareId: '', creeLe: new Date().toISOString(), vues: null,
        premierApercuLe: '', dernierApercuLe: '', reponse: '', reponduLe: '',
      }), null, workspaceId);
      await ecrireEvenement(workspaceId, kind, doc.id, numero, 'lien_partage', `Lien de partage créé pour ${numero}. Suivi des consultations indisponible tant que la migration des partages sécurisés n’est pas appliquée.`);
    }
    setLienCopie(lien);
    return lien;
  };

  const imprimerPdf = (kind: KindDoc, doc: Quote | Invoice | SalesOrder) => {
    const echeance = kind === 'devis' ? (doc as Quote).expiresAt : kind === 'facture' ? (doc as Invoice).dueDate : '';
    const date = kind === 'devis' ? (doc as Quote).issuedAt : kind === 'facture' ? (doc as Invoice).issuedAt : (doc as SalesOrder).orderedAt;
    const entreprise = doc.notes?.startsWith('Entreprise : ') ? doc.notes.slice('Entreprise : '.length).trim() : entrepriseDefaut;
    const snapshot = documentPartageableDe(kind, doc.number, date, echeance, doc.currency, conditionsDe(kind, doc), doc.lines, nomClient(doc.contactId), entreprise);
    const html = documentImprimable(snapshot, 'fr');
    if (!ouvrirImprimable(html)) {
      setErreur('Le navigateur a bloqué la fenêtre d’impression. Autorisez les popups pour ce site, ou utilisez un lien partagé (page client avec version imprimable).');
    }
  };

  const convertirEnCommande = async (quote: Quote) => {
    if (!workspaceId) throw new Error('Aucune entreprise active.');
    const erreurs = conversionErrors('devis', quote);
    if (erreurs.length) throw new Error(erreurs.join(' '));
    const numero = nextNumber('commande', bg.orders.map((o) => o.number));
    const brouillon = quoteToOrderDraft(quote, numero);
    const cree = await businessGrowApi.createModuleRecord(SALES_CATEGORIES.orders, {
      number: brouillon.number, contactId: brouillon.contactId, quoteId: brouillon.quoteId,
      status: brouillon.status, orderedAt: brouillon.orderedAt, expectedAt: brouillon.expectedAt,
      notes: brouillon.notes, currency: brouillon.currency, lines: brouillon.lines, invoiceId: '',
    }, null, workspaceId);
    await majDevis(quote, { status: 'converti', orderId: cree.recordId }, 'converti', `Devis ${quote.number} converti en commande ${numero}.`);
    setSelection({ kind: 'commande', id: cree.recordId });
    setOnglet('commandes');
  };

  const facturerCommande = async (commande: SalesOrder) => {
    if (!workspaceId) throw new Error('Aucune entreprise active.');
    const numero = nextNumber('facture', bg.invoices.map((f) => f.number));
    const brouillon = orderToInvoiceDraft(commande, numero, aujourdhui);
    const cree = await businessGrowApi.createModuleRecord(SALES_CATEGORIES.invoices, invoiceToData({
      ...brouillon, id: '', createdAt: '', updatedAt: '',
    }), null, workspaceId);
    await ecrireEvenement(workspaceId, 'commande', commande.id, commande.number, 'converti', `Commande ${commande.number} facturée en ${numero} (brouillon à émettre).`);
    setSelection({ kind: 'facture', id: cree.recordId });
    setOnglet('factures');
  };

  /* ------------------------------ rendu ------------------------------ */

  const totauxSelection = selectionne ? computeTotals(selectionne.lines) : null;
  const rupturesSelection: string[] = (() => {
    if (!selection || selection.kind !== 'facture' || !selectionne || (selectionne as Invoice).status === 'brouillon') return [];
    const facture = selectionne as Invoice;
    const dejaSortis = new Set(bg.movements.filter((m) => m.orderId === facture.id && m.type === 'sortie').map((m) => m.productId));
    const noms = new Set<string>();
    for (const ligne of facture.lines) {
      const produit = bg.products.find((pr) => pr.id === ligne.productId);
      if (produit?.trackStock && !dejaSortis.has(produit.id)) noms.add(produit.name);
    }
    return [...noms];
  })();
  const consultation = selection
    ? consultationReelle(partagesEnrichis, selection.kind, selection.id)
    : { consulte: false, dernierApercuLe: '', vues: 0 };
  const evenementsSelection = selection
    ? evenementsPourDocument(bg.evenementsDocuments ?? [], selection.kind, selection.id)
    : [];
  const reponseClient = selection
    ? partagesEnrichis.find((p) => p.documentKind === selection.kind && p.documentId === selection.id && p.reponse)
    : undefined;
  const partagesSelection = selection
    ? partagesPourDocument(partagesEnrichis, selection.kind, selection.id)
    : [];

  const revoquerLien = async (miroirId: string, shareId: string, kind: KindDoc, numero: string) => {
    if (!workspaceId) throw new Error('Aucune entreprise active.');
    await lancer(async () => {
      const resultat = await revoquerPartageSecurise(workspaceId, shareId);
      if (resultat === null) throw new Error('Révocation impossible : la migration des partages sécurisés n’est pas encore appliquée.');
      if (resultat === false) throw new Error('Lien introuvable côté serveur (déjà révoqué ?).');
      await businessGrowApi.deleteModuleRecord(BG2_CATEGORIES.documentShares, miroirId, workspaceId);
      await ecrireEvenement(workspaceId, kind, selection?.id ?? '', numero, 'statut', `Lien de partage révoqué pour ${numero} : le lien ne fonctionne plus.`);
      await chargerStats();
    }, 'Lien révoqué : il ne fonctionne plus.');
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6" data-testid="documents-page">
      <EntetePage
        titre="Devis & factures"
        sousTitre="Documents commerciaux de vos clients CRM : création, partage par lien sécurisé, suivi réel des consultations et des paiements."
      aide={<>
          Créez devis et factures depuis vos clients CRM, partagez-les par lien sécurisé et suivez réellement les consultations et les paiements.
          Un document partagé ne déclenche aucun prélèvement automatique : le paiement reste un acte du client.
        </>} />

      <div className="mb-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Type de document">
        {(['devis', 'factures', 'commandes'] as Onglet[]).map((o) => (
          <button key={o} type="button" role="tab" aria-selected={onglet === o}
            onClick={() => setOnglet(o)}
            className={cn('rounded-full px-3.5 py-1.5 text-xs font-semibold capitalize transition',
              onglet === o ? 'bg-cyan-400 text-slate-950' : 'border border-white/10 text-slate-300 hover:border-cyan-400/40')}>
            {o} ({o === 'devis' ? devis.length : o === 'factures' ? factures.length : commandes.length})
          </button>
        ))}
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Devis en cours" valeur={String(devis.filter((q) => ['brouillon', 'envoye'].includes(q.status)).length)} sous="brouillons + envoyés" />
        <Stat label="Factures impayées" valeur={formatMontantSomme(impayes)} sous="soldes restant dus" />
        <Stat label="Documents consultés" valeur={String(new Set(partagesEnrichis.filter((p) => p.mode === 'securise' && p.premierApercuLe).map((p) => `${p.documentKind}:${p.documentId}`)).size)} sous={partageSecuriseActif ? 'consultations enregistrées serveur' : 'suivi non actif (migration en attente)'} />
        <Stat label="Partages sécurisés" valeur={partageSecuriseActif === null ? '…' : partageSecuriseActif ? 'Actif' : 'Non appliqué'} sous="migration bg_document_shares" />
      </div>

      {erreur && <p className="mb-3 rounded-xl border border-rose-400/30 bg-rose-400/10 px-4 py-2 text-sm text-rose-100">{erreur}</p>}
      {ok && <p className="mb-3 rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-2 text-sm text-emerald-100">{ok}</p>}
      {partageSecuriseActif === false && (
        <p className="mb-3 rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-2 text-sm text-amber-100">
          Le suivi des consultations n’est pas encore actif : la migration des partages sécurisés est préparée mais attend votre autorisation d’application. En attendant, les liens partagés sont de simples liens de lecture — aucun statut « consulté » n’est affiché.
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="space-y-4">
          <FormulaireCreation
            bg={bg} kind={onglet === 'commandes' ? 'devis' : onglet} occuper={occuper}
            onCreer={(v) => void lancer(() => creerDocument(v), 'Document créé en brouillon. Émettez-le avant partage.')}
          />

          {onglet === 'devis' && (
            <SuiviDevis bg={bg}
              onRelance={(quote, canalRelance, action) => void lancer(
                () => enregistrerRelance(quote, canalRelance, action),
                'Relance enregistrée dans l’historique du devis.')}
              ouvrirDevis={(id) => setSelection({ kind: 'devis', id })} />
          )}

          <Panneau titre={onglet === 'devis' ? 'Vos devis' : onglet === 'factures' ? 'Vos factures' : 'Vos commandes'}>
            {onglet === 'devis' && (devis.length ? devis.map((q) => (
              <LigneDocument key={q.id} kind="devis" numero={q.number} client={nomClient(q.contactId)}
                date={q.issuedAt} echeance={q.expiresAt} total={computeTotals(q.lines).total} devise={q.currency}
                statut={statutDevis(q, aujourdhui)} ton={tonDevis(q, aujourdhui)}
                actif={selection?.kind === 'devis' && selection.id === q.id}
                onClick={() => setSelection({ kind: 'devis', id: q.id })} />
            )) : <Vide texte="Aucun devis pour le moment. Créez-en un depuis un client du CRM ci-dessus." />)}
            {onglet === 'factures' && (factures.length ? factures.map((f) => {
              const v = vuesFactures.get(f.id);
              return (
                <LigneDocument key={f.id} kind="facture" numero={f.number} client={nomClient(f.contactId)}
                  date={f.issuedAt} echeance={f.dueDate} total={v?.totals.total ?? computeTotals(f.lines).total}
                  devise={f.currency} statut={v ? statusLabel('facture', v.effectiveStatus) : f.status}
                  ton={tonAssure(v ? statusTone('facture', v.effectiveStatus) : 'neutre')}
                  extra={v && ['partiellement_payee', 'en_retard'].includes(v.effectiveStatus) ? `reste ${formatMontantSomme(v.balance)}` : undefined}
                  actif={selection?.kind === 'facture' && selection.id === f.id}
                  onClick={() => setSelection({ kind: 'facture', id: f.id })} />
              );
            }) : <Vide texte="Aucune facture pour le moment. Créez-en une depuis un client du CRM ci-dessus." />)}
            {onglet === 'commandes' && (commandes.length ? commandes.map((o) => (
              <LigneDocument key={o.id} kind="commande" numero={o.number} client={nomClient(o.contactId)}
                date={o.orderedAt} echeance={o.expectedAt} total={computeTotals(o.lines).total} devise={o.currency}
                statut={statusLabel('commande', o.status)} ton={tonAssure(statusTone('commande', o.status))}
                actif={selection?.kind === 'commande' && selection.id === o.id}
                onClick={() => setSelection({ kind: 'commande', id: o.id })} />
            )) : <Vide texte="Aucune commande pour le moment. Convertissez un devis accepté en commande depuis son détail." />)}
          </Panneau>
        </div>

        <div>
          {!selectionne || !totauxSelection ? (
            <Panneau titre="Détail du document">
              <Vide texte="Sélectionnez un devis, une facture ou une commande pour voir ses lignes, son statut réel, ses partages et son historique." />
            </Panneau>
          ) : (
            <Panneau titre={`${selectionne.number} — ${nomClient(selectionne.contactId)}`}>
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span>Émis le {dateFr(selection!.kind === 'commande' ? (selectionne as SalesOrder).orderedAt : (selectionne as Quote | Invoice).issuedAt)}</span>
                  {selection!.kind !== 'commande' && (
                    <span>· échéance/validité {dateFr(selection!.kind === 'devis' ? (selectionne as Quote).expiresAt : (selectionne as Invoice).dueDate)}</span>
                  )}
                  {consultation.consulte && <BadgeStatut ton="cyan" texte={`Consulté le ${horodatage(consultation.dernierApercuLe)} (${consultation.vues} vue(s))`} />}
                  {reponseClient && (
                    <BadgeStatut ton={reponseClient.reponse === 'accepte' ? 'emerald' : 'rose'}
                      texte={`${reponseClient.reponse === 'accepte' ? 'Accepté' : 'Refusé'} par le client via le lien le ${horodatage(reponseClient.reponduLe)}`} />
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[480px] text-sm">
                    <thead>
                      <tr className="text-left text-[11px] uppercase tracking-wider text-slate-500">
                        <th className="py-1 pr-2">Désignation</th><th className="py-1 pr-2 text-right">Qté</th>
                        <th className="py-1 pr-2 text-right">Prix unit.</th><th className="py-1 pr-2 text-right">Remise</th>
                        <th className="py-1 pr-2 text-right">Taxe</th><th className="py-1 text-right">Total ligne</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectionne.lines.map((l) => (
                        <tr key={l.id} className="border-t border-white/[0.06] text-slate-200">
                          <td className="py-1.5 pr-2">{l.description}</td>
                          <td className="py-1.5 pr-2 text-right">{l.quantity}</td>
                          <td className="py-1.5 pr-2 text-right">{formatMontantSomme(l.unitPrice)}</td>
                          <td className="py-1.5 pr-2 text-right">{l.discountPct} %</td>
                          <td className="py-1.5 pr-2 text-right">{l.taxPct} %</td>
                          <td className="py-1.5 text-right">{formatMontantSomme(l.quantity * l.unitPrice * (1 - l.discountPct / 100) * (1 + l.taxPct / 100))}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="text-slate-200">
                      <tr className="border-t border-white/10"><td colSpan={5} className="py-1">Sous-total</td><td className="py-1 text-right">{formatMontantSomme(totauxSelection.subtotal)}</td></tr>
                      <tr><td colSpan={5} className="py-1">Remises</td><td className="py-1 text-right">-{formatMontantSomme(totauxSelection.discount)}</td></tr>
                      <tr><td colSpan={5} className="py-1">Taxes</td><td className="py-1 text-right">{formatMontantSomme(totauxSelection.tax)}</td></tr>
                      <tr className="font-bold text-white"><td colSpan={5} className="py-1.5">Total {selectionne.currency}</td><td className="py-1.5 text-right">{formatMontantSomme(totauxSelection.total)}</td></tr>
                    </tfoot>
                  </table>
                </div>
                {rupturesSelection.length > 0 && (
                  <p className="rounded-xl border border-amber-300/30 bg-amber-300/10 px-3 py-2 text-xs text-amber-200">
                    Stock non sorti pour : {rupturesSelection.join(', ')} — stock insuffisant au moment de l’émission (aucune quantité négative n’est inventée).
                    Enregistrez une entrée de stock depuis l’écran Stock, puis réémettez si besoin. La créance, elle, est bien créée.
                  </p>
                )}
                {conditionsDe(selection!.kind, selectionne) && <p className="text-xs text-slate-400">Conditions : {conditionsDe(selection!.kind, selectionne)}</p>}

                {selection!.kind === 'facture' && (
                  <PaiementFacture bg={bg} facture={selectionne as Invoice} view={vuesFactures.get((selectionne as Invoice).id)}
                    occuper={occuper} lancer={lancer} onPayer={(montant, date, methode, reference) => enregistrerPaiement(selectionne as Invoice, montant, date, methode, reference)} />
                )}

                <div className="flex flex-wrap gap-2">
                  {selection!.kind === 'devis' && (
                    <ActionsDevis quote={selectionne as Quote} occuper={occuper}
                      onEnvoye={() => void lancer(() => majDevis(selectionne as Quote, { status: 'envoye' }, 'envoye', `Devis ${(selectionne as Quote).number} marqué envoyé par le vendeur.`), 'Devis marqué envoyé.')}
                      onAccepte={() => void lancer(() => majDevis(selectionne as Quote, { status: 'accepte' }, 'accepte', `Devis ${(selectionne as Quote).number} marqué accepté.`), 'Devis marqué accepté.')}
                      onRefuse={() => void lancer(() => majDevis(selectionne as Quote, { status: 'refuse' }, 'refuse', `Devis ${(selectionne as Quote).number} marqué refusé.`), 'Devis marqué refusé.')}
                      onConvertir={() => void lancer(() => convertirEnCommande(selectionne as Quote), 'Commande créée depuis le devis.')} />
                  )}
                  {selection!.kind === 'facture' && (selectionne as Invoice).status === 'brouillon' && (
                    <button type="button" disabled={occuper} className={btnCyan}
                      onClick={() => void lancer(() => emettreFacture(selectionne as Invoice), 'Facture émise : créance créée, sorties de stock enregistrées ou signalées dans le détail.')}>
                      <Send size={14} /> Émettre la facture
                    </button>
                  )}
                  {selection!.kind === 'commande' && !(selectionne as SalesOrder).invoiceId && (
                    <button type="button" disabled={occuper} className={btnCyan}
                      onClick={() => void lancer(() => facturerCommande(selectionne as SalesOrder), 'Facture brouillon créée depuis la commande.')}>
                      <FileText size={14} /> Créer la facture
                    </button>
                  )}
                  <label className="flex items-center gap-1.5 text-xs text-slate-400">
                    Lien valable
                    <select className={inputCls + ' w-auto'} value={expireJours} onChange={(e) => setExpireJours(e.target.value)} aria-label="Expiration du lien de partage">
                      <option value="">Sans limite</option>
                      <option value="7">7 jours</option>
                      <option value="30">30 jours</option>
                    </select>
                  </label>
                  <button type="button" disabled={occuper || (selection!.kind !== 'commande' && (selectionne as Quote | Invoice).status === 'brouillon')}
                    className={btnCyan}
                    title={(selection!.kind !== 'commande' && (selectionne as Quote | Invoice).status === 'brouillon') ? 'Émettez ou marquez envoyé le document avant de le partager.' : undefined}
                    onClick={() => void lancer(async () => { await partager(selection!.kind, selectionne!); }, 'Lien de partage créé ci-dessous.')}>
                    <Link2 size={14} /> Partager (lien sécurisé)
                  </button>
                  <button type="button" className={btnGhost} onClick={() => imprimerPdf(selection!.kind, selectionne!)}>
                    <Printer size={14} /> PDF / Imprimer
                  </button>
                  <button type="button" className={btnGhost} onClick={() => void chargerStats()}>
                    Actualiser les consultations
                  </button>
                </div>
                {(selection!.kind !== 'commande' && (selectionne as Quote | Invoice).status === 'brouillon') && (
                  <p className="text-[11px] text-slate-500">Un brouillon ne se partage pas : émettez la facture ou marquez le devis envoyé d’abord.</p>
                )}

                {lienCopie && (
                  <div className="rounded-xl border border-cyan-400/25 bg-cyan-400/[0.06] p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300">Lien à envoyer à votre client (copiez-le dans WhatsApp/mail — l’envoi reste votre geste)</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <code className="min-w-0 flex-1 break-all text-xs text-cyan-100">{lienCopie}</code>
                      <button type="button" className={btnGhost} onClick={() => void navigator.clipboard?.writeText(lienCopie).catch(() => {})}>
                        <Copy size={13} /> Copier
                      </button>
                    </div>
                  </div>
                )}

                <div>
                  <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">Liens de partage</h3>
                  {partagesSelection.length ? (
                    <ul className="space-y-1.5">
                      {partagesSelection.map((p) => (
                        <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/[0.03] px-2.5 py-1.5 text-xs text-slate-300">
                          <span>
                            {p.mode === 'securise' ? 'Lien sécurisé' : 'Lien simple (sans suivi)'} — créé le {horodatage(p.creeLe)}
                            {p.mode === 'securise' && (p.vues !== null ? ` · ${p.vues} vue(s)` : '')}
                            {p.premierApercuLe ? ` · première consultation le ${horodatage(p.premierApercuLe)}` : ''}
                            {p.reponse ? ` · réponse client : ${p.reponse}` : ''}
                          </span>
                          {p.mode === 'securise' && p.shareId && (
                            <BoutonSupprimer libelle="Révoquer le lien" confirmation="Révoquer ce lien ? Le client ne pourra plus l’ouvrir."
                              onSupprimer={async () => revoquerLien(p.id, p.shareId, selection!.kind, selectionne!.number)} />
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : <p className="text-xs text-slate-500">Aucun lien de partage créé pour ce document.</p>}
                </div>

                <div>
                  <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">Historique du document</h3>
                  {evenementsSelection.length ? (
                    <ol className="space-y-1.5">
                      {evenementsSelection.map((e) => (
                        <li key={e.id} className="flex gap-2 text-xs text-slate-300">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-300" />
                          <span><strong className="text-white">{LIBELLES_EVENEMENT_DOCUMENT[e.type]}</strong> — {e.detail} <span className="text-slate-500">({horodatage(e.date)})</span></span>
                        </li>
                      ))}
                    </ol>
                  ) : <p className="text-xs text-slate-500">Aucun événement enregistré pour le moment.</p>}
                </div>
              </div>
            </Panneau>
          )}
        </div>
      </div>
    </div>
  );
}

function formatMontantSomme(v: number): string {
  return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(Math.round(v));
}

function statutDevis(q: Quote, today: string): string {
  if (quoteIsExpired(q, today)) return 'Expiré';
  return statusLabel('devis', q.status);
}
function tonDevis(q: Quote, today: string): TonBadge {
  if (quoteIsExpired(q, today)) return 'amber';
  return tonAssure(statusTone('devis', q.status));
}

function LigneDocument({ kind, numero, client, date, echeance, total, devise, statut, ton, extra, actif, onClick }: {
  kind: KindDoc; numero: string; client: string; date: string; echeance: string;
  total: number; devise: string; statut: string; ton: TonBadge;
  extra?: string; actif: boolean; onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick}
      className={cn('flex w-full items-center justify-between gap-3 border-b border-white/[0.05] px-1 py-2.5 text-left transition hover:bg-white/[0.03]',
        actif && 'rounded-lg bg-white/[0.05]')}>
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold text-white">{kind === 'facture' ? 'Facture' : kind === 'devis' ? 'Devis' : 'Commande'} {numero}</span>
        <span className="block truncate text-xs text-slate-400">{client} · {dateFr(date)}{echeance ? ` · échéance ${dateFr(echeance)}` : ''}{extra ? ` · ${extra}` : ''}</span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        <span className="text-sm font-bold text-cyan-200">{formatMontantSomme(total)} {devise}</span>
        <BadgeStatut ton={ton} texte={statut} />
      </span>
    </button>
  );
}

function ActionsDevis({ quote, occuper, onEnvoye, onAccepte, onRefuse, onConvertir }: {
  quote: Quote; occuper: boolean;
  onEnvoye: () => void; onAccepte: () => void; onRefuse: () => void; onConvertir: () => void;
}) {
  return (
    <>
      {quote.status === 'brouillon' && (
        <button type="button" disabled={occuper} className={btnCyan} onClick={onEnvoye}><Send size={14} /> Marquer envoyé</button>
      )}
      {quote.status === 'envoye' && (<>
        <button type="button" disabled={occuper} className={btnGhost} onClick={onAccepte}><Check size={14} /> Marquer accepté</button>
        <button type="button" disabled={occuper} className={btnGhost} onClick={onRefuse}><X size={14} /> Marquer refusé</button>
      </>)}
      {quote.status === 'accepte' && (
        <button type="button" disabled={occuper} className={btnCyan} onClick={onConvertir}><FileText size={14} /> Convertir en commande</button>
      )}
    </>
  );
}

type FiltreSuiviDevis = 'tous' | Exclude<CategorieSuiviDevis, 'brouillon'>;

const TONS_SUIVI_DEVIS: Record<Exclude<CategorieSuiviDevis, 'brouillon'>, TonBadge> = {
  en_attente: 'cyan', a_relancer: 'amber', accepte: 'emerald', refuse: 'rose', expire: 'neutre',
};
const CATEGORIES_RELANCABLES: ReadonlySet<CategorieSuiviDevis> = new Set(['en_attente', 'a_relancer', 'expire']);

/**
 * Suivi commercial des devis envoyés sans réponse.
 *
 * Les lignes viennent de `lignesSuiviDevis` (statut réel + date de validité +
 * ancienneté du marquage envoyé, seuil de relance `SEUIL_RELANCE_DEVIS_JOURS`).
 * La relance utilise le scénario P2 `relance_apres_devis` (modèle personnalisé
 * du workspace prioritaire via `resoudreModele`), rempli avec les informations
 * exactes du devis et du client ; les variables introuvables sont signalées,
 * jamais inventées. Copier ou ouvrir un canal pré-rempli n'envoie rien : ces
 * gestes sont seulement datés dans l'historique du devis (« Relance préparée »),
 * sans aucun statut de consultation ou de réponse fabriqué. Le lien du devis
 * n'est pas reconstruit (le jeton n'est jamais conservé) : il reste une variable
 * à compléter par l'utilisateur.
 */
function SuiviDevis({ bg, onRelance, ouvrirDevis }: {
  bg: BGCharge;
  onRelance: (quote: Quote, canal: CanalMessage, action: 'copie' | 'ouverture') => void;
  ouvrirDevis: (id: string) => void;
}) {
  const [filtre, setFiltre] = useState<FiltreSuiviDevis>('tous');
  const [relanceId, setRelanceId] = useState('');
  const [canal, setCanal] = useState<CanalMessage>('whatsapp');
  const [copieFait, setCopieFait] = useState(false);
  const [erreurCopie, setErreurCopie] = useState('');

  const lignes = useMemo(() => lignesSuiviDevis(bg.quotes), [bg.quotes]);
  const suivis = lignes.filter((l) => l.categorie !== 'brouillon');
  const brouillons = lignes.length - suivis.length;
  const compte = (cat: Exclude<CategorieSuiviDevis, 'brouillon'>) =>
    suivis.filter((l) => l.categorie === cat).length;
  const visibles = filtre === 'tous' ? suivis : suivis.filter((l) => l.categorie === filtre);
  const ligneRelance: LigneSuiviDevis | null = lignes.find((l) => l.quote.id === relanceId) ?? null;

  const basculerRelance = (id: string) => {
    setRelanceId((courant) => (courant === id ? '' : id));
    setCopieFait(false); setErreurCopie('');
  };

  const contactRelance = ligneRelance ? bg.contacts.find((c) => c.id === ligneRelance.quote.contactId) : undefined;
  const quoteRelance = ligneRelance?.quote ?? null;
  const entrepriseRelance = quoteRelance?.notes?.startsWith('Entreprise : ')
    ? quoteRelance.notes.slice('Entreprise : '.length).trim() : '';
  const variablesRelance: Record<string, string> = ligneRelance ? {
    client: contactRelance ? contactDisplayName(contactRelance) : '',
    entreprise: entrepriseRelance,
    numero: ligneRelance.quote.number,
    montant: `${formatMontantSomme(ligneRelance.total)} ${ligneRelance.quote.currency}`,
    echeance: ligneRelance.quote.expiresAt ? dateFr(ligneRelance.quote.expiresAt) : '',
  } : {};
  const modeleRelance = resoudreModele('relance_apres_devis', canal, bg.modelesMessages);
  const texteRempli = modeleRelance ? remplirModele(modeleRelance.texte, variablesRelance) : null;
  const objetRempli = modeleRelance ? remplirModele(modeleRelance.objet, variablesRelance) : null;
  const telephoneRelance = contactRelance?.whatsapp || contactRelance?.phone || '';
  const lienWa = texteRempli ? lienWhatsApp(telephoneRelance, texteRempli.texte) : null;
  const lienSms = canal === 'sms' && telephoneRelance && texteRempli
    ? `sms:${telephoneRelance.replace(/[^\d+]/g, '')}?&body=${encodeURIComponent(texteRempli.texte)}` : null;
  const lienMail = canal === 'email' && texteRempli
    ? `mailto:${contactRelance?.email ?? ''}?subject=${encodeURIComponent(objetRempli?.texte ?? '')}&body=${encodeURIComponent(texteRempli.texte)}` : null;
  const lienOuverture = canal === 'whatsapp' ? lienWa : canal === 'sms' ? lienSms : lienMail;
  const libelleOuverture = canal === 'whatsapp' ? 'Ouvrir dans WhatsApp'
    : canal === 'sms' ? 'Ouvrir l’application SMS' : 'Ouvrir dans l’e-mail';

  const copierRelance = async () => {
    if (!quoteRelance || !texteRempli) return;
    setErreurCopie(''); setCopieFait(false);
    const complet = canal === 'email' && objetRempli?.texte
      ? `Objet : ${objetRempli.texte}\n\n${texteRempli.texte}` : texteRempli.texte;
    try {
      await navigator.clipboard.writeText(complet);
      setCopieFait(true);
      onRelance(quoteRelance, canal, 'copie');
    } catch {
      setErreurCopie('Copie impossible dans ce navigateur (permissions). Sélectionnez le texte de l’aperçu et copiez-le manuellement — rien n’est parti automatiquement.');
    }
  };

  const filtres: { valeur: FiltreSuiviDevis; libelle: string; nombre: number }[] = [
    { valeur: 'tous', libelle: 'Tous', nombre: suivis.length },
    { valeur: 'en_attente', libelle: 'En attente', nombre: compte('en_attente') },
    { valeur: 'a_relancer', libelle: 'À relancer', nombre: compte('a_relancer') },
    { valeur: 'accepte', libelle: 'Acceptés', nombre: compte('accepte') },
    { valeur: 'refuse', libelle: 'Refusés', nombre: compte('refuse') },
    { valeur: 'expire', libelle: 'Expirés', nombre: compte('expire') },
  ];

  return (
    <Panneau titre="Suivi des devis envoyés">
      <p className="mb-3 text-xs leading-relaxed text-slate-400">
        Devis marqués envoyés, triés par priorité de relance. La date affichée est celle du marquage « envoyé »
        enregistré par le vendeur : aucune consultation du client n’est déduite ni affichée sans preuve serveur.
      </p>
      <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Filtrer le suivi des devis">
        {filtres.map((f) => (
          <button key={f.valeur} type="button" aria-pressed={filtre === f.valeur}
            onClick={() => setFiltre(f.valeur)}
            className={filtre === f.valeur ? btnCyan + ' px-2.5 py-1 text-xs' : btnGhost + ' px-2.5 py-1 text-xs'}>
            {f.libelle} ({f.nombre})
          </button>
        ))}
      </div>
      {brouillons > 0 && (
        <p className="mb-3 text-xs text-slate-500">
          {brouillons} devis brouillon(s), pas encore envoyé(s), hors de ce suivi.
        </p>
      )}
      {visibles.length === 0 ? (
        <Vide texte={suivis.length === 0
          ? 'Aucun devis envoyé pour le moment : marquez un devis comme envoyé pour le suivre ici.'
          : 'Aucun devis dans cette catégorie.'} />
      ) : (
        <ul className="space-y-2">
          {visibles.map((ligne) => {
            const { quote, categorie, joursSansReponse } = ligne;
            if (categorie === 'brouillon') return null;
            const contact = bg.contacts.find((c) => c.id === quote.contactId);
            const ouvert = relanceId === quote.id;
            const relancable = CATEGORIES_RELANCABLES.has(categorie);
            return (
              <li key={quote.id} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button type="button" onClick={() => ouvrirDevis(quote.id)}
                    className="text-sm font-semibold text-white hover:text-cyan-200">
                    Devis {quote.number}
                  </button>
                  <BadgeStatut ton={TONS_SUIVI_DEVIS[categorie]} texte={LIBELLES_SUIVI_DEVIS[categorie]} />
                </div>
                <p className="mt-1 text-xs text-slate-300">
                  {contact ? contactDisplayName(contact) : 'Client non renseigné'} · {formatMontantSomme(ligne.total)} {quote.currency}
                </p>
                {(categorie === 'en_attente' || categorie === 'a_relancer') && (
                  <p className="mt-0.5 text-xs text-slate-400">
                    {joursSansReponse !== null
                      ? `Marqué envoyé le ${dateFr(quote.updatedAt || quote.issuedAt)} · ${joursSansReponse} j sans réponse`
                      : 'Marqué envoyé (date non renseignée)'}
                    {categorie === 'a_relancer' ? ` — au-delà du seuil de relance (${SEUIL_RELANCE_DEVIS_JOURS} j)` : ''}
                  </p>
                )}
                {categorie === 'expire' && (
                  <p className="mt-0.5 text-xs text-slate-400">
                    {quote.expiresAt ? `Validité dépassée le ${dateFr(quote.expiresAt)}` : 'Devis expiré'}
                  </p>
                )}
                {(categorie === 'accepte' || categorie === 'refuse') && quote.updatedAt && (
                  <p className="mt-0.5 text-xs text-slate-400">Statut enregistré le {dateFr(quote.updatedAt)}</p>
                )}
                {relancable && (
                  <button type="button" className={btnGhost + ' mt-2'} onClick={() => basculerRelance(quote.id)}>
                    {ouvert ? 'Fermer la relance' : 'Relancer'}
                  </button>
                )}
                {ouvert && ligneRelance?.quote.id === quote.id && (
                  <div className="mt-3 rounded-xl border border-white/[0.08] bg-white/[0.02] p-3">
                    <div className="mb-2 flex flex-wrap items-center gap-1.5" role="group" aria-label="Canal de la relance">
                      {CANAUX_MESSAGE.map((c) => (
                        <button key={c.value} type="button" aria-pressed={canal === c.value}
                          onClick={() => { setCanal(c.value); setCopieFait(false); setErreurCopie(''); }}
                          className={canal === c.value ? btnCyan + ' px-2.5 py-1 text-xs' : btnGhost + ' px-2.5 py-1 text-xs'}>
                          {c.label}
                        </button>
                      ))}
                      {modeleRelance?.source === 'personnalise' && (
                        <span className="text-xs text-slate-500">Modèle personnalisé : {modeleRelance.nom}</span>
                      )}
                    </div>
                    {canal === 'email' && objetRempli && (
                      <p className="mb-1.5 text-xs font-semibold text-slate-300">Objet : {objetRempli.texte}</p>
                    )}
                    <ZoneTexte readOnly value={texteRempli?.texte ?? ''} minRows={6} className={inputCls}
                      aria-label="Message de relance pré-rempli" />
                    {texteRempli && texteRempli.manquantes.length > 0 && (
                      <p className="mt-1.5 text-xs leading-relaxed text-amber-200">
                        À compléter avant l’envoi : {texteRempli.manquantes.map((v) => LIBELLES_VARIABLES[v] ?? v).join(', ')}.
                        {' '}Pour le lien du devis, créez un lien de partage depuis le détail du devis puis collez-le ici.
                      </p>
                    )}
                    {copieFait && (
                      <p className="mt-1.5 text-xs text-emerald-300">
                        Message copié — relance datée dans l’historique du devis. Rien n’a été envoyé.
                      </p>
                    )}
                    {erreurCopie && <p className="mt-1.5 text-xs text-rose-300">{erreurCopie}</p>}
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button type="button" className={btnCyan} onClick={() => void copierRelance()}>
                        <Copy size={14} /> Copier le message
                      </button>
                      {lienOuverture ? (
                        <a href={lienOuverture} target="_blank" rel="noreferrer" className={btnGhost}
                          onClick={() => { if (quoteRelance) onRelance(quoteRelance, canal, 'ouverture'); }}>
                          {libelleOuverture}
                        </a>
                      ) : (
                        <button type="button" disabled className={btnGhost + ' opacity-50'}>{libelleOuverture}</button>
                      )}
                    </div>
                    {!lienOuverture && (
                      <p className="mt-1.5 text-xs text-amber-200">
                        {canal === 'email'
                          ? 'Aucune adresse e-mail pour ce client : complétez sa fiche CRM ou utilisez la copie du message.'
                          : 'Aucun numéro joignable pour ce client sur ce canal : complétez sa fiche CRM ou utilisez la copie du message.'}
                      </p>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-3 text-xs leading-relaxed text-slate-500">
        Copier ou ouvrir un canal ne déclenche aucun envoi automatique. Chaque préparation est datée dans
        l’historique du devis ; ni consultation ni réponse du client ne sont inventées.
      </p>
    </Panneau>
  );
}

function PaiementFacture({ bg, facture, view, occuper, lancer, onPayer }: {
  bg: BGCharge; facture: Invoice; view: ReturnType<typeof computeInvoiceView> | undefined;
  occuper: boolean;
  lancer: (fn: () => Promise<void>, msg: string) => Promise<void>;
  onPayer: (montant: number, date: string, methode: PaymentMethod, reference: string) => Promise<void>;
}) {
  const [montant, setMontant] = useState('');
  const [date, setDate] = useState(todayIso());
  const [methode, setMethode] = useState<PaymentMethod>('mobile_money');
  const [reference, setReference] = useState('');
  useEffect(() => { setMontant(view && view.balance > 0 ? String(view.balance) : ''); }, [facture.id, view?.balance]);

  const paiements = bg.payments.filter((p) => facture.receivableId && p.receivableId === facture.receivableId && !p.cancelled);
  if (facture.status === 'brouillon' || facture.status === 'annulee') {
    return <p className="text-xs text-slate-500">L’encaissement se débloque après l’émission de la facture (une créance liée est alors créée automatiquement).</p>;
  }
  return (
    <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Encaissements</h3>
      {view && (
        <p className="mt-1 text-xs text-slate-300">
          Total {formatMontantSomme(view.totals.total)} {facture.currency} · déjà payé {formatMontantSomme(view.paid)} · reste dû <strong className="text-white">{formatMontantSomme(view.balance)}</strong>
        </p>
      )}
      {paiements.length > 0 && (
        <ul className="mt-1.5 space-y-1 text-xs text-slate-400">
          {paiements.map((p) => (
            <li key={p.id}>· {formatMontantSomme(p.amount)} {facture.currency} le {dateFr(p.paidAt)} ({p.method}){p.reference ? ` — réf. ${p.reference}` : ''}</li>
          ))}
        </ul>
      )}
      {view && view.balance > 0 && (
        <form className="mt-2.5 grid gap-2 sm:grid-cols-[1fr_1fr_1fr_1fr_auto]" onSubmit={(e: FormEvent) => {
          e.preventDefault();
          const m = Number(montant.replace(',', '.'));
          void lancer(() => onPayer(m, date, methode, reference), m >= view.balance ? 'Facture soldée : statut Payée.' : 'Paiement partiel enregistré.');
        }}>
          <Champ label="Montant"><input className={inputCls} inputMode="decimal" value={montant} onChange={(e) => setMontant(e.target.value)} required /></Champ>
          <Champ label="Date"><input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} required /></Champ>
          <Champ label="Méthode">
            <select className={inputCls} value={methode} onChange={(e) => setMethode(e.target.value as PaymentMethod)}>
              <option value="mobile_money">Mobile Money</option>
              <option value="especes">Espèces</option>
              <option value="virement">Virement</option>
              <option value="carte">Carte</option>
              <option value="cheque">Chèque</option>
              <option value="autre">Autre</option>
            </select>
          </Champ>
          <Champ label="Référence (optionnel)"><input className={inputCls} value={reference} onChange={(e) => setReference(e.target.value)} placeholder="OM-…" /></Champ>
          <button type="submit" disabled={occuper} className={cn(btnCyan, 'self-end')}>Enregistrer</button>
        </form>
      )}
      {view && view.balance <= 0 && <p className="mt-1 text-xs text-emerald-300">Facture soldée.</p>}
    </div>
  );
}

export function FormulaireCreation({ bg, kind, occuper, onCreer }: {
  bg: BGCharge; kind: 'devis' | 'factures'; occuper: boolean;
  onCreer: (v: {
    kind: 'devis' | 'facture'; contactId: string; entreprise: string;
    date: string; echeance: string; devise: string; conditions: string; lignes: SalesLine[];
  }) => void;
}) {
  const [contactId, setContactId] = useState('');
  const [entreprise, setEntreprise] = useState('');
  const [date, setDate] = useState(todayIso());
  const [echeance, setEcheance] = useState(() => addDays(todayIso(), 30));
  const [devise, setDevise] = useState('XOF');
  const [conditions, setConditions] = useState('');
  const [lignes, setLignes] = useState<LigneForm[]>([ligneVide()]);
  const [erreurForm, setErreurForm] = useState('');

  const clients = useMemo(
    () => bg.contacts.filter((c) => c.status !== 'archive'),
    [bg.contacts],
  );
  const produits = useMemo(() => bg.products.filter((p) => p.active), [bg.products]);

  const majLigne = (i: number, patch: Partial<LigneForm>) =>
    setLignes((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const choisirProduit = (i: number, productId: string) => {
    const produit = produits.find((p) => p.id === productId);
    majLigne(i, {
      productId,
      ...(produit ? { description: produit.name, unitPrice: produit.price !== null ? String(produit.price) : '' } : {}),
    });
  };

  const retirerLigne = (i: number) =>
    setLignes((ls) => (ls.length <= 1 ? ls : ls.filter((_, j) => j !== i)));

  // Lignes converties avec les mêmes règles que la validation à l'envoi :
  // les montants affichés sont donc ceux qui seront réellement enregistrés.
  const lignesNumeriques = useMemo<SalesLine[]>(() => lignes.map((l, i) => ({
    id: `l-${i + 1}`, productId: l.productId, description: l.description.trim(),
    quantity: Number(l.quantity.replace(',', '.')) || 0,
    unitPrice: Number(l.unitPrice.replace(',', '.')) || 0,
    discountPct: Math.min(100, Math.max(0, Number(l.discountPct.replace(',', '.')) || 0)),
    taxPct: Math.max(0, Number(l.taxPct.replace(',', '.')) || 0),
  })), [lignes]);
  const totaux = useMemo(() => computeTotals(lignesNumeriques), [lignesNumeriques]);
  const deviseAffichee = devise.trim().toUpperCase() || 'XOF';

  const soumettre = (e: FormEvent) => {
    e.preventDefault();
    setErreurForm('');
    if (!contactId) { setErreurForm('Choisissez un client du CRM.'); return; }
    const lignesValides: SalesLine[] = [];
    for (const [i, l] of lignes.entries()) {
      const quantity = Number(l.quantity.replace(',', '.'));
      const unitPrice = Number(l.unitPrice.replace(',', '.'));
      if (!l.description.trim() || !(quantity > 0) || !(unitPrice >= 0)) {
        setErreurForm(`Ligne ${i + 1} : description, quantité positive et prix requis.`);
        return;
      }
      lignesValides.push({
        id: `l-${i + 1}`, productId: l.productId, description: l.description.trim(),
        quantity, unitPrice,
        discountPct: Math.min(100, Math.max(0, Number(l.discountPct.replace(',', '.')) || 0)),
        taxPct: Math.max(0, Number(l.taxPct.replace(',', '.')) || 0),
      });
    }
    onCreer({
      kind: kind === 'devis' ? 'devis' : 'facture', contactId, entreprise: entreprise.trim(),
      date, echeance, devise: devise.trim().toUpperCase() || 'XOF', conditions: conditions.trim(), lignes: lignesValides,
    });
  };

  return (
    <Panneau
      titre={kind === 'devis' ? 'Nouveau devis (depuis un client CRM)' : 'Nouvelle facture (depuis un client CRM)'}
      description={kind === 'devis'
        ? "Renseignez le client, ajoutez une carte par produit ou prestation, puis vérifiez les totaux : le devis sera enregistré en brouillon, sans engagement."
        : "Renseignez le client, ajoutez une carte par produit ou prestation, puis vérifiez les totaux : la facture sera enregistrée en brouillon, prête à recevoir vos paiements."}
    >
      <form onSubmit={soumettre} className="space-y-5">
        {erreurForm && <p role="alert" className="rounded-lg border border-rose-400/30 bg-rose-400/10 px-3 py-2 text-sm text-rose-100">{erreurForm}</p>}

        <SectionFormulaire titre="Informations générales" description="Qui reçoit ce document, à quelle date, et dans quelle devise les montants sont-ils exprimés ?">
          <div className="grid gap-3 sm:grid-cols-2">
            <Champ label="Client (CRM)" requis aide="Le destinataire du document, choisi parmi vos contacts CRM.">
              <select className={inputCls} value={contactId} onChange={(e) => setContactId(e.target.value)} required>
                <option value="">Choisir un client…</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{contactDisplayName(c)}{c.company ? ` — ${c.company}` : ''}</option>)}
              </select>
            </Champ>
            <Champ label="Votre entreprise (sur le document)" aide="Nom affiché en en-tête du document imprimé ou partagé.">
              <input className={inputCls} value={entreprise} onChange={(e) => setEntreprise(e.target.value)} placeholder="Ex. SORAHNEX SARL" />
            </Champ>
            <Champ label="Date d’émission" requis>
              <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} required />
            </Champ>
            <Champ
              label={kind === 'devis' ? 'Validité jusqu’au' : 'Échéance'} requis
              aide={kind === 'devis' ? "Dernier jour où le client peut accepter ce devis." : "Date à laquelle le paiement est attendu."}
            >
              <input type="date" className={inputCls} value={echeance} onChange={(e) => setEcheance(e.target.value)} required />
            </Champ>
            <Champ label="Devise" aide="Code utilisé pour tous les montants du document (ex. XOF, EUR).">
              <input className={inputCls} value={devise} onChange={(e) => setDevise(e.target.value.toUpperCase().slice(0, 8))} placeholder="XOF" />
            </Champ>
          </div>
        </SectionFormulaire>

        <SectionFormulaire
          titre="Lignes du document"
          description="Une carte par produit ou prestation. Le montant de chaque ligne se calcule automatiquement — aucun total à saisir à la main."
        >
          <div className="space-y-3">
            {lignes.map((l, i) => {
              const montantLigne = computeTotals([lignesNumeriques[i]]).total;
              return (
                <div key={i} className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 sm:p-4">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-white">Ligne {i + 1}</h4>
                    <button
                      type="button" onClick={() => retirerLigne(i)} disabled={lignes.length <= 1}
                      aria-label={`Supprimer la ligne ${i + 1}`} title="Supprimer cette ligne"
                      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-200 transition hover:bg-rose-400/10 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Trash2 size={14} /> Supprimer
                    </button>
                  </div>
                  <div className="space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Champ label="Produit du catalogue (optionnel)" aide="Choisir un produit remplit la désignation et le prix ; sinon, saisissez une ligne libre.">
                        <select className={inputCls} value={l.productId} onChange={(e) => choisirProduit(i, e.target.value)} aria-label="Produit du catalogue">
                          <option value="">Ligne libre…</option>
                          {produits.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                      </Champ>
                      <Champ label="Désignation" requis>
                        <input className={inputCls} value={l.description} onChange={(e) => majLigne(i, { description: e.target.value })} placeholder="Ex. Prestation de conseil — 5 jours" aria-label="Désignation" />
                      </Champ>
                    </div>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <Champ label="Quantité" requis>
                        <input className={inputCls} inputMode="decimal" value={l.quantity} onChange={(e) => majLigne(i, { quantity: e.target.value })} placeholder="1" aria-label="Quantité" />
                      </Champ>
                      <Champ label={`Prix unitaire (${deviseAffichee})`} requis>
                        <input className={inputCls} inputMode="decimal" value={l.unitPrice} onChange={(e) => majLigne(i, { unitPrice: e.target.value })} placeholder="Ex. 150000" aria-label="Prix unitaire" />
                      </Champ>
                      <Champ label="Remise (%)" aide="Laisser à 0 si aucune remise.">
                        <input className={inputCls} inputMode="decimal" value={l.discountPct} onChange={(e) => majLigne(i, { discountPct: e.target.value })} placeholder="0" aria-label="Remise %" />
                      </Champ>
                      <Champ label="TVA (%)" aide="Laisser à 0 si le prix est déjà TTC ou non taxable.">
                        <input className={inputCls} inputMode="decimal" value={l.taxPct} onChange={(e) => majLigne(i, { taxPct: e.target.value })} placeholder="0" aria-label="Taxe %" />
                      </Champ>
                    </div>
                    <p className="text-right text-sm text-slate-400">
                      Montant de la ligne :{' '}
                      <strong className="font-semibold text-cyan-200">{formatMontantSomme(montantLigne)} {deviseAffichee}</strong>
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
          <button type="button" className={btnGhost} onClick={() => setLignes((ls) => [...ls, ligneVide()])}>+ Ajouter une ligne</button>
        </SectionFormulaire>

        <SectionFormulaire titre="Totaux calculés automatiquement" description="Mise à jour en direct à chaque modification des lignes.">
          <div className="space-y-1.5 rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 text-sm sm:p-4" data-testid="totaux-document">
            <p className="flex items-center justify-between text-slate-400"><span>Sous-total (avant remise)</span><span>{formatMontantSomme(totaux.subtotal)} {deviseAffichee}</span></p>
            <p className="flex items-center justify-between text-slate-400"><span>Remises</span><span>−{formatMontantSomme(totaux.discount)} {deviseAffichee}</span></p>
            <p className="flex items-center justify-between text-slate-400"><span>Taxes</span><span>{formatMontantSomme(totaux.tax)} {deviseAffichee}</span></p>
            <p className="flex items-center justify-between border-t border-white/[0.08] pt-2 text-base font-bold text-white"><span>Total {deviseAffichee}</span><span className="text-cyan-200">{formatMontantSomme(totaux.total)} {deviseAffichee}</span></p>
          </div>
        </SectionFormulaire>

        <SectionFormulaire titre="Conditions commerciales" description="Conditions affichées telles quelles sur le document imprimé ou partagé.">
          <Champ label="Conditions (affichées sur le document)">
            <ZoneTexte className={inputCls} minRows={4} value={conditions} onChange={(e) => setConditions(e.target.value)} placeholder="Ex. Paiement à 30 jours par virement bancaire. Offre valable jusqu'à la date de validité ci-dessus. Livraison sous 7 jours ouvrés après réception du paiement…" />
          </Champ>
        </SectionFormulaire>

        <div className="space-y-2">
          <button type="submit" disabled={occuper} className={cn(btnCyan, 'w-full justify-center sm:w-auto')}>
            <FileText size={14} /> {occuper ? 'Création…' : kind === 'devis' ? 'Créer le devis (brouillon)' : 'Créer la facture (brouillon)'}
          </button>
          <p className="text-xs leading-relaxed text-slate-500">
            {kind === 'devis'
              ? "Le devis sera enregistré en brouillon. Vous pourrez ensuite l'envoyer ou le partager au client, l'imprimer, puis le convertir en commande une fois accepté."
              : "La facture sera enregistrée en brouillon. Ajoutez les paiements reçus au fil de l'eau depuis sa fiche pour suivre le reste à payer."}
          </p>
        </div>
      </form>
    </Panneau>
  );
}
