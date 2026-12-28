/**
 * Workspace propriétaire de la boutique — identité, vitrine, commandes.
 *
 * Toutes les données viennent du SERVEUR (fonctions de la migration
 * storefront), jamais d'un fragment d'URL ni d'un module `bg_module_*`.
 * Le lien public partageable est `/boutique/<slug>` : stable, résolvable par
 * n'importe quel visiteur, révocable par dépublication.
 */
import { useCallback, useEffect, useState } from 'react';
import {
  Globe, Eye, Loader2, MapPin, Pencil, Plus, RefreshCw, Share2, ShoppingBag, Trash2, Upload,
} from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorState, Input, LoadingState, Modal, Select, Textarea, cn } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { asAppError } from '../../lib/errors';
import { supabase } from '../../lib/supabase';
import {
  storefrontOwner, storefrontImageUrl,
  type StorefrontOrderOwner, type StorefrontProductView, type StorefrontStorefrontView,
} from './api';

const money = (value: number | null) => value === null
  ? '—'
  : new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'XOF', maximumFractionDigits: 0 }).format(value);

const STATUS_LABEL: Record<string, string> = {
  nouvelle: 'Nouvelle',
  confirmee: 'Confirmée',
  en_preparation: 'En préparation',
  expediee: 'Expédiée',
  livree: 'Livrée',
  annulee: 'Annulée',
};

const NEXT_STATUS: Record<string, string | null> = {
  nouvelle: 'confirmee',
  confirmee: 'en_preparation',
  en_preparation: 'expediee',
  expediee: 'livree',
  livree: null,
  annulee: null,
};

function statusTone(status: string): string {
  if (status === 'livree') return 'success';
  if (status === 'annulee') return 'danger';
  if (status === 'nouvelle') return 'warning';
  return 'neutral';
}

/** Chemins d'images dans le bucket public storefront-assets. */
function isImagePath(value: string): boolean {
  return /^[A-Za-z0-9._/-]+$/.test(value) && value.length <= 500;
}

function pickError(cause: unknown): string {
  return asAppError(cause).message;
}

export default function StorefrontWorkspace({ workspaceId, workspaceName, onOpenContact: _onOpenContact }: {
  workspaceId: string | null;
  workspaceName: string;
  onOpenContact: (id: string) => void;
}) {
  const toast = useToast();
  const [storefront, setStorefront] = useState<StorefrontStorefrontView | null>(null);
  const [products, setProducts] = useState<StorefrontProductView[]>([]);
  const [orders, setOrders] = useState<StorefrontOrderOwner[]>([]);
  const [newOrders, setNewOrders] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [tab, setTab] = useState<'catalogue' | 'commandes'>('catalogue');
  const [editor, setEditor] = useState<'settings' | 'product' | 'order' | null>(null);
  const [editingProduct, setEditingProduct] = useState<StorefrontProductView | null>(null);
  const [orderEditor, setOrderEditor] = useState<{ order: StorefrontOrderOwner; history: { status: string; note: string | null; createdAt: string }[] } | null>(null);

  const load = useCallback(async () => {
    if (!workspaceId) { setLoading(false); setError('Entreprise introuvable.'); return; }
    setLoading(true); setError(null);
    try {
      const view = await storefrontOwner.get(workspaceId);
      setStorefront(view.storefront);
      setProducts(view.products ?? []);
      setNewOrders(view.newOrders ?? 0);
      if (view.storefront) {
        const list = await storefrontOwner.listOrders(workspaceId, 50);
        setOrders(list.orders ?? []);
      } else {
        setOrders([]);
      }
    } catch (cause) {
      setError(pickError(cause));
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => { void load(); }, [load]);

  const copyLink = async () => {
    if (!storefront?.published) { toast.error('Publiez d’abord la vitrine avant de copier le lien.'); return; }
    const url = `${window.location.origin}/boutique/${storefront.slug}`;
    await navigator.clipboard?.writeText(url);
    toast.success(`Lien public copié : ${url}`);
  };

  const preview = () => {
    if (!storefront?.published) { toast.error('Publiez d’abord la vitrine pour la prévisualiser.'); return; }
    window.open(`/boutique/${storefront.slug}`, '_blank', 'noopener,noreferrer');
  };

  const publish = async (published: boolean) => {
    if (!workspaceId || busy) return;
    setBusy('publish');
    try {
      const result = await storefrontOwner.setPublished(workspaceId, published);
      setStorefront((current) => current ? { ...current, published: result.published, publishedAt: result.publishedAt } : current);
      toast.success(published ? 'Vitrine publiée. Le lien public répond désormais.' : 'Vitrine dépubliée. Le lien renvoie désormais 404.');
    } catch (cause) { toast.error(pickError(cause)); } finally { setBusy(null); }
  };

  const deleteProduct = async (product: StorefrontProductView) => {
    if (!workspaceId || busy) return;
    setBusy(`delete-${product.id}`);
    try {
      await storefrontOwner.deleteProduct(workspaceId, product.id);
      setProducts((prev) => prev.filter((entry) => entry.id !== product.id));
      toast.success('Produit supprimé.');
    } catch (cause) { toast.error(pickError(cause)); } finally { setBusy(null); }
  };

  const openOrder = async (order: StorefrontOrderOwner) => {
    if (!workspaceId) return;
    setBusy(`order-${order.id}`);
    try {
      const detail = await storefrontOwner.getOrder(workspaceId, order.id);
      setOrderEditor({ order: detail.order, history: detail.history ?? [] });
      setEditor('order');
    } catch (cause) { toast.error(pickError(cause)); } finally { setBusy(null); }
  };

  const setOrderStatus = async (status: string, note: string | null) => {
    if (!workspaceId || !orderEditor || busy) return;
    setBusy(`status-${orderEditor.order.id}`);
    try {
      const result = await storefrontOwner.setOrderStatus(workspaceId, orderEditor.order.id, status, note);
      setOrderEditor({
        order: result.order,
        history: [...orderEditor.history, { status, note, createdAt: result.order.updatedAt }],
      });
      setOrders((prev) => prev.map((order) => order.id === result.order.id ? { ...order, status: result.order.status, updatedAt: result.order.updatedAt } : order));
      toast.success(`Commande passée à « ${STATUS_LABEL[result.order.status] ?? result.order.status} ».`);
    } catch (cause) { toast.error(pickError(cause)); } finally { setBusy(null); }
  };

  if (loading) return <LoadingState label="Chargement de la boutique…" />;
  if (error) return <ErrorState message={error} onRetry={() => void load()} />;

  const publicUrl = storefront ? `/boutique/${storefront.slug}` : null;
  const published = storefront?.published === true;

  return (
    <div className="space-y-4" data-testid="storefront-workspace">
      {/* Statut + action publication */}
      <div className="rounded-xl border border-violet-300/15 bg-violet-400/[0.04] p-3">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold text-violet-100"><Globe size={13} /> Boutique publique</p>
        <p className="mt-1 text-[10.5px] text-violet-100/70">
          {storefront
            ? <>Lien partageable <span className="font-mono text-violet-100">{publicUrl}</span> — stabilisé par l’identifiant, jamais par l’état du navigateur. La commande est transmise au visiteur : aucune donnée bancaire, aucun paiement n’est collecté.</>
            : 'Créez votre boutique : le lien public apparaîtra dès l’enregistrement de l’identité.'}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1 rounded-xl border border-white/[0.07] bg-white/[0.02] p-1">
          {(['catalogue', 'commandes'] as const).map((entry) => (
            <button key={entry} type="button" onClick={() => setTab(entry)}
              className={cn('rounded-lg px-3 py-1.5 text-[11px] font-medium', tab === entry ? 'bg-violet-400/15 text-white' : 'text-gris-400 hover:text-white')}>
              {entry === 'catalogue' ? 'Catalogue' : `Commandes (${orders.length})${newOrders > 0 ? ` · ${newOrders} nouvelle(s)` : ''}`}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {storefront && <>
            <Button size="sm" variant="outline" icon={<Share2 size={13} />} onClick={() => void copyLink()} disabled={!published}>Copier le lien</Button>
            <Button size="sm" variant="outline" icon={<Eye size={13} />} onClick={preview} disabled={!published}>Prévisualiser</Button>
            <Button size="sm" variant={published ? 'outline' : 'primary'} icon={<Globe size={13} />} loading={busy === 'publish'} onClick={() => void publish(!published)}>{published ? 'Dépublier' : 'Publier'}</Button>
          </>}
          <Button size="sm" icon={<Plus size={13} />} onClick={() => { setEditingProduct(null); setEditor('product'); }}>Nouveau produit</Button>
          <Button size="sm" variant="ghost" icon={<RefreshCw size={13} />} onClick={() => void load()}>Rafraîchir</Button>
        </div>
      </div>

      {tab === 'catalogue' ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          {/* Identité */}
          <div className="space-y-3">
            <Card className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-base font-semibold text-white">Identité de la boutique</h3>
                <Badge tone={published ? 'success' : 'neutral'}>{published ? 'Publiée' : 'Brouillon'}</Badge>
              </div>
              {storefront ? (
                <div className="mt-3 space-y-1.5 text-[11.5px] text-gris-300">
                  <p><span className="text-gris-500">Nom</span> <span className="font-semibold text-white">{storefront.name}</span></p>
                  <p><span className="text-gris-500">Titre</span> {storefront.headline || '—'}</p>
                  <p><span className="text-gris-500">Adresse courte</span> <span className="font-mono text-white">/boutique/{storefront.slug}</span></p>
                  {storefront.contactPhone && <p><span className="text-gris-500">Téléphone</span> {storefront.contactPhone}</p>}
                  {storefront.contactEmail && <p><span className="text-gris-500">E-mail</span> {storefront.contactEmail}</p>}
                  {storefront.publishedAt && <p className="text-gris-500">Dernière publication : {storefront.publishedAt.slice(0, 10)}</p>}
                </div>
              ) : (
                <p className="mt-3 text-[11.5px] text-gris-400">Aucune boutique n’existe encore pour cette entreprise.</p>
              )}
              <Button size="sm" variant="outline" className="mt-3" onClick={() => setEditor('settings')}>{storefront ? 'Modifier l’identité' : 'Créer la boutique'}</Button>
            </Card>

            {/* Catalogue */}
            <Card className="p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-semibold text-white">Produits ({products.length})</h3>
                <Badge tone="neutral">{products.filter((product) => product.status === 'visible').length} visible{products.filter((product) => product.status === 'visible').length > 1 ? 's' : ''}</Badge>
              </div>
              {products.length === 0 ? (
                <EmptyState icon={<ShoppingBag size={22} />} title="Aucun produit" description="Ajoutez vos produits : ils apparaîtront sur l’aperçu public dès que vous les publierez." action={<Button size="sm" icon={<Plus size={13} />} onClick={() => { setEditingProduct(null); setEditor('product'); }}>Nouveau produit</Button>} />
              ) : (
                <div className="mt-3 space-y-2">
                  {products.map((product) => (
                    <div key={product.id} className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.015] p-2.5">
                      {product.images[0] ? (
                        <img src={storefrontImageUrl(product.images[0])} alt="" onError={(event) => { (event.currentTarget as HTMLImageElement).style.display = 'none'; }} className="h-12 w-12 shrink-0 rounded-lg object-cover" />
                      ) : (
                        <div className="h-12 w-12 shrink-0 rounded-lg bg-gradient-to-br from-violet-400/20 to-transparent" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12px] font-medium text-white">{product.name}</p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-gris-500">
                          <span>{money(product.price)}</span>
                          <Badge tone={product.status === 'visible' ? 'success' : 'neutral'}>{product.status === 'visible' ? 'Visible' : 'Masqué'}</Badge>
                          {product.availability !== 'available' && <Badge tone="danger">Rupture</Badge>}
                        </p>
                      </div>
                      <Button size="sm" variant="ghost" icon={<Pencil size={12} />} onClick={() => { setEditingProduct(product); setEditor('product'); }}>Modifier</Button>
                      <button type="button" title="Supprimer" aria-label="Supprimer le produit" disabled={busy === `delete-${product.id}`} onClick={() => void deleteProduct(product)} className="rounded-lg p-1.5 text-gris-500 transition hover:bg-red-400/10 hover:text-red-300">
                        {busy === `delete-${product.id}` ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          {/* Aperçu public */}
          <div className="rounded-2xl border border-white/[0.07] bg-[#faf8f5] p-4 text-[#161616]">
            <p className="text-[10px] uppercase tracking-widest text-[#8b2bff]">Aperçu client</p>
            <h2 className="mt-1 font-display text-xl font-semibold">{storefront?.headline || workspaceName}</h2>
            <p className="mt-1 text-[11px] text-[#555]">{storefront?.description || 'Description de la boutique — non renseignée.'}</p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              {products.filter((product) => product.status === 'visible').slice(0, 4).map((product) => (
                <div key={product.id} className="rounded-xl border border-[#e8e2d8] bg-white p-2.5">
                  <p className="text-[11px] font-semibold">{product.name}</p>
                  <p className="mt-0.5 line-clamp-2 text-[9.5px] text-[#777]">{product.description || '—'}</p>
                  <p className="mt-1 text-[10px] font-bold text-[#8b2bff]">{money(product.price)}</p>
                </div>
              ))}
              {products.filter((product) => product.status === 'visible').length === 0 && <p className="col-span-2 text-[11px] text-[#777]">Aucun produit visible.</p>}
            </div>
            <p className="mt-4 flex items-center gap-1 text-[9px] text-[#888]"><MapPin size={10} /> {workspaceName} · {storefront?.contactPhone || 'Téléphone à renseigner'}</p>
          </div>
        </div>
      ) : (
        <div data-testid="storefront-orders">
          {orders.length === 0 ? (
            <EmptyState icon={<ShoppingBag size={24} />} title="Aucune commande" description="Les commandes reçues ici apparaissent dès qu’un visiteur passe commande sur la vitrine publique." />
          ) : (
            <div className="overflow-hidden rounded-xl border border-white/[0.07]">
              {orders.map((order) => (
                <button key={order.id} type="button" onClick={() => void openOrder(order)} className="grid w-full gap-2 border-b border-white/[0.04] px-3 py-3 text-left text-[11.5px] transition last:border-0 hover:bg-white/[0.03] md:grid-cols-[1.4fr_1fr_0.6fr_0.5fr] md:items-center">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-white">#{order.number}</p>
                    <p className="truncate text-[10px] text-gris-500">{order.customerName} · {order.lineCount} article{order.lineCount > 1 ? 's' : ''} · {order.createdVia === 'public_checkout' ? 'en ligne' : 'saisie manuelle'}</p>
                  </div>
                  <span className="text-gris-300">{money(order.total)} {order.currency}</span>
                  <Badge tone={statusTone(order.status)}>{STATUS_LABEL[order.status] ?? order.status}</Badge>
                  <span className="text-[10px] text-gris-500">{order.createdAt.slice(0, 10)}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {editor === 'settings' && (
        <IdentityForm
          open
          initial={storefront}
          workspaceId={workspaceId ?? ''}
          onClose={() => setEditor(null)}
          onSaved={(identity) => setStorefront(identity)}
        />
      )}
      {editor === 'product' && (
        <ProductForm
          open
          initial={editingProduct}
          workspaceId={workspaceId ?? ''}
          onClose={() => setEditor(null)}
          onSaved={async () => {
            setEditor(null);
            await load();
          }}
        />
      )}
      {editor === 'order' && orderEditor && (
        <OrderDetail
          open
          order={orderEditor.order}
          history={orderEditor.history}
          busy={busy === `status-${orderEditor.order.id}`}
          onClose={() => setEditor(null)}
          onSetStatus={(status, note) => void setOrderStatus(status, note)}
        />
      )}
    </div>
  );
}

function IdentityForm({ open, initial, workspaceId, onClose, onSaved }: {
  open: boolean;
  initial: StorefrontStorefrontView | null;
  workspaceId: string;
  onClose: () => void;
  onSaved: (identity: StorefrontStorefrontView) => void;
}) {
  const [form, setForm] = useState({
    slug: initial?.slug ?? '',
    name: initial?.name ?? '',
    headline: initial?.headline ?? '',
    description: initial?.description ?? '',
    contactEmail: initial?.contactEmail ?? '',
    contactPhone: initial?.contactPhone ?? '',
    logoPath: initial?.logoPath ?? '',
    bannerPath: initial?.bannerPath ?? '',
    primaryColor: initial?.colors?.primary ?? '#8b2bff',
    currency: String(initial?.presentation?.currency ?? 'XOF'),
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  const submit = async () => {
    setBusy(true); setError('');
    try {
      if (!form.slug.trim()) throw new Error('Le slug est obligatoire.');
      if (form.name.trim().length < 2) throw new Error('Le nom est obligatoire (2 caractères minimum).');
      if (form.primaryColor && !/^#[0-9a-fA-F]{6}$/.test(form.primaryColor)) throw new Error('Couleur principale invalide (format #RRGGBB).');
      if (!workspaceId) throw new Error('Entreprise introuvable.');
      const SUPPORTED_CURRENCIES = ['XOF', 'EUR', 'USD', 'GNF', 'KES', 'CDF', 'MAD', 'ZAR'];
      if (!SUPPORTED_CURRENCIES.includes(form.currency.trim().toUpperCase())) throw new Error('Devise non supportée (XOF, EUR, USD, GNF, KES, CDF, MAD, ZAR).');
      const result = await storefrontOwner.saveIdentity(workspaceId, {
        slug: form.slug,
        name: form.name,
        headline: form.headline,
        description: form.description,
        contactEmail: form.contactEmail,
        contactPhone: form.contactPhone,
        logoPath: form.logoPath || null,
        bannerPath: form.bannerPath || null,
        colors: { primary: form.primaryColor },
        presentation: { currency: form.currency.toUpperCase() },
      });
      onSaved(result.storefront);
      onClose();
    } catch (cause) { setError(pickError(cause)); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title={initial ? 'Modifier la boutique' : 'Créer la boutique'} size="lg"
      footer={<><Button variant="ghost" onClick={onClose}>Annuler</Button><Button loading={busy} onClick={() => void submit()}>Enregistrer</Button></>}>
      <div className="space-y-3">
        {error && <p role="alert" className="rounded-lg border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-100">{error}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Nom de la boutique" required value={form.name} onChange={(event) => set({ name: event.target.value })} />
          <Input label="Adresse courte (slug)" required value={form.slug} hint="Lien public : /boutique/<slug>" onChange={(event) => set({ slug: event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') })} />
          <Input label="Titre" value={form.headline} onChange={(event) => set({ headline: event.target.value })} />
          <Input label="Téléphone public" value={form.contactPhone} onChange={(event) => set({ contactPhone: event.target.value })} />
          <Input label="E-mail public" type="email" value={form.contactEmail} onChange={(event) => set({ contactEmail: event.target.value })} />
          <Input label="Devise" maxLength={10} value={form.currency} hint="XOF, EUR, USD, GNF, KES, CDF, MAD, ZAR" onChange={(event) => set({ currency: event.target.value.toUpperCase() })} />
          <Input label="Couleur principale" type="color" value={form.primaryColor} onChange={(event) => set({ primaryColor: event.target.value })} />
          <Input label="Chemin de logo (storage)" value={form.logoPath} hint="Chemin dans le bucket storefront-assets" onChange={(event) => set({ logoPath: event.target.value })} />
          <Input label="Chemin de bannière (storage)" value={form.bannerPath} hint="Chemin dans le bucket storefront-assets" onChange={(event) => set({ bannerPath: event.target.value })} />
        </div>
        <Textarea label="Description" value={form.description} onChange={(event) => set({ description: event.target.value })} />
      </div>
    </Modal>
  );
}

function ProductForm({ open, initial, workspaceId, onClose, onSaved }: {
  open: boolean;
  initial: StorefrontProductView | null;
  workspaceId: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [form, setForm] = useState({
    name: initial?.name ?? '',
    description: initial?.description ?? '',
    price: initial?.price !== null && initial?.price !== undefined ? String(initial.price) : '',
    category: initial?.category ?? '',
    availability: initial?.availability ?? 'available',
    status: initial?.status ?? 'visible',
    images: initial?.images ?? [],
  });
  const [imagesText, setImagesText] = useState((initial?.images ?? []).join('\n'));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const toast = useToast();
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));

  const uploadFiles = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0 || !workspaceId) return;
    setUploading(true); setError('');
    try {
      const paths: string[] = [];
      for (const file of files) {
        if (!file.type.startsWith('image/')) throw new Error(`« ${file.name} » n’est pas une image.`);
        if (file.size > 50 * 1024 * 1024) throw new Error(`« ${file.name} » dépasse 50 Mio.`);
        const safe = file.name.replace(/[^A-Za-z0-9._-]/g, '_').slice(-100);
        const path = `${workspaceId}/${crypto.randomUUID()}-${safe}`;
        const { error: uploadError } = await supabase.storage
          .from('storefront-assets')
          .upload(path, file, { contentType: file.type, upsert: true });
        if (uploadError) throw new Error(`Téléversement refusé : ${uploadError.message}`);
        paths.push(path);
      }
      set({ images: [...form.images, ...paths].slice(0, 10) });
      setImagesText([...form.images, ...paths].slice(0, 10).join('\n'));
      toast.success(`${paths.length} image${paths.length > 1 ? 's' : ''} téléversée${paths.length > 1 ? 's' : ''}.`);
    } catch (cause) { setError(pickError(cause)); } finally { setUploading(false); }
  };

  const submit = async () => {
    setBusy(true); setError('');
    try {
      if (form.name.trim().length < 2) throw new Error('Le nom du produit est obligatoire (2 caractères minimum).');
      const priceText = form.price.trim();
      if (priceText && !/^\d{1,12}(\.\d{1,2})?$/.test(priceText.replace(/\s/g, ''))) throw new Error('Prix invalide (nombre positif).');
      const imagePaths = imagesText.split('\n').map((line) => line.trim()).filter(Boolean);
      for (const path of imagePaths) {
        if (!isImagePath(path)) throw new Error(`Chemin d’image invalide : « ${path} »`);
      }
      if (imagePaths.length > 10) throw new Error('10 images maximum.');
      await storefrontOwner.saveProduct(workspaceId, {
        name: form.name,
        description: form.description,
        price: priceText ? Number(priceText.replace(/\s/g, '')) : null,
        category: form.category,
        availability: form.availability,
        status: form.status,
        images: imagePaths,
      }, initial?.id ?? null);
      toast.success(initial ? 'Produit mis à jour.' : 'Produit ajouté.');
      await onSaved();
    } catch (cause) { setError(pickError(cause)); } finally { setBusy(false); }
  };

  return (
    <Modal open={open} onClose={onClose} title={initial ? 'Modifier le produit' : 'Nouveau produit'} size="md"
      footer={<><Button variant="ghost" onClick={onClose}>Annuler</Button><Button loading={busy} onClick={() => void submit()}>{initial ? 'Enregistrer' : 'Ajouter'}</Button></>}>
      <div className="space-y-3">
        {error && <p role="alert" className="rounded-lg border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-100">{error}</p>}
        <Input label="Nom du produit" required value={form.name} onChange={(event) => set({ name: event.target.value })} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Prix (XOF)" inputMode="numeric" placeholder="Vide = sur demande" value={form.price} onChange={(event) => set({ price: event.target.value })} />
          <Input label="Catégorie" maxLength={100} value={form.category} onChange={(event) => set({ category: event.target.value })} />
          <Select label="Disponibilité" value={form.availability} onChange={(event) => set({ availability: event.target.value })}>
            <option value="available">Disponible</option>
            <option value="unavailable">Rupture</option>
          </Select>
          <Select label="Statut" value={form.status} onChange={(event) => set({ status: event.target.value })}>
            <option value="visible">Visible</option>
            <option value="hidden">Masqué</option>
          </Select>
        </div>
        <Textarea label="Description" maxLength={2000} value={form.description} onChange={(event) => set({ description: event.target.value })} />
        <div>
          <label className="field">
            <span className="field-label">Photos (chemin dans storefront-assets, une par ligne)</span>
            <textarea className="input min-h-[88px] resize-y" value={imagesText} onChange={(event) => setImagesText(event.target.value)} placeholder={'workspace-id/photo.jpg'} />
          </label>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" variant="outline" icon={<Upload size={13} />} loading={uploading} onClick={() => document.getElementById('storefront-image-upload')?.click()}>Téléverser…</Button>
            <input id="storefront-image-upload" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" multiple className="hidden" onChange={(event) => void uploadFiles(event)} />
          </div>
        </div>
        {form.images.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {form.images.map((image) => (
              <img key={image} src={storefrontImageUrl(image)} alt="" onError={(event) => { (event.currentTarget as HTMLImageElement).style.display = 'none'; }} className="h-16 w-16 rounded-lg border border-white/10 object-cover" />
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}

function OrderDetail({ open, order, history, busy, onClose, onSetStatus }: {
  open: boolean;
  order: StorefrontOrderOwner;
  history: { status: string; note: string | null; createdAt: string }[];
  busy: boolean;
  onClose: () => void;
  onSetStatus: (status: string, note: string | null) => void;
}) {
  const [note, setNote] = useState('');
  const next = NEXT_STATUS[order.status];
  const terminal = order.status === 'livree' || order.status === 'annulee';
  return (
    <Modal open={open} onClose={onClose} title={`Commande #${order.number}`} size="md"
      footer={<>
        {!terminal && next && <Button size="sm" variant="primary" loading={busy} onClick={() => onSetStatus(next, note.trim() || null)}>Passer à « {STATUS_LABEL[next]} »</Button>}
        {!terminal && <Button size="sm" variant="ghost" loading={busy} onClick={() => onSetStatus('annulee', note.trim() || null)}>Annuler</Button>}
        <Button variant="ghost" onClick={onClose}>Fermer</Button>
      </>}>
      <div className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-2 text-[11.5px]">
          <p><span className="text-gris-500">Client</span> {order.customerName}</p>
          <p><span className="text-gris-500">Statut</span> <Badge tone={statusTone(order.status)}>{STATUS_LABEL[order.status] ?? order.status}</Badge></p>
          {order.customerPhone && <p className="sm:col-span-2"><span className="text-gris-500">Téléphone</span> {order.customerPhone}</p>}
          {order.customerEmail && <p className="sm:col-span-2"><span className="text-gris-500">E-mail</span> {order.customerEmail}</p>}
          {order.customerAddress && <p className="sm:col-span-2"><span className="text-gris-500">Adresse</span> {order.customerAddress}</p>}
          {order.customerNote && <p className="sm:col-span-2"><span className="text-gris-500">Note</span> {order.customerNote}</p>}
          <p><span className="text-gris-500">Total</span> <span className="font-semibold text-white">{money(order.total)} {order.currency}</span></p>
          <p><span className="text-gris-500">Source</span> {order.createdVia === 'public_checkout' ? 'Commande en ligne' : 'Saisie manuelle'}</p>
        </div>
        {order.items && order.items.length > 0 && (
          <div className="rounded-xl border border-white/[0.06] p-2.5">
            <p className="text-[10px] uppercase tracking-wide text-gris-500">Articles</p>
            {order.items.map((line, index) => (
              <p key={`${line.productId}-${index}`} className="mt-1 text-[11px] text-gris-300">{line.quantity} × {line.name} — {money(line.unitPrice)}</p>
            ))}
          </div>
        )}
        <div className="rounded-xl border border-white/[0.06] p-2.5">
          <p className="text-[10px] uppercase tracking-wide text-gris-500">Historique</p>
          {history.map((entry, index) => (
            <p key={`${entry.createdAt}-${index}`} className="mt-1 text-[10.5px] text-gris-400">
              {entry.createdAt.slice(0, 16).replace('T', ' ')} — {STATUS_LABEL[entry.status] ?? entry.status}{entry.note ? ` · ${entry.note}` : ''}
            </p>
          ))}
        </div>
        <label className="field">
          <span className="field-label">Note (optionnelle)</span>
          <input className="input" maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Pour la prochaine transition" />
        </label>
      </div>
    </Modal>
  );
}
