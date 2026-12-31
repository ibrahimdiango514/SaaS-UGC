/**
 * SORAHNEX Studio — catalogue commercial.
 *
 * Seuls les modèles publiés par l'administration sont affichés. Le fournisseur
 * (MuAPI) et son inventaire complet ne sont jamais exposés. Les montants
 * affichés ici viennent du serveur (même règle de marge que le devis) ; le
 * prix exact est recalculé au devis pour les paramètres choisis.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AudioLines, Box, Brain, Clock, Coins, Image, Layers3, Play, Scissors,
  Sparkles, Type, UserRound, Video, Wand2,
} from 'lucide-react';
import { Badge, Banner, Button, Card, CardHeader, EmptyState, ErrorState, Input, LoadingState, Select } from '../../components/ui';
import { HelpHint, AideFonction } from '../../components/HelpHint';
import { asAppError } from '../../lib/errors';
import { categoryLabel } from '../catalogue/categories';
import { studioShopCategories, studioShopModels, type ShopAvailability, type ShopCapabilities, type ShopCategory, type ShopModel } from '../../lib/api';

const ICONS: Record<string, typeof Sparkles> = {
  image: Image, wand: Wand2, video: Video, play: Play, scissors: Scissors,
  audio: AudioLines, user: UserRound, cube: Box, box: Box, brain: Brain, layers: Layers3,
  type: Type, sparkles: Sparkles,
};

const TIERS: Array<{ key: ShopModel['tier']; label: string }> = [
  { key: 'economy', label: 'Économique' },
  { key: 'standard', label: 'Standard' },
  { key: 'premium', label: 'Premium' },
];

const AVAILABILITY: Record<ShopAvailability, { label: string; tone: 'success' | 'warning' | 'neutral' }> = {
  operational: { label: 'Disponible', tone: 'success' },
  configuration_pending: { label: 'Configuration en cours', tone: 'warning' },
  soon: { label: 'Bientôt', tone: 'neutral' },
};

function durationLabel(value: string | number | { min: number; max: number }): string {
  if (typeof value === 'object') return value.min === value.max ? `${value.min} s` : `${value.min}–${value.max} s`;
  if (typeof value === 'number') return `${value} s`;
  return /^\d+(\.\d+)?$/.test(value) ? `${value} s` : value;
}

function CapabilityLine({ capabilities }: { capabilities?: ShopCapabilities }) {
  if (!capabilities) return null;
  const parts: string[] = [];
  if (capabilities.resolutions.length) parts.push(`Résolutions : ${capabilities.resolutions.slice(0, 4).join(', ')}`);
  if (capabilities.durations.length) parts.push(`Durées : ${capabilities.durations.slice(0, 5).map(durationLabel).join(', ')}`);
  if (capabilities.formats.length) parts.push(`Formats : ${capabilities.formats.slice(0, 4).join(', ')}`);
  if (!parts.length) return null;
  return <p className="mt-2 line-clamp-2 text-[10.5px] text-gris-500">{parts.join(' · ')}</p>;
}

export default function StudioShop() {
  const [categories, setCategories] = useState<ShopCategory[]>([]);
  const [models, setModels] = useState<ShopModel[]>([]);
  const [total, setTotal] = useState(0);
  const [credits, setCredits] = useState(0);
  const [category, setCategory] = useState('');
  const [tier, setTier] = useState('');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadCategories = useCallback(async () => {
    try { setCategories(await studioShopCategories()); }
    catch (e) { setError(asAppError(e).message); }
  }, []);

  const loadModels = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const page = await studioShopModels({ category, tier, query, limit: 60 });
      setModels(page.items); setTotal(page.total); setCredits(page.credits);
    } catch (e) { setError(asAppError(e).message); }
    finally { setLoading(false); }
  }, [category, query, tier]);

  useEffect(() => { void loadCategories(); }, [loadCategories]);
  useEffect(() => { const timer = window.setTimeout(() => void loadModels(), 220); return () => window.clearTimeout(timer); }, [loadModels]);

  const activeCategory = useMemo(() => categories.find((c) => c.category_key === category) ?? null, [categories, category]);
  // Les 14 catégories commerciales ouvertes : une catégorie sans aucun modèle
  // publié (ex. 3D générique) n'apparaît pas comme une offre vide.
  const visibleCategories = useMemo(() => categories.filter((c) => c.listed > 0), [categories]);
  const totalPublished = useMemo(() => visibleCategories.reduce((sum, c) => sum + c.listed, 0), [visibleCategories]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-brand-200/80">SORAHNEX · Studio</p>
          <h1 className="mt-1 text-2xl font-semibold text-white">Catalogue</h1>
          <p className="mt-1 max-w-xl text-[12.5px] text-gris-400">
            Des modèles choisis pour la production. Le prix en crédits et en FCFA est calculé au devis, pour vos paramètres exacts.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-right">
            <p className="text-[10px] uppercase tracking-wide text-gris-500">Solde</p>
            <p className="text-sm font-semibold text-white">{credits} crédits</p>
          </div>
          <Link to="/app/credits"><Button variant="outline" size="sm" icon={<Coins size={13} />}>Recharger</Button></Link>
          <Link to="/app/studio/bibliotheque"><Button variant="ghost" size="sm">Bibliothèque</Button></Link>
        </div>
      </div>

      <HelpHint title="Comprendre le catalogue Studio">
        <AideFonction
          utilite="Ici, vous choisissez le modèle qui produira votre image ou votre vidéo : photo produit, publicité verticale, voix off, avatar, etc. Chaque modèle publié par l’administration apparaît avec ses formats, durées et résolutions possibles."
          probleme="Sans ce repère, on lance une génération au hasard — mauvais format, durée inadaptée ou coût découvert trop tard. Le catalogue affiche d’abord ce que chaque modèle sait réellement faire."
          usage="Filtrez par catégorie, ouvrez un modèle pour lire ses capacités, puis lancez la création depuis Studio : le devis exact en crédits vous sera présenté et vérifié avant tout lancement. « Disponible » signifie que le modèle est réellement prêt ; « Configuration en cours » signale un modèle encore en préparation."
          limites="Le coût affiché au catalogue est une estimation pour les paramètres de référence : seul le devis de votre configuration exacte fait foi, avant la génération. Aucun modèle n’est présenté comme disponible tant qu’il n’est pas réellement opérationnel."
        />
      </HelpHint>

      {totalPublished === 0 && (
        <Banner tone="info" title="Le catalogue commercial est en préparation">
          L’administration sélectionne et publie les modèles disponibles. Aucun modèle n’est encore ouvert à la génération.
        </Banner>
      )}

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <button type="button" onClick={() => setCategory('')}
          className={`rounded-2xl border p-3 text-left transition ${category === '' ? 'border-brand-300/50 bg-brand-400/[0.10]' : 'border-white/[0.07] bg-white/[0.02] hover:border-white/20'}`}>
          <div className="flex items-center gap-2 text-white"><Sparkles size={15} className="text-brand-300" /><span className="text-sm font-semibold">Tout le catalogue</span></div>
          <p className="mt-1 text-[11px] text-gris-500">{totalPublished} modèle(s) publié(s)</p>
        </button>
        {visibleCategories.map((c) => {
          const Icon = ICONS[c.icon] ?? Sparkles;
          // Libellé unique : celui de la bibliothèque canonique quand la clé
          // existe, sinon le libellé serveur.
          const label = categoryLabel(c.category_key) || c.label;
          return (
            <button key={c.category_key} type="button" onClick={() => setCategory(c.category_key)}
              className={`rounded-2xl border p-3 text-left transition ${category === c.category_key ? 'border-brand-300/50 bg-brand-400/[0.10]' : 'border-white/[0.07] bg-white/[0.02] hover:border-white/20'}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-white"><Icon size={15} className="text-brand-300" /><span className="text-sm font-semibold">{label}</span></div>
                <span className={`rounded-full px-2 py-0.5 text-[9px] uppercase tracking-wide ${c.generation_ready > 0 ? 'bg-emerald-400/15 text-emerald-200' : c.listed > 0 ? 'bg-amber-400/10 text-amber-200' : 'bg-white/[0.06] text-gris-400'}`}>
                  {c.generation_ready > 0 ? 'Ouvert' : c.listed > 0 ? 'Bientôt' : 'À venir'}
                </span>
              </div>
              <p className="mt-1 line-clamp-2 text-[11px] text-gris-500">{c.description}</p>
              <p className="mt-1 text-[10.5px] text-gris-500">{c.listed} visible(s) · {c.generation_ready} prêt(s)</p>
            </button>
          );
        })}
      </div>

      <Card>
        <CardHeader title={(activeCategory ? (categoryLabel(activeCategory.category_key) || activeCategory.label) : '') || 'Modèles disponibles'}
          description={activeCategory?.description ?? 'Filtrez par catégorie, niveau et nom de modèle.'}
          action={<Badge tone="neutral">{total} résultat(s)</Badge>} />
        <div className="space-y-3 px-5 pb-5 pt-4">
        <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher un modèle…" />
          <Select value={tier} onChange={(e) => setTier(e.target.value)}>
            <option value="">Tous les niveaux</option>
            {TIERS.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
          </Select>
        </div>

        {loading ? <LoadingState label="Chargement du catalogue…" />
          : error ? <ErrorState message={error} onRetry={() => void loadModels()} />
          : models.length === 0 ? (
            <EmptyState icon={<Sparkles size={22} />} title="Aucun modèle publié ici"
              description="Cette catégorie existe mais aucun modèle n’est encore sélectionné pour elle." />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {models.map((m) => {
                const state = AVAILABILITY[m.availability] ?? AVAILABILITY.soon;
                const tierLabel = TIERS.find((t) => t.key === m.tier)?.label ?? m.tier;
                const hasIndicative = typeof m.credits_from === 'number';
                return (
                  <div key={m.provider_model_id} className="flex flex-col justify-between rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-white">{m.display_name}</p>
                        <Badge tone={state.tone}>{state.label}</Badge>
                      </div>
                      <p className="mt-1 text-[11px] text-gris-500">{tierLabel} · {m.provider_category}</p>
                      {m.description && <p className="mt-2 line-clamp-3 text-[12px] text-gris-400">{m.description}</p>}
                      <CapabilityLine capabilities={m.capabilities} />
                      {m.extendable && (
                        <p className="mt-1 inline-flex items-center gap-1 text-[10.5px] text-brand-200/80"><Scissors size={11} /> Prolongement vidéo disponible</p>
                      )}
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
                      <span className="inline-flex flex-col text-[11px] text-gris-400">
                        {/* Aucune génération gratuite : un modèle sans tarif
                            en crédits n'est jamais présenté comme gratuit. */}
                        {m.free || !hasIndicative ? (
                          <span className="inline-flex items-center gap-1 text-gris-500"><Clock size={12} /> Tarif non disponible</span>
                        ) : (
                          <>
                            <span className="font-medium text-white">Dès {m.credits_from} crédit{(m.credits_from ?? 0) > 1 ? 's' : ''}</span>
                            <span className="text-[10px] text-gris-500">{m.price_from_xof} FCFA · devis exact selon paramètres</span>
                          </>
                        )}
                      </span>
                      {m.availability === 'soon'
                        ? <Button size="sm" variant="ghost" disabled>Bientôt</Button>
                        : <Link to={`/app/studio?model=${encodeURIComponent(m.provider_model_id)}`}>
                            <Button size="sm" variant="outline">{m.availability === 'operational' ? 'Configurer' : 'Voir le modèle'}</Button>
                          </Link>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
