/**
 * /app/abonnement — recharges de crédits Studio, sans abonnement mensuel.
 *
 * Décisions du propriétaire (2026-12-03) :
 *  - AUCUNE formule mensuelle : les lignes de `saas_ugc.ugc_plans` restent en
 *    base mais ne sont plus affichées ni proposées à l'achat ;
 *  - paiement à l'usage : des packs et un levier libre ;
 *  - levier à remise DÉGRESSIVE PAR TRANCHE, calculé exclusivement par le
 *    serveur (`studio_recharge_quote`) ;
 *  - recharges reliées au checkout SaaSPay de SORAHNEX : le bouton crée une
 *    commande dans `saas_ugc.ugc_recharge_orders` puis ouvre le paiement. Sans
 *    configuration SaaSPay réelle, le bouton reste désactivé et l'écran dit que
 *    le paiement n'est pas encore activé ; aucun paiement n'est simulé ;
 *  - la marge par palier est réservée à l'administration : elle n'apparaît pas
 *    ici.
 */
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Coins, CreditCard, Gift, History, Receipt, ShieldAlert, ShieldCheck } from 'lucide-react';
import {
  Badge, Banner, Button, Card, CardHeader, EmptyState, ErrorState, Input, LoadingState, PageHeader, StatCard,
} from '../components/ui';
import PaymentDialog from '../components/PaymentDialog';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { asAppError } from '../lib/errors';
import { formatDate, formatMoney, ledgerOperationLabel, statusLabel } from '../lib/format';
import { listLedger, listRecharges, redeemPromo, rpc } from '../lib/api';
import { getPaymentOptions, type PaymentItem } from '../lib/payments';
import { normalizeRechargeLadder, type RechargeLadder } from '../lib/studioRecharge';
import type { LedgerEntry, RechargeOrder } from '../lib/types';

interface StudioPack {
  pack_key: string;
  label: string;
  price_xof: number;
  credits: number;
  recommended?: boolean;
}

interface CreditGrid {
  credit_value_xof?: number | string | null;
  packs?: StudioPack[] | null;
  degressive_recharge?: unknown;
  target_margin_percent?: number | string | null;
}

/** Devis renvoyé par `public.studio_recharge_quote` : crédits et prix serveur. */
interface RechargeQuote {
  amount_xof: number;
  credits: number;
  price_xof: number;
  currency: string;
}

const XOF = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });

function formatXof(value: number): string {
  return `${XOF.format(Math.round(value))} FCFA`;
}

/** Délai avant d'interroger le serveur pendant un déplacement du levier. */
const QUOTE_DEBOUNCE_MS = 120;

export default function Subscription() {
  const toast = useToast();
  const { quota } = useAuth();
  const [packs, setPacks] = useState<StudioPack[]>([]);
  const [ladder, setLadder] = useState<RechargeLadder | null>(null);
  const [orders, setOrders] = useState<RechargeOrder[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  /** Vrai seulement si le serveur annonce le paiement SaaSPay disponible. */
  const [online, setOnline] = useState(false);
  const [amount, setAmount] = useState<number | null>(null);
  const [quote, setQuote] = useState<RechargeQuote | null>(null);
  const [quoteError, setQuoteError] = useState('');
  const [quoteBusy, setQuoteBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [promo, setPromo] = useState('');
  const [checkout, setCheckout] = useState<{ item: PaymentItem; title: string } | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const [rawGrid, rechages, mouvements, options] = await Promise.all([
        rpc<Partial<CreditGrid>>('studio_credit_grid'),
        listRecharges().catch(() => [] as RechargeOrder[]),
        listLedger(20).catch(() => [] as LedgerEntry[]),
        // Service de paiement absent ou désactivé : aucun achat n'est proposé.
        getPaymentOptions('studio').catch(() => null),
      ]);
      const next = (rawGrid ?? {}) as CreditGrid;
      const nextPacks = Array.isArray(next.packs)
        ? next.packs.filter((pack) => pack && Number(pack.price_xof) > 0 && Number(pack.credits) > 0)
        : [];
      setPacks(nextPacks);
      setLadder(normalizeRechargeLadder(next.degressive_recharge));
      setOnline(options?.available === true);
      setOrders(Array.isArray(rechages) ? rechages : []);
      setLedger(Array.isArray(mouvements) ? mouvements : []);
    } catch (err) {
      if (!silent) setError(asAppError(err).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!ladder) { setQuote(null); return undefined; }
    if (amount === null) { setAmount(ladder.min_xof); return undefined; }
  }, [ladder, amount]);

  // Devis serveur, relancé à chaque déplacement du levier (délai court).
  useEffect(() => {
    if (!ladder || amount === null) { setQuote(null); return undefined; }
    let cancelled = false;
    setQuoteBusy(true);
    const timer = window.setTimeout(() => {
      rpc<RechargeQuote>('studio_recharge_quote', { p_amount_xof: amount })
        .then((result) => {
          if (cancelled) return;
          setQuote(result && Number(result.credits) > 0 ? result : null);
          setQuoteError('');
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setQuote(null);
          setQuoteError(asAppError(err).message);
        })
        .finally(() => { if (!cancelled) setQuoteBusy(false); });
    }, QUOTE_DEBOUNCE_MS);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [ladder, amount]);

  const creditsAvailable = quota?.credits ?? 0;
  const leverAmount = amount ?? ladder?.min_xof ?? 0;
  const canQuote = ladder !== null && quote !== null;

  /** Sans configuration SaaSPay réelle : aucun achat, aucune simulation. */
  const buyDisabled = !online;
  /** Le levier n'est achetable qu'avec le devis du serveur (crédits et prix). */
  const leverDisabled = !online || !canQuote;
  const buyHint = !online
    ? 'Paiement SaaSPay non configuré : aucun achat ne peut être lancé.'
    : !canQuote ? 'Devis serveur en cours…' : undefined;

  const onPromo = async (event: FormEvent) => {
    event.preventDefault();
    setBusy('promo');
    try {
      await redeemPromo(promo.trim());
      toast.success('Code promotionnel appliqué, crédits crédités.');
      setPromo('');
      await load(true);
    } catch (err) { toast.error(asAppError(err).message); }
    finally { setBusy(null); }
  };

  const buyPack = (pack: StudioPack) => {
    if (buyDisabled) return;
    setCheckout({ item: { kind: 'pack', pack_key: pack.pack_key }, title: `Acheter « ${pack.label} »` });
  };

  const buyRecharge = () => {
    if (leverDisabled || !quote) return;
    setCheckout({
      item: { kind: 'custom', amount_xof: quote.amount_xof },
      title: `Recharge de ${quote.credits} crédits`,
    });
  };

  const tiers = useMemo(() => ladder?.tiers ?? [], [ladder]);

  if (loading) return <LoadingState label="Chargement des recharges…" />;
  if (error) return <ErrorState message={error} onRetry={() => void load()} />;

  return (
    <>
      <PageHeader
        eyebrow="Compte"
        title="Recharges & crédits"
        description="Paiement à l’usage, sans abonnement : achetez des crédits quand vous en avez besoin."
        actions={<Button variant="ghost" size="sm" onClick={() => void load()}>Actualiser</Button>}
      />

      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard label="Crédits disponibles" value={creditsAvailable} icon={<Coins size={19} />}
          hint="Solde du portefeuille Studio" tone="amber" />
        <StatCard label="Paiement" value={online ? 'Activé' : 'Non activé'} icon={online ? <ShieldCheck size={19} /> : <ShieldAlert size={19} />}
          hint={online ? 'SaaSPay SORAHNEX' : 'Aucun encaissement possible'} tone={online ? 'emerald' : 'amber'} />
        <StatCard label="Recharges" value={orders.length} icon={<Receipt size={19} />} hint="Commandes de crédits" tone="cyan" />
      </div>

      {!online && (
        <div className="mb-5" data-testid="paiement-inactif">
          <Banner tone="warning" title="Paiement non encore activé">
            Le paiement SaaSPay de SORAHNEX n’est pas encore configuré : le bouton d’achat reste
            désactivé, aucun paiement n’est simulé et aucun crédit n’est accordé sans encaissement vérifié.
          </Banner>
        </div>
      )}

      {/* Packs : prix et crédits lus dans la base, jamais saisis ici. */}
      <section aria-label="Packs de crédits" className="mb-6">
        <h2 className="mb-3 text-lg font-semibold text-white">Packs de crédits</h2>
        <div className="grid gap-4 md:grid-cols-3">
          {packs.map((pack) => (
            <Card key={pack.pack_key} className={`flex flex-col p-5 ${pack.recommended ? 'border-brand-400/45 bg-brand-400/[0.06]' : ''}`}>
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-base font-bold text-white">{pack.label}</h3>
                {pack.recommended && <Badge tone="success">Recommandé</Badge>}
              </div>
              <p className="mt-4 text-2xl font-bold text-white" data-testid={`pack-prix-${pack.pack_key}`}>
                {formatXof(Number(pack.price_xof))}
              </p>
              <p className="mt-1 text-sm font-semibold text-brand-200">{pack.credits} crédits</p>
              <Button
                className="mt-4 w-full"
                variant={pack.recommended ? 'primary' : 'outline'}
                disabled={buyDisabled}
                title={buyHint}
                onClick={() => buyPack(pack)}
                icon={<CreditCard size={14} />}
              >
                Acheter
              </Button>
            </Card>
          ))}
          {packs.length === 0 && (
            <EmptyState icon={<Coins size={22} />} title="Aucun pack publié"
              description="La grille tarifaire n’est pas encore enregistrée côté serveur." />
          )}
        </div>
      </section>

      {/* Levier libre : remise dégressive par tranche, calculée par le serveur. */}
      <section aria-label="Levier de recharge" className="mb-6 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4">
        <h2 className="text-lg font-semibold text-white">Levier libre</h2>
        {!ladder ? (
          <p className="mt-2 text-xs text-amber-200" data-testid="levier-indisponible">
            Le barème dégressif n’est pas configuré côté serveur : le levier est indisponible.
          </p>
        ) : (
          <>
            <p className="mt-1 text-[11.5px] text-gris-500">
              De {formatXof(ladder.min_xof)} à {formatXof(ladder.max_xof)}, par pas de {formatXof(ladder.step_xof)}.
              Plus vous rechargez, plus le crédit baisse de prix — par tranche.
            </p>
            <label className="mt-3 block text-[11px] text-gris-400">
              Montant — {formatXof(leverAmount)}
              <input
                type="range"
                min={ladder.min_xof}
                max={ladder.max_xof}
                step={ladder.step_xof}
                value={leverAmount}
                onChange={(event) => setAmount(Number(event.target.value))}
                className="mt-1 w-full accent-brand-400"
                aria-label="Levier du montant en FCFA"
              />
            </label>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <Input
                label="Montant (FCFA)"
                type="number"
                min={ladder.min_xof}
                max={ladder.max_xof}
                step={ladder.step_xof}
                value={leverAmount}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  if (Number.isFinite(next)) setAmount(Math.round(next));
                }}
                aria-label="Montant de la recharge en FCFA"
              />
              <div className="rounded-xl border border-line bg-white/[0.03] px-4 py-2">
                <p className="text-[10.5px] uppercase tracking-wide text-gris-500">Vous obtenez</p>
                <p data-testid="levier-credits" aria-live="polite" className="text-base font-bold text-brand-200">
                  {quoteBusy && !quote ? 'Calcul serveur…'
                    : quote ? `${quote.credits} crédits = ${formatXof(quote.price_xof)}`
                      : '—'}
                </p>
              </div>
              <Button
                onClick={buyRecharge}
                disabled={leverDisabled}
                title={buyHint}
                icon={<CreditCard size={14} />}
              >
                Acheter
              </Button>
            </div>
            {quoteError && (
              <p className="mt-2 flex items-start gap-1.5 text-[11px] text-amber-200" data-testid="levier-erreur">
                <AlertCircle size={11} className="mt-0.5 shrink-0" /> {quoteError}
              </p>
            )}
            <ul className="mt-4 grid gap-2 sm:grid-cols-3" aria-label="Tranches de la remise dégressive">
              {tiers.map((tier) => (
                <li key={tier.min_credits} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                  <p className="text-[11.5px] text-gris-400">
                    {tier.max_credits === null
                      ? `${tier.min_credits} crédits et plus`
                      : `${tier.min_credits} à ${tier.max_credits} crédits`}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-white">{formatXof(tier.xof_per_credit)} le crédit</p>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[10.5px] text-gris-600">
              Le nombre de crédits et le prix affiché sont calculés par le serveur à chaque montant.
              Aucun prélèvement récurrent.
            </p>
          </>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Commandes de recharge" description="Chaque achat crée une commande confirmée par le webhook de paiement." />
          {orders.length === 0 ? (
            <EmptyState icon={<Receipt size={22} />} title="Aucune commande" description="Vos recharges apparaîtront ici." />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Date</th><th>Montant</th><th>Crédits</th><th>Statut</th></tr></thead>
                <tbody>
                  {orders.map((order) => (
                    <tr key={order.id}>
                      <td className="text-xs">{formatDate(order.created_at, true)}</td>
                      <td>{formatMoney(Number(order.amount_minor), order.currency)}</td>
                      <td>{order.credits_to_grant}</td>
                      <td><Badge status={order.status}>{statusLabel(order.status)}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title="Code promotionnel" description="Un code valide crédite immédiatement votre portefeuille." />
          <form onSubmit={(event) => void onPromo(event)} className="space-y-4 p-5">
            <Input label="Code" value={promo} onChange={(event) => setPromo(event.target.value.toUpperCase())} placeholder="Code promo" />
            <Button type="submit" variant="outline" className="w-full" loading={busy === 'promo'} icon={<Gift size={15} />}>
              Appliquer le code
            </Button>
          </form>
        </Card>
      </div>

      <Card className="mt-5">
        <CardHeader title="Derniers mouvements de crédits" action={<Link to="/app/historique" className="text-xs font-semibold text-brand-300">Tout voir</Link>} />
        {ledger.length === 0 ? (
          <EmptyState icon={<History size={22} />} title="Aucun mouvement" />
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {ledger.slice(0, 8).map((entry) => (
              <div key={entry.id} className="flex items-center justify-between gap-3 px-5 py-3">
                <div>
                  <p className="text-sm text-white">{ledgerOperationLabel(entry.operation_type)}</p>
                  <p className="text-[11px] text-gris-500">{formatDate(entry.created_at, true)}</p>
                </div>
                <span className={`text-sm font-semibold ${entry.available_delta > 0 ? 'text-emerald-300' : entry.available_delta < 0 ? 'text-rose-300' : 'text-gris-400'}`}>
                  {entry.available_delta > 0 ? '+' : ''}{entry.available_delta}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>

      <PaymentDialog
        open={checkout !== null}
        product="studio"
        item={checkout?.item ?? null}
        title={checkout?.title ?? 'Paiement'}
        onClose={() => { setCheckout(null); void load(true); }}
        onConfirmed={() => { void load(true); }}
      />
    </>
  );
}
