/**
 * Fenêtre de paiement SasPay, commune au Studio et à SORAHNEX Grow.
 *
 * Règles tenues ici :
 *  - le prix, les crédits et les frais affichés viennent du serveur (`options`) ;
 *  - le navigateur n'envoie qu'une intention (article, réseau, numéro) ;
 *  - l'écran ne dit « confirmé » que lorsque le serveur a vérifié le paiement
 *    auprès de SasPay. Fermer la fenêtre ne change rien à la commande ;
 *  - un double clic ne crée ni seconde commande ni second débit (clé d'intention) ;
 *  - si SasPay ne répond pas à la demande Mobile Money, l'écran n'affiche ni
 *    « payé » ni « échoué » : la commande est « en vérification ». Le client peut
 *    relancer LA MÊME demande (même clé, même corps : ce n'est pas un nouveau
 *    paiement), jamais en lancer une autre.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { CheckCircle2, ExternalLink, Loader2, ShieldAlert, ShieldCheck, Smartphone, XCircle } from 'lucide-react';
import { Banner, Button, Modal, cn } from './ui';
import { asAppError } from '../lib/errors';
import {
  PAYMENT_STATE_LABELS, REVIEW_MESSAGE, UNAPPLIED_MESSAGE, createIntentKeeper, createPayment, describeFee, finalPrice, formatAmount, getPaymentOptions,
  getPaymentStatus, isFinalState, isPlausiblePhone, isSafeCheckoutUrl,
  type CreatePaymentInput, type CreatePaymentResult, type PaymentFlow, type PaymentItem, type PaymentOptions,
  type PaymentOrder, type PaymentProduct,
} from '../lib/payments';

/** Intervalle entre deux vérifications et durée maximale d'attente à l'écran. */
export const POLL_INTERVAL_MS = 4_000;
export const POLL_MAX_MS = 180_000;

interface PaymentDialogProps {
  open: boolean;
  product: PaymentProduct;
  item: PaymentItem | null;
  title: string;
  onClose: () => void;
  /** Appelé une seule fois, quand le serveur a confirmé le paiement. */
  onConfirmed?: (order: PaymentOrder) => void;
}

type Step = 'loading' | 'unavailable' | 'form' | 'submitting' | 'waiting' | 'review' | 'unanswered' | 'redirecting' | 'done';

/**
 * Erreurs qui ne disent PAS si la demande Mobile Money est partie : notre
 * serveur n'a pas répondu (coupure réseau, délai dépassé) ou a échoué de façon
 * imprévue. Tout autre code est un refus explicite, prononcé avant tout envoi.
 */
const AMBIGUOUS_CODES: readonly string[] = ['EDGE_ERROR', 'UNKNOWN_ERROR', 'PAYMENT_INTERNAL_ERROR'];
const UNANSWERED_NOTICE = 'Nous n’avons pas reçu de réponse à votre demande : elle est peut-être partie quand même.';

export default function PaymentDialog({ open, product, item, title, onClose, onConfirmed }: PaymentDialogProps) {
  const [step, setStep] = useState<Step>('loading');
  const [options, setOptions] = useState<PaymentOptions | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [countryCode, setCountryCode] = useState('');
  const [flow, setFlow] = useState<PaymentFlow>('softpay');
  const [network, setNetwork] = useState('');
  const [phone, setPhone] = useState('');
  const [order, setOrder] = useState<PaymentOrder | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const intent = useRef(createIntentKeeper());
  const confirmedFor = useRef<string | null>(null);
  /** Demande restée sans réponse : conservée À L'IDENTIQUE pour être relancée, même après fermeture. */
  const unanswered = useRef<{ scope: string; request: CreatePaymentInput; known: boolean } | null>(null);
  const [resending, setResending] = useState(false);
  const itemKey = item ? JSON.stringify(item) : '';

  // Chargement du devis à l'ouverture (et à chaque changement d'article).
  useEffect(() => {
    if (!open || !item) return undefined;
    let cancelled = false;
    // Une demande sans réponse n'est pas oubliée en fermant la fenêtre : on y revient.
    if (unanswered.current?.scope === `${product}:${itemKey}`) {
      setStep(unanswered.current.known ? 'review' : 'unanswered'); setTimedOut(false);
      return undefined;
    }
    unanswered.current = null;
    setStep('loading'); setError(''); setNotice(''); setOrder(null); setTimedOut(false); setPhone('');
    intent.current.reset();
    getPaymentOptions(product, item).then((result) => {
      if (cancelled) return;
      setOptions(result);
      if (!result.available || !result.price) { setStep('unavailable'); return; }
      const first = result.countries[0];
      setCountryCode(first?.code ?? '');
      const usable = first?.networks.filter((n) => n.available && !n.otp_required) ?? [];
      const canSoftpay = result.flows.includes('softpay') && usable.length > 0;
      if (!canSoftpay && !result.flows.includes('checkout')) {
        setError('Aucun moyen de paiement n’est disponible pour le moment.');
        setStep('unavailable');
        return;
      }
      setFlow(canSoftpay ? 'softpay' : 'checkout');
      setNetwork(usable[0]?.code ?? '');
      setStep('form');
    }).catch((err: unknown) => {
      if (cancelled) return;
      setOptions(null);
      setError(asAppError(err, 'Le service de paiement est momentanément indisponible.').message);
      setStep('unavailable');
    });
    return () => { cancelled = true; };
    // `itemKey` représente `item` par valeur : l'objet est recréé à chaque rendu parent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, product, itemKey]);

  const country = useMemo(
    () => options?.countries.find((c) => c.code === countryCode) ?? null,
    [options, countryCode],
  );
  const selectedNetwork = country?.networks.find((n) => n.code === network) ?? null;
  const currency = options?.price?.currency ?? 'XOF';
  const softpayAllowed = Boolean(options?.flows.includes('softpay'))
    && Boolean(country?.networks.some((n) => n.available && !n.otp_required));
  const checkoutAllowed = Boolean(options?.flows.includes('checkout'));
  const phoneValid = country ? isPlausiblePhone(phone, country) : false;

  const applyOrder = useCallback((next: PaymentOrder) => {
    setOrder(next);
    if (next.state === 'confirmed') {
      setStep('done');
      if (confirmedFor.current !== next.id) {
        confirmedFor.current = next.id;
        onConfirmed?.(next);
      }
    } else if (isFinalState(next.state)) {
      setStep('done');
    } else if (next.state === 'review') {
      setStep('review');
    } else if (next.state === 'pending') {
      // Le paiement a été retrouvé : il n'attend plus que la validation du client.
      setStep((current) => (current === 'review' ? 'waiting' : current));
    }
    if (next.state !== 'review') unanswered.current = null;
  }, [onConfirmed]);

  // Suivi d'un paiement en attente : seul le serveur fait foi.
  useEffect(() => {
    if (!open || (step !== 'waiting' && step !== 'review') || !order) return undefined;
    let stopped = false;
    const startedAt = Date.now();
    const tick = async () => {
      if (stopped) return;
      if (Date.now() - startedAt >= POLL_MAX_MS) { setTimedOut(true); return; }
      try {
        // En vérification, cet appel ne sollicite pas SasPay et ne relance rien : il lit l'état.
        const result = await getPaymentStatus(order.product, order.id);
        if (stopped) return;
        setNotice(result.message ?? '');
        applyOrder(result.order);
        if (isFinalState(result.order.state)) return;
      } catch (err) {
        if (stopped) return;
        setNotice(asAppError(err, 'Vérification momentanément impossible.').message);
      }
      timer = window.setTimeout(() => void tick(), POLL_INTERVAL_MS);
    };
    let timer = window.setTimeout(() => void tick(), POLL_INTERVAL_MS);
    return () => { stopped = true; window.clearTimeout(timer); };
    // On ne relance le suivi que pour une autre commande, pas à chaque mise à jour d'état.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, step, order?.id, applyOrder]);

  /** Suite d'une création. Renvoie `false` si le lien de paiement reçu est inutilisable. */
  const afterCreate = (result: CreatePaymentResult, request: CreatePaymentInput): boolean => {
    setOrder(result.order);
    if (isFinalState(result.order.state)) { applyOrder(result.order); return true; }
    if (result.next === 'review' || result.order.state === 'review') {
      // Issue inconnue : ni payé, ni échoué. La demande est gardée telle quelle pour être relancée.
      unanswered.current = { scope: `${request.product}:${itemKey}`, request, known: true };
      setNotice(result.message ?? REVIEW_MESSAGE);
      setStep('review');
      return true;
    }
    unanswered.current = null;
    if (result.next === 'redirect') {
      if (!isSafeCheckoutUrl(result.order.checkout_url)) return false;
      setStep('redirecting');
      window.location.assign(result.order.checkout_url);
      return true;
    }
    setNotice('');
    setStep('waiting');
    return true;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!item || !country || step === 'submitting') return;
    if (flow === 'softpay' && (!selectedNetwork || !phoneValid)) return;
    setStep('submitting'); setError(''); setNotice(''); setTimedOut(false);
    const choice = flow === 'softpay'
      ? { product, item: itemKey, country: country.code, flow, network, phone: phone.replace(/\s/g, '') }
      : { product, item: itemKey, country: country.code, flow };
    const request: CreatePaymentInput = {
      product, item, country: country.code, flow,
      network: flow === 'softpay' ? network : undefined,
      phone: flow === 'softpay' ? phone : undefined,
      idempotencyKey: intent.current.keyFor(choice),
    };
    try {
      if (!afterCreate(await createPayment(request), request)) {
        setError('Le lien de paiement reçu est invalide. Aucun paiement n’a été lancé.');
        setStep('form');
      }
    } catch (err) {
      const failure = asAppError(err, 'Le paiement n’a pas pu être lancé.');
      if (flow === 'softpay' && AMBIGUOUS_CODES.includes(failure.code)) {
        // Aucune réponse de notre serveur : la demande est peut-être déjà sur le
        // téléphone du client. On ne dit pas « non lancé » et on ne rend pas le
        // formulaire (changer de numéro créerait un second paiement).
        unanswered.current = { scope: `${product}:${itemKey}`, request, known: false };
        setNotice(UNANSWERED_NOTICE);
        setStep('unanswered');
        return;
      }
      // Refus explicite du serveur, avant tout envoi. Même clé au prochain essai
      // tant que les choix ne changent pas : aucun doublon.
      setError(failure.message);
      setStep('form');
    }
  };

  /**
   * Relance la demande restée sans réponse : même clé, mêmes choix. Le serveur
   * rejoue alors la requête d'origine auprès de SasPay, qui renvoie le paiement
   * déjà créé s'il existe — ce n'est jamais un second paiement.
   */
  const resend = async () => {
    const pending = unanswered.current;
    if (!pending || resending) return;
    setResending(true); setTimedOut(false);
    try {
      afterCreate(await createPayment(pending.request), pending.request);
    } catch (err) {
      const failure = asAppError(err, 'La relance n’a pas abouti. Ne payez pas une seconde fois.');
      if (!pending.known && !AMBIGUOUS_CODES.includes(failure.code)) {
        // Le serveur répond enfin, par un refus explicite : rien n'était parti.
        unanswered.current = null;
        setNotice(''); setError(failure.message); setStep('form');
      } else {
        setNotice(pending.known ? failure.message : UNANSWERED_NOTICE);
      }
    } finally {
      setResending(false);
    }
  };

  const retry = () => {
    // Uniquement après un échec ou une annulation DÉFINITIFS : nouvelle intention, nouvelle clé.
    intent.current.reset();
    unanswered.current = null;
    setOrder(null); setError(''); setNotice(''); setTimedOut(false);
    setStep('form');
  };

  const checkNow = async () => {
    if (!order) return;
    setTimedOut(false); setNotice('');
    try {
      const result = await getPaymentStatus(order.product, order.id);
      setNotice(result.message ?? '');
      applyOrder(result.order);
      if (!isFinalState(result.order.state) && result.order.state !== 'review') setStep('waiting');
    } catch (err) {
      setNotice(asAppError(err, 'Vérification momentanément impossible.').message);
      setTimedOut(true);
    }
  };

  const price = options?.price ?? null;
  // Prix tout compris : le client paie exactement le montant affiché ; aucune
  // ligne de frais n'apparaît et rien ne s'ajoute au moment de payer.
  const allInclusive = options?.all_inclusive === true;
  const fee = !allInclusive && flow === 'softpay' ? selectedNetwork?.fee ?? null : null;
  const amountDue = finalPrice(options, country) ?? price?.amount ?? null;

  return (
    <Modal open={open} onClose={onClose} title={title} description={price?.label ?? undefined} size="md">
      <div className="space-y-4 px-5 py-4" data-testid="payment-dialog" data-step={step}>
        {step === 'loading' && (
          <p role="status" className="flex items-center gap-2 text-sm text-gris-400">
            <Loader2 size={15} className="animate-spin" /> Préparation du paiement…
          </p>
        )}

        {step === 'unavailable' && (
          <Banner tone="warning" title="Paiement en ligne indisponible">
            {error || options?.message || 'Le paiement en ligne n’est pas disponible pour le moment.'}
            {' '}Aucune commande n’a été créée et rien n’a été débité.
          </Banner>
        )}

        {options?.mode === 'test' && step !== 'loading' && step !== 'unavailable' && (
          <Banner tone="info" title="Mode test">
            Environnement de test SasPay : aucun débit réel n’est effectué.
          </Banner>
        )}

        {price && (step === 'form' || step === 'submitting') && (
          <form onSubmit={(e) => void submit(e)} className="space-y-4" noValidate>
            <dl className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-gris-400">{allInclusive ? 'Prix à payer' : 'Prix'}</dt>
                <dd className="text-lg font-bold text-white" data-testid="payment-price">{formatAmount(amountDue, currency)}</dd>
              </div>
              {typeof price.credits === 'number' && (
                <div className="mt-1 flex items-baseline justify-between gap-3 text-[12px]">
                  <dt className="text-gris-500">Crédits Studio</dt>
                  <dd className="font-semibold text-brand-200">{price.credits}</dd>
                </div>
              )}
              {typeof price.period_days === 'number' && (
                <div className="mt-1 flex items-baseline justify-between gap-3 text-[12px]">
                  <dt className="text-gris-500">Durée</dt>
                  <dd className="font-semibold text-violet-200">{price.period_days} jours, sans renouvellement automatique</dd>
                </div>
              )}
            </dl>

            {softpayAllowed && checkoutAllowed && (
              <fieldset>
                <legend className="text-[11px] font-semibold uppercase tracking-wide text-gris-500">Moyen de paiement</legend>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {([
                    ['softpay', 'Mobile Money', 'Validation sur votre téléphone', <Smartphone key="i" size={14} />],
                    ['checkout', 'Page de paiement sécurisée', 'Vous êtes redirigé chez SasPay', <ExternalLink key="i" size={14} />],
                  ] as const).map(([value, label, hint, icon]) => (
                    <label
                      key={value}
                      className={cn(
                        'flex cursor-pointer items-start gap-2 rounded-xl border p-3 text-sm',
                        flow === value ? 'border-brand-400/50 bg-brand-400/[0.06] text-white' : 'border-white/[0.08] text-gris-300',
                      )}
                    >
                      <input type="radio" name="payment-flow" className="sr-only" checked={flow === value} onChange={() => setFlow(value)} />
                      <span className="mt-0.5 text-brand-300">{icon}</span>
                      <span><span className="block font-semibold">{label}</span><span className="block text-[11px] text-gris-500">{hint}</span></span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}

            {flow === 'softpay' && country && (
              <>
                <fieldset>
                  <legend className="text-[11px] font-semibold uppercase tracking-wide text-gris-500">Opérateur ({country.name})</legend>
                  <div className="mt-2 grid gap-2 sm:grid-cols-3">
                    {country.networks.map((n) => {
                      const usable = n.available && !n.otp_required;
                      return (
                        <label
                          key={n.code}
                          className={cn(
                            'rounded-xl border p-2.5 text-[12.5px]',
                            !usable && 'cursor-not-allowed opacity-50',
                            usable && 'cursor-pointer',
                            network === n.code ? 'border-brand-400/50 bg-brand-400/[0.06] text-white' : 'border-white/[0.08] text-gris-300',
                          )}
                        >
                          <input type="radio" name="payment-network" className="sr-only" disabled={!usable} checked={network === n.code} onChange={() => setNetwork(n.code)} />
                          <span className="block font-semibold">{n.label}</span>
                          {!n.available && <span className="block text-[10.5px] text-gris-500">Indisponible</span>}
                          {n.available && n.otp_required && <span className="block text-[10.5px] text-gris-500">Via la page sécurisée</span>}
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-gris-500">
                  Numéro Mobile Money
                  <span className="mt-2 flex items-center gap-2">
                    {country.dial_code && <span className="shrink-0 rounded-lg border border-white/[0.08] px-2.5 py-2.5 text-sm font-normal text-gris-300">+{String(country.dial_code).replace(/\D/g, '')}</span>}
                    <input
                      type="tel" inputMode="tel" autoComplete="tel-national" value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      aria-invalid={phone.length > 0 && !phoneValid}
                      placeholder={country.national_number_length ? `${country.national_number_length} chiffres` : 'Numéro'}
                      className="w-full min-w-0 rounded-lg border border-white/[0.1] bg-black/30 px-3 py-2.5 text-base leading-relaxed font-normal normal-case tracking-normal text-white outline-none focus:border-brand-400/60 sm:text-sm"
                    />
                  </span>
                  {!(phone.length > 0 && !phoneValid) && (
                    <span className="mt-1 block text-[11px] font-normal normal-case tracking-normal text-gris-500">
                      Numéro national, sans l’indicatif déjà affiché.
                    </span>
                  )}
                  {phone.length > 0 && !phoneValid && (
                    <span className="mt-1 block text-[11px] font-normal normal-case tracking-normal text-rose-300">
                      Numéro invalide pour {country.name}.
                    </span>
                  )}
                </label>
              </>
            )}

            <p className="text-[11.5px] leading-relaxed text-gris-400" data-testid="payment-fee">
              {allInclusive || flow === 'softpay'
                ? describeFee(fee, currency, allInclusive)
                : 'Les frais éventuels sont affichés sur la page de paiement avant validation.'}
            </p>

            {error && <Banner tone="danger" title="Paiement non lancé">{error}</Banner>}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="flex items-center gap-1.5 text-[10.5px] text-gris-500">
                <ShieldCheck size={12} className="text-emerald-400/70" /> Paiement traité par SasPay. SORAHNEX ne voit ni votre code ni votre solde.
              </p>
              <Button
                type="submit"
                loading={step === 'submitting'}
                disabled={step === 'submitting' || (flow === 'softpay' && (!selectedNetwork || !phoneValid))}
              >
                {flow === 'softpay'
                  ? `Payer ${formatAmount(fee?.total ?? amountDue, currency)}`
                  : 'Continuer vers le paiement'}
              </Button>
            </div>
          </form>
        )}

        {step === 'redirecting' && (
          <p role="status" className="flex items-center gap-2 text-sm text-gris-300">
            <Loader2 size={15} className="animate-spin" /> Redirection vers la page de paiement sécurisée…
          </p>
        )}

        {step === 'waiting' && order && (
          <div className="space-y-3" role="status" aria-live="polite">
            <p className="flex items-center gap-2 text-sm font-semibold text-white">
              <Loader2 size={15} className={cn(!timedOut && 'animate-spin')} /> Paiement en attente de confirmation
            </p>
            <p className="text-[12.5px] leading-relaxed text-gris-400">
              Validez la demande de {formatAmount(order.quoted_total_amount ?? order.amount, order.currency)} sur votre téléphone
              {order.payer_msisdn_masked ? ` (${order.payer_msisdn_masked})` : ''}.
              Rien n’est crédité tant que SasPay n’a pas confirmé le paiement.
            </p>
            {notice && <p className="text-[11.5px] text-amber-200">{notice}</p>}
            {timedOut && (
              <Banner tone="info" title="Toujours en attente">
                La confirmation tarde. Vous pouvez fermer cette fenêtre : la commande {order.internal_reference} sera
                mise à jour automatiquement dès la réponse de SasPay, et apparaîtra dans votre historique.
              </Banner>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={onClose}>Fermer</Button>
              <Button variant="outline" size="sm" onClick={() => void checkNow()}>Vérifier maintenant</Button>
            </div>
          </div>
        )}

        {step === 'review' && order && (
          <div className="space-y-3" role="status" aria-live="polite" data-testid="payment-review" data-retry={order.retry_allowed ? 'yes' : 'no'}>
            <p className="flex items-center gap-2 text-sm font-semibold text-amber-100">
              <ShieldAlert size={16} /> Paiement en cours de vérification
            </p>
            <Banner tone="warning" title="Ne payez pas une seconde fois">
              {notice || REVIEW_MESSAGE}
            </Banner>
            <p className="text-[12.5px] leading-relaxed text-gris-400">
              Demande de {formatAmount(order.quoted_total_amount ?? order.amount, order.currency)}
              {order.payer_msisdn_masked ? ` sur le ${order.payer_msisdn_masked}` : ''}.
              Ce paiement n’est ni confirmé ni refusé : rien n’est crédité tant que SasPay ne l’a pas confirmé, et aucun
              autre paiement ne peut être lancé entre-temps. Référence à conserver : {order.internal_reference}.
            </p>
            {order.retry_allowed
              ? (
                <p className="text-[11.5px] leading-relaxed text-gris-500">
                  « Relancer cette demande » renvoie exactement la même demande : si elle était déjà partie, vous ne serez pas débité deux fois.
                </p>
              )
              : (
                <p className="text-[11.5px] leading-relaxed text-gris-500">
                  Notre équipe vérifie ce paiement auprès de SasPay. Vous serez prévenu de l’issue ; vous pouvez fermer cette fenêtre.
                </p>
              )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={onClose}>Fermer</Button>
              <Button variant="outline" size="sm" onClick={() => void checkNow()}>Vérifier l’état</Button>
              {order.retry_allowed && unanswered.current && (
                <Button size="sm" loading={resending} disabled={resending} onClick={() => void resend()}>Relancer cette demande</Button>
              )}
            </div>
          </div>
        )}

        {step === 'unanswered' && (
          <div className="space-y-3" role="status" aria-live="polite" data-testid="payment-unanswered">
            <p className="flex items-center gap-2 text-sm font-semibold text-amber-100">
              <ShieldAlert size={16} /> Demande restée sans réponse
            </p>
            <Banner tone="warning" title="Ne payez pas une seconde fois">
              {notice || UNANSWERED_NOTICE} Vérifiez votre connexion, puis relancez cette demande.
            </Banner>
            <p className="text-[12.5px] leading-relaxed text-gris-400">
              « Relancer cette demande » renvoie exactement la même demande : si elle était déjà partie, vous ne serez pas
              débité deux fois. Rien n’est crédité tant que SasPay n’a pas confirmé le paiement.
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={onClose}>Fermer</Button>
              <Button size="sm" loading={resending} disabled={resending} onClick={() => void resend()}>Relancer cette demande</Button>
            </div>
          </div>
        )}

        {step === 'done' && order && (
          <div className="space-y-3" role="status" aria-live="polite" data-testid="payment-result" data-state={order.state}>
            {order.state === 'confirmed' ? (
              <>
                <p className="flex items-center gap-2 text-sm font-semibold text-emerald-200"><CheckCircle2 size={16} /> Paiement confirmé</p>
                <p className="text-[12.5px] leading-relaxed text-gris-300">
                  {order.product === 'studio'
                    ? `${order.credits ?? ''} crédits ont été ajoutés à votre solde Studio.`
                    : 'Votre abonnement SORAHNEX Grow est actif.'}
                  {' '}Montant payé : {formatAmount(order.quoted_total_amount ?? order.amount, order.currency)}. Référence : {order.internal_reference}.
                </p>
              </>
            ) : order.state === 'unapplied' ? (
              <>
                <p className="flex items-center gap-2 text-sm font-semibold text-amber-100" data-testid="payment-unapplied">
                  <ShieldCheck size={16} /> Paiement reçu, non appliqué
                </p>
                <p className="text-[12.5px] leading-relaxed text-gris-300">
                  {UNAPPLIED_MESSAGE} Ne payez pas une seconde fois. Référence : {order.internal_reference}.
                </p>
              </>
            ) : (
              <>
                <p className="flex items-center gap-2 text-sm font-semibold text-rose-200">
                  <XCircle size={16} /> Paiement {PAYMENT_STATE_LABELS[order.state].toLowerCase()}
                </p>
                <p className="text-[12.5px] leading-relaxed text-gris-300">
                  {order.state === 'cancelled'
                    ? 'Le paiement a été annulé ou a expiré.'
                    : 'Le paiement n’a pas abouti.'}
                  {' '}Rien n’a été crédité. Référence : {order.internal_reference}.
                </p>
              </>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              {order.state !== 'confirmed' && order.state !== 'unapplied' && <Button variant="outline" size="sm" onClick={retry}>Réessayer</Button>}
              <Button size="sm" onClick={onClose}>Fermer</Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
