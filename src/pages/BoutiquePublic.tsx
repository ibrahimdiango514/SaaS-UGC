/**
 * Page publique de la boutique SORAHNEX — catalogue + panier + commande.
 *
 * Cette page lit la boutique depuis le SERVEUR via la fonction Edge `storefront`
 * (jamais via un fragment d'URL). Un lien partageable est donc STABLE et
 * INDÉPENDANT de l'état : un produit désactivé disparaît de la page, une boutique
 * dépubliée renvoie 404 — la publication pilotée par le serveur, jamais par
 * le navigateur.
 *
 * Règles honnêtes :
 *  - la page affiche ce que le serveur renvoie : aucune valeur inventée, aucun
 *    prix ou total recalculé côté client (le total affiché n'est qu'indicatif) ;
 *  - toute donnée de commande est validée par le serveur (total recalculé) ;
 *  - la boutique n'est jamais accessible via ce chemin si elle est dépubliée.
 *
 * Limite connue : le rendu est côté client — un crawler sans JavaScript ne
 * verra rien. Le titre et la description sont posés par la page (utile aux
 * navigateurs et aux moteurs qui exécutent le JavaScript), mais aucune
 * promesse d'indexation n'est faite.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Check, MapPin, Minus, Plus, ShoppingBag, Truck, X } from 'lucide-react';
import { Badge, Button, Card, Input, Textarea } from '../components/ui';
import {
  orderableProducts, storefrontImageUrl, storefrontPublic,
  type StorefrontProductView, type StorefrontPublicView,
} from '../business/storefront/api';

const money = (value: number | null) => value === null
  ? 'Sur demande'
  : new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'XOF', maximumFractionDigits: 0 }).format(value);

type CartLine = { product: StorefrontProductView; quantity: number };

function LineOrderRow({ line, onDecrease, onIncrease, onRemove }: {
  line: CartLine;
  onDecrease: (id: string) => void;
  onIncrease: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2">
      <div className="flex-1 min-w-0">
        <p className="truncate text-sm font-semibold text-white">{line.product.name}</p>
        <p className="text-[11px] text-gris-400">{money(line.product.price)}</p>
      </div>
      <div className="flex items-center gap-1">
        <button type="button" aria-label="Réduire" onClick={() => onDecrease(line.product.id)} className="rounded-md border border-white/10 p-1 text-gris-300 transition hover:text-white"><Minus size={12} /></button>
        <span className="min-w-6 text-center text-sm font-semibold text-white">{line.quantity}</span>
        <button type="button" aria-label="Augmenter" onClick={() => onIncrease(line.product.id)} className="rounded-md border border-white/10 p-1 text-gris-300 transition hover:text-white"><Plus size={12} /></button>
      </div>
      <button type="button" aria-label="Retirer" onClick={() => onRemove(line.product.id)} className="rounded-md p-1.5 text-gris-500 transition hover:text-red-300"><X size={14} /></button>
    </div>
  );
}

export default function BoutiquePublic() {
  const { slug } = useParams<{ slug: string }>();
  const [view, setView] = useState<StorefrontPublicView | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'not_found' | 'unreachable'>('loading');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerNote, setCustomerNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{ number: string; total: number; currency: string } | null>(null);

  const boutiqueSlug = (slug ?? '').trim().toLowerCase();

  const load = useCallback(async () => {
    if (!boutiqueSlug) { setStatus('not_found'); setView(null); return; }
    setStatus('loading');
    try {
      const data = await storefrontPublic.get(boutiqueSlug);
      setView(data);
      setStatus('ready');
    } catch (cause: any) {
      // 404 du serveur = boutique inexistante ou dépubliée : même état.
      if (cause?.code === 'NOT_FOUND') { setStatus('not_found'); setView(null); return; }
      setStatus('unreachable');
      setView(null);
    }
  }, [boutiqueSlug]);

  useEffect(() => { void load(); }, [load]);

  // Titre + description posés côté client (utile aux moteurs exécutant le JS).
  useEffect(() => {
    if (!view) return;
    document.title = `${view.store.name} — ${view.store.headline}`;
    const meta = document.querySelector('meta[name="description"]');
    meta?.setAttribute('content', view.store.description || view.store.headline);
  }, [view]);

  const orderable = useMemo(() => (view ? orderableProducts(view.products) : []), [view]);

  const primary = view?.store.colors?.primary ?? '#8b2bff';
  const cartCount = cart.reduce((sum, line) => sum + line.quantity, 0);
  const cartTotal = cart.reduce((sum, line) => sum + (line.product.price ?? 0) * line.quantity, 0);

  const addLine = (product: StorefrontProductView) => {
    setCart((prev) => {
      const found = prev.find((line) => line.product.id === product.id);
      if (found) return prev.map((line) => line.product.id === product.id ? { ...line, quantity: Math.min(line.quantity + 1, 99) } : line);
      return [...prev, { product, quantity: 1 }];
    });
  };
  const increase = (id: string) => setCart((prev) => prev.map((line) => line.product.id === id ? { ...line, quantity: Math.min(line.quantity + 1, 99) } : line));
  const decrease = (id: string) => setCart((prev) => prev.map((line) => line.product.id === id ? { ...line, quantity: Math.max(1, line.quantity - 1) } : line));
  const removeLine = (id: string) => setCart((prev) => prev.filter((line) => line.product.id !== id));

  // Clé d'idempotence : une clé par panier (panier = contenu du panier).
  // Elle est générée une fois et IMAGE conservée pendant toutes les tentatives
  // de soumission du même panier : un retry après une réponse perdue ne peut
  // pas créer de commande doublon côté serveur (déduplication serveur).
  const idempotencyKeyRef = useRef<string>(crypto.randomUUID());
  useEffect(() => {
    idempotencyKeyRef.current = crypto.randomUUID();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart.map((line) => `${line.product.id}:${line.quantity}`).join('|')]);

  const submitOrder = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!boutiqueSlug || !view || cart.length === 0) return;
    if (customerName.trim().length < 2) { setError('Indiquez votre nom (au moins 2 caractères).'); return; }
    if (customerEmail.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(customerEmail.trim())) { setError('Adresse e-mail invalide.'); return; }
    setBusy(true);
    try {
      const result = await storefrontPublic.createOrder(boutiqueSlug, {
        name: customerName.trim(),
        email: customerEmail.trim() || undefined,
        phone: customerPhone.trim() || undefined,
        address: customerAddress.trim() || undefined,
        note: customerNote.trim() || undefined,
      }, cart.map((line) => ({ productId: line.product.id, quantity: line.quantity })),
        idempotencyKeyRef.current);
      setConfirmation({ number: result.number, total: result.total, currency: result.currency });
      setCart([]);
      setCheckoutOpen(false);
    } catch (cause: any) {
      setError(cause?.message ?? 'La commande n’a pas pu être transmise. Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  /* ---------------- États ---------------- */

  if (status === 'loading') {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10" data-testid="boutique-public-loading">
        <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-8 text-center">
          <p className="text-sm text-gris-400">Chargement de la boutique…</p>
        </div>
      </div>
    );
  }

  if (status === 'unreachable') {
    return (
      <div className="mx-auto max-w-xl px-4 py-16" data-testid="boutique-public-erreur">
        <Card className="p-6 text-center">
          <h1 className="text-lg font-semibold text-white">Boutique indisponible</h1>
          <p className="mt-2 text-sm text-gris-400">Impossible de joindre la boutique. Vérifiez votre connexion puis réessayez.</p>
          <Button className="mt-4" variant="outline" onClick={() => void load()}>Réessayer</Button>
        </Card>
      </div>
    );
  }

  if (status === 'not_found' || !view) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16" data-testid="boutique-public-invalide">
        <Card className="p-6 text-center">
          <h1 className="text-lg font-semibold text-white">Boutique introuvable</h1>
          <p className="mt-2 text-sm text-gris-400">
            Cette boutique n’existe pas encore, est dépubliée, ou l’adresse est incorrecte.
            Revérifiez le lien ou contactez le propriétaire.
          </p>
        </Card>
      </div>
    );
  }

  /* ---------------- Confirmation ---------------- */

  if (confirmation) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16" data-testid="boutique-public-confirmation">
        <Card className="p-6 text-center">
          <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-400/15 text-emerald-300"><Check size={22} /></span>
          <h1 className="text-xl font-semibold text-white">Commande transmise</h1>
          <p className="mt-2 text-sm text-gris-400">
            Commande <span className="font-mono font-semibold text-white">{confirmation.number}</span> enregistrée.
            Le total exact est calculé côté serveur : {money(confirmation.total)} {confirmation.currency}.
          </p>
          <p className="mt-4 text-[11px] text-gris-500">Vous allez être contacté par le propriétaire de la boutique.</p>
        </Card>
      </div>
    );
  }

  /* ---------------- Boutique ---------------- */

  const bannerUrl = view.store.bannerPath ? storefrontImageUrl(view.store.bannerPath) : null;
  const logoUrl = view.store.logoPath ? storefrontImageUrl(view.store.logoPath) : null;

  return (
    <div className="min-h-screen bg-[#07060b]" data-testid="boutique-public">
      {/* En-tête héro */}
      <header className="relative overflow-hidden">
        {bannerUrl && (
          <img src={bannerUrl} alt="" onError={(event) => { (event.currentTarget as HTMLImageElement).style.display = 'none'; }}
            className="h-40 w-full object-cover opacity-70 sm:h-56" />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-black/20 via-black/40 to-[#07060b]" />
        <div className="relative mx-auto max-w-5xl px-4 pb-8 pt-10 text-center">
          {logoUrl ? (
            <img src={logoUrl} alt={view.store.name} onError={(event) => { (event.currentTarget as HTMLImageElement).style.display = 'none'; }}
              className="mx-auto mt-2 h-16 w-16 rounded-2xl border border-white/10 object-cover shadow-lg sm:h-20 sm:w-20" />
          ) : null}
          <p className="mt-3 text-[10px] font-semibold uppercase tracking-[0.22em]" style={{ color: primary }}>{view.store.name}</p>
          <h1 className="mx-auto mt-2 max-w-2xl font-display text-2xl font-semibold leading-tight text-white sm:text-4xl">{view.store.headline}</h1>
          {view.store.description && <p className="mx-auto mt-3 max-w-2xl text-sm text-gris-300">{view.store.description}</p>}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-[11px]">
            {view.store.contactPhone && (
              <a href={`tel:${view.store.contactPhone.replace(/[^+\d]/g, '')}`}
                className="rounded-full border border-white/15 bg-white/[0.05] px-3 py-1.5 text-gris-200 transition hover:border-violet-300/40 hover:text-white">
                {view.store.contactPhone}
              </a>
            )}
            {view.store.contactEmail && (
              <a href={`mailto:${view.store.contactEmail}`}
                className="rounded-full border border-white/15 bg-white/[0.05] px-3 py-1.5 text-gris-200 transition hover:border-violet-300/40 hover:text-white">
                {view.store.contactEmail}
              </a>
            )}
            {view.store.publishedAt && <Badge tone="neutral">Publiée le {view.store.publishedAt.slice(0, 10)}</Badge>}
          </div>
        </div>
      </header>

      {/* Catalogue */}
      <main className="mx-auto max-w-5xl px-4 pb-32">
        {view.store.categories.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-2" aria-label="Catégories">
            <span className="text-[10px] uppercase tracking-wide text-gris-500">Catégories :</span>
            {view.store.categories.map((category) => (
              <Badge key={category} tone="neutral">{category}</Badge>
            ))}
          </div>
        )}

        {view.products.length === 0 ? (
          <Card className="mt-4 p-6 text-center">
            <p className="text-sm text-gris-400">Cette boutique n’affiche aucun produit pour le moment.</p>
          </Card>
        ) : (
          <section aria-label="Produits et services" className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {view.products.map((product) => {
              const image = product.images[0] ? storefrontImageUrl(product.images[0]) : null;
              const orderable = product.availability === 'available' && product.price !== null && product.price > 0;
              return (
                <article key={product.id} className="flex flex-col overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.02] transition hover:border-white/[0.14]">
                  {image ? (
                    <img src={image} alt="" loading="lazy" onError={(event) => { (event.currentTarget as HTMLImageElement).style.display = 'none'; }}
                      className="aspect-[4/3] w-full object-cover" />
                  ) : (
                    <div className="aspect-[4/3] w-full bg-gradient-to-br from-white/[0.06] to-transparent" />
                  )}
                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-sm font-semibold text-white">{product.name}</h2>
                      {product.availability !== 'available' && <Badge tone="danger">Rupture</Badge>}
                    </div>
                    {product.description && <p className="mt-1 line-clamp-3 text-[11px] text-gris-400">{product.description}</p>}
                    <div className="mt-auto flex items-end justify-between gap-2 pt-3">
                      <p className="text-base font-semibold text-violet-200">{money(product.price)}</p>
                      {orderable ? (
                        <Button size="sm" icon={<Plus size={13} />} onClick={() => addLine(product)}>Ajouter</Button>
                      ) : (
                        <span className="text-[10px] uppercase tracking-wide text-gris-500">
                          {product.availability !== 'available' ? 'Indisponible' : 'Sur demande'}
                        </span>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </section>
        )}

        {orderable.length === 0 && view.products.length > 0 && (
          <Card className="mt-4 p-4">
            <p className="text-[11px] text-gris-400">
              <Truck size={11} className="mr-1 inline -mt-0.5" />
              Cette boutique n’est pas encore en ligne pour la commande. Contactez-la directement pour passer votre commande.
            </p>
          </Card>
        )}

        <footer className="mt-8 flex items-center justify-center gap-2 pb-6 text-[10px] text-gris-500">
          <MapPin size={11} />
          <span>Boutique publiée via SORAHNEX Grow</span>
        </footer>
      </main>

      {/* Barre panier */}
      {cart.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#0d0b14]/95 px-4 py-3 backdrop-blur">
          <div className="mx-auto flex max-w-3xl items-center gap-3">
            <button type="button" onClick={() => setCheckoutOpen(true)} className="flex flex-1 items-center gap-3 rounded-xl border border-violet-300/25 bg-violet-400/10 px-4 py-2 text-left">
              <ShoppingBag size={17} className="text-violet-200" />
              <span className="text-sm font-semibold text-white">{cartCount} article{cartCount > 1 ? 's' : ''}</span>
              <span className="ml-auto text-sm font-semibold text-violet-100">{money(cartTotal)}</span>
            </button>
          </div>
        </div>
      )}

      {/* Modal commande */}
      {checkoutOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" data-testid="boutique-checkout">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/[0.08] bg-[#100d1a] p-5 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-semibold text-white">Finaliser la commande</h2>
              <button type="button" aria-label="Fermer" onClick={() => setCheckoutOpen(false)} className="rounded-md p-1.5 text-gris-400 transition hover:text-white"><X size={18} /></button>
            </div>

            <div className="mt-3 space-y-2">
              {cart.map((line) => (
                <LineOrderRow key={line.product.id} line={line} onDecrease={decrease} onIncrease={increase} onRemove={removeLine} />
              ))}
            </div>

            <div className="mt-3 flex items-center justify-between border-t border-white/[0.07] pt-3">
              <span className="text-[11px] uppercase tracking-wide text-gris-500">Total affiché (indicatif)</span>
              <span className="text-lg font-semibold text-white">{money(cartTotal)}</span>
            </div>
            <p className="mt-1 text-[10px] text-gris-500">Le montant réel validé sera recalculé par la boutique — il ne dépend que des prix enregistrés.</p>

            <form onSubmit={submitOrder} className="mt-4 space-y-3">
              <Input label="Nom complet" maxLength={200} value={customerName} onChange={(event) => setCustomerName(event.target.value)} />
              <Input label="E-mail" type="email" hint="Optionnel — la boutique vous contacte si besoin" maxLength={200} value={customerEmail} onChange={(event) => setCustomerEmail(event.target.value)} />
              <Input label="Téléphone" type="tel" maxLength={60} value={customerPhone} onChange={(event) => setCustomerPhone(event.target.value)} />
              <Input label="Adresse de livraison" maxLength={500} value={customerAddress} onChange={(event) => setCustomerAddress(event.target.value)} />
              <Textarea label="Note pour la boutique" maxLength={2000} rows={2} value={customerNote} onChange={(event) => setCustomerNote(event.target.value)} />

              {error && <p className="rounded-lg border border-red-400/25 bg-red-400/[0.06] px-3 py-2 text-[11px] text-red-200" role="alert">{error}</p>}

              <Button type="submit" variant="primary" className="w-full" loading={busy} disabled={busy || cart.length === 0}>
                Envoyer la commande
              </Button>
              <p className="text-center text-[10px] text-gris-500">Aucune donnée bancaire n’est collectée — la commande est transmise au propriétaire, qui vous contacte pour la finaliser.</p>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
