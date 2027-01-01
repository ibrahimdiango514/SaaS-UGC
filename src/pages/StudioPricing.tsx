/**
 * Tarification du Studio SORAHNEX.
 *
 * Sources de vérité :
 *  - Les packs (prix + crédits + recommandation) viennent de la base via
 *    `studio_credit_grid()` : ils sont administrables sans redéploiement.
 *  - Le nombre de crédits d'une génération est calculé côté serveur par
 *    `reelora-video` (coût fournisseur × change × marge ÷ valeur du crédit).
 *    Le navigateur ne fait aucun calcul de facturation.
 *
 * Paiement : lorsque le paiement en ligne SasPay est activé côté serveur, l'achat
 * passe par `PaymentDialog` (prix, frais et confirmation fournis par le serveur).
 * Sinon, le parcours historique est conservé : commande validée par un
 * administrateur.
 *
 * Périmètre : Studio uniquement. SORAHNEX Grow a ses propres abonnements.
 */

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle, Check, Coins, CreditCard, History, Loader2, Sparkles, Star,
} from 'lucide-react';
import { Badge, Button, LoadingState, ErrorState, Banner, cn } from '../components/ui';
import { HelpHint, AideFonction } from '../components/HelpHint';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { asAppError } from '../lib/errors';
import { formatDate } from '../lib/format';
import { rpc } from '../lib/api';
import PaymentDialog from '../components/PaymentDialog';
import {
  PAYMENT_STATE_LABELS, PAYMENT_STATE_TONES, catalogPrice, formatAmount, getPaymentOptions, listMyPayments, refundBadge,
  type PaymentItem, type PaymentOptions, type PaymentOrder,
} from '../lib/payments';
import {
  CUSTOM_RECHARGE, STUDIO_CREDIT_POLICY, creditsForXof, packsFromServer, xofForCredits,
} from '../lib/studioCredits';

interface StudioPack {
  pack_key: string;
  label: string;
  price_xof: number;
  credits: number;
  recommended?: boolean;
  /** Faux quand le serveur n'accorde pas les crédits de la grille à 100 FCFA. */
  purchasable?: boolean;
}

interface CreditGrid {
  credit_value_xof: number;
  packs: StudioPack[];
  custom_recharge: { min_xof: number; max_xof: number; step_xof: number } | null;
  /** Ordres de grandeur indicatifs ; jamais une grille imposée au serveur. */
  examples: { label: string; approx_credits: number | null }[];
  target_margin_percent: number | null;
  updated_at: string | null;
}

interface PurchaseRow {
  id: string;
  label: string;
  price_xof: number;
  credits_granted: number;
  price_per_credit_xof: number;
  created_at: string;
}

interface LedgerRow {
  id: string;
  delta: number;
  reason: string | null;
  reference: string | null;
  created_at: string;
}

const XOF = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });

function formatXof(value: number): string {
  return `${XOF.format(Math.round(value))} FCFA`;
}

export default function StudioPricing() {
  const toast = useToast();
  const { quota, refreshQuota } = useAuth();
  const [grid, setGrid] = useState<CreditGrid | null>(null);
  const [purchases, setPurchases] = useState<PurchaseRow[]>([]);
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [customAmount, setCustomAmount] = useState<number | null>(null);
  /** Vrai seulement si le serveur annonce le paiement en ligne disponible pour ce compte. */
  const [online, setOnline] = useState(false);
  const [onlineMode, setOnlineMode] = useState<'test' | 'live' | null>(null);
  /** Réponse du serveur de paiement : porte les prix finals (tout compris) du catalogue. */
  const [payOptions, setPayOptions] = useState<PaymentOptions | null>(null);
  const [payments, setPayments] = useState<PaymentOrder[]>([]);
  const [checkout, setCheckout] = useState<{ item: PaymentItem; title: string } | null>(null);

  /** 100 FCFA le crédit : la grille serveur ne peut pas imposer une remise. */
  const creditValue = grid?.credit_value_xof && grid.credit_value_xof > 0
    ? grid.credit_value_xof
    : STUDIO_CREDIT_POLICY.creditValueXof;
  /** Curseur libre à partir de 5 000 FCFA (50 crédits). */
  const recharge = grid?.custom_recharge ?? {
    min_xof: CUSTOM_RECHARGE.minXof,
    max_xof: CUSTOM_RECHARGE.maxXof,
    step_xof: CUSTOM_RECHARGE.stepXof,
  };

  const load = useCallback(async (silent = false) => {
    // Rafraîchissement silencieux : la page reste montée (fenêtre de paiement comprise).
    if (!silent) setLoading(true);
    setError('');
    try {
      const [gridResult, historyResult, optionsResult, paymentRows] = await Promise.all([
        rpc<Partial<CreditGrid>>('studio_credit_grid'),
        rpc<{ purchases?: PurchaseRow[]; ledger?: LedgerRow[] }>('studio_credit_history', { p_limit: 40 })
          .catch(() => ({ purchases: [], ledger: [] })),
        // Service de paiement absent, désactivé ou en panne : on garde le parcours historique.
        getPaymentOptions('studio').catch(() => null),
        listMyPayments('studio', 20).catch(() => [] as PaymentOrder[]),
      ]);
      setOnline(optionsResult?.available === true);
      setPayOptions(optionsResult);
      setOnlineMode(optionsResult?.available === true ? optionsResult.mode : null);
      setPayments(paymentRows);
      const raw = (gridResult ?? {}) as Partial<CreditGrid>;
      setGrid({
        credit_value_xof: Number(raw.credit_value_xof ?? 0),
        packs: Array.isArray(raw.packs) ? raw.packs as StudioPack[] : [],
        custom_recharge: raw.custom_recharge ?? null,
        examples: Array.isArray(raw.examples) ? raw.examples as { label: string; approx_credits: number | null }[] : [],
        target_margin_percent: raw.target_margin_percent ?? null,
        updated_at: raw.updated_at ?? null,
      });
      const history = (historyResult ?? {}) as { purchases?: PurchaseRow[]; ledger?: LedgerRow[] };
      setPurchases(Array.isArray(history.purchases) ? history.purchases : []);
      setLedger(Array.isArray(history.ledger) ? history.ledger : []);
    } catch (err) {
      if (!silent) setError(asAppError(err).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (customAmount === null) setCustomAmount(recharge.min_xof);
  }, [recharge, customAmount]);

  const packs = useMemo(() => {
    if (!grid) return [];
    // Aucune remise : chaque pack vaut exactement `prix ÷ valeur du crédit`, au
    // même prix que le curseur. La clé serveur est conservée pour que l'achat
    // n'envoie qu'une clé existante ; elle ne fixe jamais un crédit ni un prix.
    return packsFromServer(grid.packs).map(({ pack, serverKey, serverCredits }) => {
      const price = catalogPrice(payOptions, serverKey ?? pack.pack_key, pack.price_xof);
      const credits = creditsForXof(pack.price_xof, creditValue) ?? pack.credits;
      return {
        pack_key: serverKey ?? pack.pack_key,
        label: pack.label,
        price_xof: pack.price_xof,
        credits,
        recommended: pack.recommended,
        serverCredits,
        unit: creditValue,
        shownPrice: price.label,
        fromPrice: price.from,
        purchasable: serverKey !== null && serverCredits === credits,
      };
    });
  }, [grid, creditValue, payOptions]);
  /** Grille serveur non alignée sur 100 FCFA : aucune vente silencieuse d'une remise. */
  const serverMismatch = packs.filter((pack) => pack.serverCredits !== null && pack.serverCredits !== pack.credits);
  const serverAligned = serverMismatch.length === 0;
  const allInclusive = online && payOptions?.all_inclusive === true;

  const onBuyPack = async (pack: StudioPack) => {
    if (pack.purchasable === false) {
      toast.error('Grille serveur non alignée : aucun crédit n’est accordé à ce prix. Un administrateur doit enregistrer la grille avant toute commande.');
      return;
    }
    if (online) {
      // Seule la clé du pack part au serveur, qui relit prix et crédits dans sa grille.
      setCheckout({ item: { kind: 'pack', pack_key: pack.pack_key }, title: `Acheter « ${pack.label} »` });
      return;
    }
    setBusy(pack.pack_key);
    try {
      // Aucun prix n'est transmis : le serveur relit la grille et calcule.
      const result = await rpc<{ credits?: number; price_xof?: number; status?: string }>('studio_purchase_pack', {
        p_pack_key: pack.pack_key,
        p_provider: 'admin',
        p_idempotency_key: `studio-pack:${pack.pack_key}:${Date.now()}`,
      });
      toast.success(
        `Commande créée : ${result.credits ?? pack.credits} crédits pour ${formatXof(result.price_xof ?? pack.price_xof)}. `
        + 'Les crédits sont ajoutés après confirmation du paiement par un administrateur.',
      );
      await load();
      await refreshQuota();
    } catch (err) {
      toast.error(asAppError(err).message);
    } finally {
      setBusy(null);
    }
  };

  const onCustomRecharge = async (event: FormEvent) => {
    event.preventDefault();
    if (customAmount === null) return;
    if (!serverAligned) {
      toast.error('Grille serveur non alignée : aucune commande possible avant l’enregistrement de la grille à 100 FCFA le crédit.');
      return;
    }
    if (online) {
      setCheckout({ item: { kind: 'custom', amount_xof: Math.round(customAmount) }, title: 'Recharge personnalisée' });
      return;
    }
    setBusy('custom');
    try {
      // Circuit Studio isolé : 100 FCFA = 1 crédit, sans barème générique ML.
      const result = await rpc<{ credits?: number; price_xof?: number; status?: string }>('studio_purchase_recharge', {
        p_amount_xof: Math.round(customAmount),
        p_provider: 'admin',
        p_idempotency_key: `studio-custom:${Math.round(customAmount)}:${Date.now()}`,
      });
      toast.success(
        `Commande créée : ${result?.credits ?? creditsForCustom ?? 0} crédits pour ${formatXof(result?.price_xof ?? Math.round(customAmount))}. `
        + 'Les crédits sont ajoutés après confirmation du paiement par un administrateur.',
      );
      await load();
      await refreshQuota();
    } catch (err) {
      toast.error(asAppError(err).message);
    } finally {
      setBusy(null);
    }
  };

  if (loading) return <LoadingState label="Chargement de la grille de crédits Studio…" />;
  if (error) return <ErrorState message={error} onRetry={() => void load()} />;

  // Curseur : mêmes crédits que la grille, au même prix (100 FCFA le crédit).
  const creditsForCustom = customAmount === null ? null : creditsForXof(customAmount, creditValue);
  const xofForCustom = creditsForCustom === null ? null : xofForCredits(creditsForCustom, creditValue);

  const onPaymentConfirmed = () => {
    void load(true);
    void refreshQuota();
  };

  return (
    <div className="animate-fadeUp space-y-6">
      <header className="reveal">
        <p className="vyora-eyebrow"><Coins size={11} /> Crédits Studio</p>
        <h1 className="vyora-display mt-3 text-3xl text-white sm:text-4xl">Achetez des crédits, pas un abonnement.</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-gris-400">
          Un seul solde pour toutes les fonctions du Studio. Aucun prélèvement automatique :
          chaque achat crée une commande que vous validez, et le prix est toujours affiché avant.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-gris-500">
          <span className="vyora-badge-soft"><Coins size={11} className="text-brand-300" /> Solde actuel : {quota?.credits ?? 0} crédits</span>
          {grid?.credit_value_xof ? (
            <span className="vyora-badge-soft">1 crédit ≈ {formatXof(grid.credit_value_xof)}</span>
          ) : null}
          <Link to="/app/projets?vue=generations" className="vyora-badge-soft hover:text-white">Historique des générations</Link>
        </div>
      </header>

      <HelpHint title="Comprendre les crédits Studio">
        <AideFonction
          utilite="Recharger le solde unique qui paie toutes les générations du Studio, au prix affiché avant chaque achat."
          probleme="Avec un abonnement ou des frais cachés, impossible de savoir ce que coûtera réellement la prochaine vidéo."
          usage="Choisissez un pack ou le montant libre, validez la commande, puis lancez vos générations : le devis exact en crédits vous est présenté avant chaque lancement."
          limites="Aucun prélèvement automatique ; les crédits achetés restent sur votre solde tant qu’ils ne sont pas consommés par une génération confirmée."
        />
      </HelpHint>

      <Banner tone="info" title="Une seule règle, transparente">
        Le prix d’une génération est calculé par le serveur à partir du coût réel du fournisseur,
        du change, de la marge Studio et de la valeur du crédit. Si le coût réel est inconnu,
        la génération est bloquée — jamais estimée au hasard.
      </Banner>

      <section
        aria-label="Permanence des crédits Studio"
        data-testid="studio-credits-permanence"
        className="rounded-2xl border border-emerald-400/20 bg-emerald-400/[0.05] p-4"
      >
        <p className="flex items-center gap-1.5 text-[11.5px] font-semibold text-emerald-100">
          <Check size={12} /> Vos crédits sont permanents
        </p>
        <ul className="mt-2 space-y-1 text-[11px] leading-relaxed text-emerald-100/80">
          <li>· Les crédits achetés n’expirent jamais.</li>
          <li>· Aucun reset mensuel ou périodique, aucune suppression automatique du solde inutilisé.</li>
          <li>· Aucun frais de conservation et aucun abonnement requis pour garder votre solde.</li>
          <li>· Un débit n’a lieu que lorsqu’une opération facturable est lancée ; en cas d’échec, les crédits réservés sont restitués.</li>
          <li>· Chaque mouvement est inscrit dans le registre des crédits.</li>
        </ul>
      </section>

      {!online && (
        <Banner tone="warning" title="Paiement non branché : aucun encaissement possible">
          Aucun moyen de paiement n’est branché : aucun bouton de paiement n’est actif et aucun débit
          n’est effectué. Vos choix créent seulement une commande en attente, que valide un administrateur.
        </Banner>
      )}

      {serverMismatch.length > 0 && (
        <Banner tone="danger" title="Grille serveur non alignée : aucune vente">
          Le serveur accorde encore{' '}
          {serverMismatch.map((pack) => `${pack.serverCredits} crédits pour ${formatXof(pack.price_xof)}`).join(', ')}
          {' '}au lieu de {formatXof(creditValue)} le crédit. Aucune remise n’est acceptée : un administrateur
          doit enregistrer la grille à 100 FCFA le crédit avant toute commande.
        </Banner>
      )}

      {/* Packs */}
      <section aria-label="Packs de crédits">
        <h2 className="text-sm font-semibold text-white">Choisissez votre pack</h2>
        <p className="mb-3 mt-1 text-[11.5px] leading-relaxed text-gris-500">
          Chaque pack affiche son prix et le nombre exact de crédits reçus. Même prix au crédit partout, aucune remise cachée.
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          {packs.map((pack) => (
            <article
              key={pack.pack_key}
              className={cn(
                'relative flex flex-col rounded-2xl border p-4',
                pack.recommended
                  ? 'border-brand-400/45 bg-brand-400/[0.06]'
                  : 'border-white/[0.08] bg-white/[0.02]',
              )}
            >
              {pack.recommended && (
                <span className="absolute -top-2.5 left-4 inline-flex items-center gap-1 rounded-full bg-brand-400 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-[#0a0412]">
                  <Star size={9} /> Recommandé
                </span>
              )}
              <h2 className="text-sm font-semibold text-white">{pack.label}</h2>
              <p className="mt-2 text-2xl font-bold tracking-tight text-white" data-testid={`pack-price-${pack.pack_key}`}>
                {pack.fromPrice && <span className="mr-1 text-xs font-medium text-gris-400">à partir de</span>}
                {pack.shownPrice}
              </p>
              <p className="mt-1 text-sm font-semibold text-brand-200">{pack.credits} crédits</p>
              <p className="mt-1 text-[11px] text-gris-500">
                {formatXof(pack.unit)} par crédit · même prix que le curseur, aucune remise
              </p>
              <Button
                className="mt-4 w-full"
                variant={pack.recommended ? 'primary' : 'outline'}
                loading={busy === pack.pack_key}
                disabled={!pack.purchasable}
                title={pack.purchasable ? undefined : 'Grille serveur non alignée : aucune commande possible avant l’enregistrement par un administrateur.'}
                onClick={() => void onBuyPack(pack)}
                icon={<CreditCard size={14} />}
              >
                Choisir ce pack
              </Button>
            </article>
          ))}
        </div>
        <p className="mt-2 text-[10.5px] text-gris-600">
          {online
            ? 'Paiement Mobile Money via SasPay. Les crédits sont ajoutés dès que le paiement est confirmé par SasPay.'
            : 'Crédits accordés après confirmation du paiement par un administrateur.'}
          {allInclusive ? ' Prix finals, frais de paiement inclus : rien ne s’ajoute au moment de payer.' : ''}
          {' '}Aucun prélèvement automatique, aucun débit récurrent.
          {online && onlineMode === 'test' ? ' Mode test : aucun débit réel.' : ''}
        </p>
      </section>

      {/* Curseur de crédits */}
      <section className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4" aria-label="Curseur de crédits">
        <h2 className="text-sm font-semibold text-white">Curseur de crédits</h2>
        <p className="mt-1 text-[11.5px] text-gris-500">
          Curseur libre à partir de {formatXof(recharge.min_xof)} ({creditsForXof(recharge.min_xof, creditValue) ?? 0} crédits),
          jusqu’à {formatXof(recharge.max_xof)}, à {formatXof(creditValue)} le crédit.
        </p>
        <label className="mt-3 block text-[11px] text-gris-400">
          Curseur — {formatXof(customAmount ?? recharge.min_xof)}
          <input
            type="range"
            min={recharge.min_xof}
            max={recharge.max_xof}
            step={recharge.step_xof}
            value={Math.min(Math.max(customAmount ?? recharge.min_xof, recharge.min_xof), recharge.max_xof)}
            onChange={(e) => setCustomAmount(Number(e.target.value))}
            className="mt-1 w-full accent-brand-400"
            aria-label="Curseur du montant en FCFA"
          />
        </label>
        <p data-testid="curseur-credits" aria-live="polite" className="mt-2 text-sm font-semibold text-brand-200">
          {creditsForCustom ?? '—'} crédits = {xofForCustom === null ? '—' : formatXof(xofForCustom)}
        </p>
        <p className="mt-1 text-[10.5px] text-gris-600">
          Mêmes crédits que la grille, au même prix : (montant en FCFA ÷ {formatXof(creditValue)}), sans remise.
        </p>
        <form onSubmit={(e) => void onCustomRecharge(e)} className="mt-3 flex flex-wrap items-end gap-3">
          <label className="flex-1 min-w-[200px] text-[11px] text-gris-400">
            {allInclusive ? 'Valeur de la recharge (FCFA)' : 'Montant (FCFA)'}
            <input
              type="number"
              min={recharge.min_xof}
              max={recharge.max_xof}
              step={recharge.step_xof}
              value={customAmount ?? recharge.min_xof}
              onChange={(e) => setCustomAmount(Number(e.target.value))}
              className="studio-number mt-1"
              aria-label="Montant de la recharge en FCFA"
            />
            <span className="mt-1 block text-[10.5px] text-gris-500">
              Entre {formatXof(recharge.min_xof)} et {formatXof(recharge.max_xof)} — le champ accepte les montants longs, aucun chiffre n’est tronqué.
            </span>
          </label>
          {!online && (
            <div className="text-[11px] text-gris-400">
              <p className="text-gris-500">Crédits estimés</p>
              <p className="text-base font-bold text-brand-200">{creditsForCustom ?? '—'}</p>
            </div>
          )}
          <Button
            type="submit"
            loading={busy === 'custom'}
            disabled={!serverAligned}
            title={serverAligned ? undefined : 'Grille serveur non alignée : aucune commande possible avant l’enregistrement par un administrateur.'}
            icon={<CreditCard size={14} />}
          >
            {online ? 'Voir le prix et payer' : 'Créer la commande'}
          </Button>
        </form>
        <p className="mt-2 text-[10.5px] text-gris-600">
          {online
            ? allInclusive
              ? 'Le nombre exact de crédits et le prix final à payer, frais de paiement inclus, sont calculés par le serveur et affichés avant tout paiement.'
              : 'Le nombre exact de crédits et les frais sont calculés par le serveur et affichés avant tout paiement.'
            : 'Le montant exact en crédits est recalculé et enregistré côté serveur au moment de la commande.'}
        </p>
      </section>

      {/* Possibilités concrètes */}
      {grid?.examples && grid.examples.length > 0 && (
        <section aria-label="Ce que permettent les crédits">
          <h2 className="text-sm font-semibold text-white">Ce que permettent vos crédits</h2>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {grid.examples.map((example) => (
              <div key={example.label} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                <p className="text-[11.5px] text-gris-400">{example.label}</p>
                <p className="mt-1 text-sm font-semibold text-white">
                  {typeof example.approx_credits === 'number'
                    ? `≈ ${example.approx_credits} crédits`
                    : 'Coût calculé à la demande'}
                </p>
              </div>
            ))}
          </div>
          <p className="mt-2 flex items-start gap-1.5 text-[10.5px] leading-relaxed text-gris-600">
            <AlertCircle size={11} className="mt-0.5 shrink-0" />
            Ordres de grandeur observés. Le montant exact dépend du modèle, de la durée, de la résolution
            et du coût fournisseur du moment : il est toujours affiché avant de lancer la génération.
          </p>
        </section>
      )}

      {/* Paiements en ligne */}
      {payments.length > 0 && (
        <section aria-label="Paiements en ligne">
          <h2 className="flex items-center gap-1.5 text-sm font-semibold text-white"><CreditCard size={13} className="text-brand-300" /> Paiements en ligne</h2>
          <ul className="mt-2 divide-y divide-white/[0.05] rounded-2xl border border-white/[0.08] bg-white/[0.02] px-3">
            {payments.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-[11.5px]">
                <span className="min-w-0 flex-1 truncate text-gris-300">{row.label ?? 'Achat de crédits'}</span>
                <span className="text-gris-500">{formatDate(row.created_at, true)}</span>
                <span className="text-gris-300">{formatAmount(row.amount, row.currency)}</span>
                {refundBadge(row)
                  ? <Badge tone={refundBadge(row)?.tone}>{refundBadge(row)?.label}{row.refund_amount ? ` · ${formatAmount(row.refund_amount, row.currency)}` : ''}</Badge>
                  : <Badge tone={PAYMENT_STATE_TONES[row.state]}>{PAYMENT_STATE_LABELS[row.state]}</Badge>}
                {(row.state === 'pending' || row.state === 'todo' || row.state === 'review') && (
                  <Link to={`/app/paiement/retour?produit=studio&commande=${row.id}`} className="text-brand-300 hover:text-white">Suivre</Link>
                )}
                {row.state === 'review' && (
                  <p className="w-full text-[11px] text-amber-200" data-testid="studio-review">
                    Paiement en cours de vérification : ne payez pas une seconde fois. Aucun autre paiement ne peut être lancé d’ici là.
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Historique */}
      <section aria-label="Historique des recharges et consommations">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-white"><History size={13} className="text-brand-300" /> Historique</h2>
        <div className="mt-2 grid gap-3 lg:grid-cols-2">
          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-3">
            <p className="text-[11px] font-semibold text-gris-300">Recharges</p>
            {purchases.length === 0 ? (
              <p className="mt-2 text-[11.5px] text-gris-500">Aucun achat de crédits pour le moment.</p>
            ) : (
              <ul className="mt-2 divide-y divide-white/[0.05]">
                {purchases.map((row) => (
                  <li key={row.id} className="flex items-center justify-between gap-2 py-1.5 text-[11.5px]">
                    <span className="text-gris-300">{row.label}</span>
                    <span className="text-gris-500">{formatDate(row.created_at, true)}</span>
                    <span className="font-semibold text-brand-200">+{row.credits_granted}</span>
                    <span className="text-gris-400">{formatXof(Number(row.price_xof))}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-3">
            <p className="text-[11px] font-semibold text-gris-300">Consommations & mouvements</p>
            {ledger.length === 0 ? (
              <p className="mt-2 text-[11.5px] text-gris-500">Aucun mouvement de crédits.</p>
            ) : (
              <ul className="mt-2 divide-y divide-white/[0.05]">
                {ledger.map((row) => (
                  <li key={row.id} className="flex items-center justify-between gap-2 py-1.5 text-[11.5px]">
                    <span className="truncate text-gris-300">{row.reason || 'Mouvement'}</span>
                    <span className="text-gris-500">{formatDate(row.created_at, true)}</span>
                    <span className={cn('font-semibold', Number(row.delta) < 0 ? 'text-rose-300' : 'text-emerald-300')}>
                      {Number(row.delta) > 0 ? '+' : ''}{row.delta}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-violet-400/20 bg-violet-400/[0.05] p-4">
        <p className="flex items-center gap-1.5 text-[11.5px] font-semibold text-violet-100">
          <Sparkles size={12} /> Périmètre de facturation
        </p>
        <p className="mt-1 text-[11px] leading-relaxed text-violet-100/70">
          Ces crédits concernent uniquement le <strong className="font-semibold text-violet-50">Studio vidéo</strong>.
          SORAHNEX Grow fonctionne avec ses propres abonnements et son propre portefeuille : aucun crédit,
          aucun historique et aucune règle de marge ne sont partagés entre les deux produits.
        </p>
      </section>

      <p className="flex items-center gap-1.5 text-[10px] text-gris-600">
        <Loader2 size={10} className="opacity-0" />
        Grille administrable{grid?.updated_at ? ` · mise à jour le ${formatDate(grid.updated_at, true)}` : ''}.
        <Check size={10} className="text-emerald-400/60" /> Aucun paiement n’est simulé.
      </p>

      <PaymentDialog
        open={checkout !== null}
        product="studio"
        item={checkout?.item ?? null}
        title={checkout?.title ?? 'Paiement'}
        onClose={() => { setCheckout(null); void load(true); }}
        onConfirmed={onPaymentConfirmed}
      />
    </div>
  );
}
