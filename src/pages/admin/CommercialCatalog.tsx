/**
 * Administration — catalogue commercial SORAHNEX.
 *
 * Deux niveaux distincts : l'inventaire fournisseur (privé, jamais exposé au
 * client) et le catalogue commercial (sélection, niveau, visibilité).
 *
 * Une publication `published` exige une validation payante réelle : la base
 * refuse (`model_not_verified`) sinon. L'écran ne contourne jamais cette règle.
 */
import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Coins, EyeOff, FileClock, RefreshCw, Search, ShieldAlert, Star } from 'lucide-react';
import { Badge, Banner, Button, Card, CardHeader, EmptyState, ErrorState, LoadingState, Select, Input } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { asAppError } from '../../lib/errors';
import { formatDate } from '../../lib/format';
import {
  adminCatalogBulk, adminCatalogHistory, adminCatalogList, adminCatalogSave,
  type AdminCatalogItem, type AdminCatalogResponse,
} from '../../lib/api';

const VISIBILITY: Record<AdminCatalogItem['visibility'], { label: string; tone: 'success' | 'warning' | 'neutral' | 'danger' | 'info' }> = {
  draft: { label: 'Non sélectionné', tone: 'neutral' },
  listed: { label: 'Publié · bientôt', tone: 'warning' },
  published: { label: 'Publié · génération', tone: 'success' },
  hidden: { label: 'Masqué', tone: 'danger' },
};

const TIER_LABEL: Record<string, string> = { economy: 'Économique', standard: 'Standard', premium: 'Premium' };

export default function CommercialCatalog() {
  const toast = useToast();
  const [data, setData] = useState<AdminCatalogResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [visibility, setVisibility] = useState('');
  const [tier, setTier] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [editing, setEditing] = useState<AdminCatalogItem | null>(null);
  const [draft, setDraft] = useState({ category_key: '', tier: 'standard', visibility: 'draft', commercial_name: '', description: '', sort_order: 100 });
  const [history, setHistory] = useState<Array<{ action: string; created_at: string; after: Record<string, unknown> | null }> | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      setData(await adminCatalogList({ query, category, visibility, tier, limit: 100 }));
    } catch (e) { setError(asAppError(e).message); }
    finally { setLoading(false); }
  }, [category, query, tier, visibility]);

  useEffect(() => { const timer = window.setTimeout(() => void load(), 200); return () => window.clearTimeout(timer); }, [load]);

  const openEditor = (item: AdminCatalogItem) => {
    setEditing(item);
    setHistory(null);
    setDraft({
      category_key: item.category_key, tier: item.tier, visibility: item.visibility,
      commercial_name: '', description: item.description ?? '', sort_order: 100,
    });
  };

  const save = async () => {
    if (!editing) return;
    setBusy('save');
    try {
      await adminCatalogSave({
        provider_model_id: editing.provider_model_id,
        category_key: draft.category_key,
        tier: draft.tier,
        visibility: draft.visibility,
        commercial_name: draft.commercial_name.trim() || null,
        description: draft.description.trim() || null,
        sort_order: Number(draft.sort_order) || 100,
      });
      toast.success('Modèle enregistré.');
      setEditing(null);
      await load();
    } catch (e) { toast.error(asAppError(e).message); }
    finally { setBusy(null); }
  };

  const bulk = async (target: 'listed' | 'hidden' | 'draft') => {
    if (!selected.length) return;
    setBusy(`bulk-${target}`);
    try {
      const result = await adminCatalogBulk(selected, target);
      toast.success(`${result.saved} modèle(s) mis à jour${result.skipped ? `, ${result.skipped} refusé(s)` : ''}.`);
      setSelected([]);
      await load();
    } catch (e) { toast.error(asAppError(e).message); }
    finally { setBusy(null); }
  };

  const showHistory = async (item: AdminCatalogItem) => {
    setEditing(item); setHistory([]);
    try {
      const result = await adminCatalogHistory(item.provider_model_id);
      setHistory(result.history);
    } catch (e) { toast.error(asAppError(e).message); setHistory(null); }
  };

  if (loading && !data) return <LoadingState label="Chargement du catalogue…" />;
  if (error && !data) return <ErrorState message={error} onRetry={() => void load()} />;

  const counts = data?.counts;

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-line bg-white/[0.03] p-3"><p className="text-[11px] text-gris-500">Inventaire fournisseur</p><p className="mt-1 text-xl font-bold text-white">{counts?.total ?? 0}</p></div>
        <div className="rounded-xl border border-line bg-white/[0.03] p-3"><p className="text-[11px] text-gris-500">Tarif fournisseur disponible</p><p className="mt-1 text-xl font-bold text-white">{counts?.priced ?? 0}</p></div>
        <div className="rounded-xl border border-line bg-white/[0.03] p-3"><p className="text-[11px] text-gris-500">Publiés (bientôt)</p><p className="mt-1 text-xl font-bold text-amber-200">{counts?.listed ?? 0}</p></div>
        <div className="rounded-xl border border-line bg-white/[0.03] p-3"><p className="text-[11px] text-gris-500">Génération ouverte</p><p className="mt-1 text-xl font-bold text-emerald-200">{counts?.operational ?? 0}</p></div>
      </div>

      <Banner tone="info" title="Séparation stricte des catalogues">
        Les {counts?.total ?? 0} modèles fournisseur restent privés. Un client ne voit que les modèles que vous listez ou publiez.
        La publication « génération » exige une validation payante réussie.
      </Banner>

      <Card>
        <CardHeader title="Catalogue commercial" description="Sélection, catégorie, niveau et visibilité de chaque modèle."
          action={<Button size="sm" variant="ghost" onClick={() => void load()} icon={<RefreshCw size={13} />}>Actualiser</Button>} />
        <div className="space-y-3 px-5 pb-5 pt-4">
        <div className="grid gap-3 lg:grid-cols-[1fr_190px_150px_150px]">
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher un modèle…" />
          <Select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">Toutes les catégories</option>
            {data?.categories.map((c) => <option key={c.category_key} value={c.category_key}>{c.label}</option>)}
          </Select>
          <Select value={tier} onChange={(e) => setTier(e.target.value)}>
            <option value="">Tous niveaux</option>
            <option value="economy">Économique</option>
            <option value="standard">Standard</option>
            <option value="premium">Premium</option>
          </Select>
          <Select value={visibility} onChange={(e) => setVisibility(e.target.value)}>
            <option value="">Toutes visibilités</option>
            <option value="draft">Non sélectionné</option>
            <option value="listed">Publié · bientôt</option>
            <option value="published">Publié · génération</option>
            <option value="hidden">Masqué</option>
          </Select>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2">
          <span className="text-[11px] text-gris-400">{selected.length} sélectionné(s)</span>
          <Button size="sm" variant="outline" disabled={!selected.length || busy !== null} loading={busy === 'bulk-listed'}
            onClick={() => void bulk('listed')} icon={<Star size={12} />}>Lister (bientôt)</Button>
          <Button size="sm" variant="ghost" disabled={!selected.length || busy !== null} loading={busy === 'bulk-hidden'}
            onClick={() => void bulk('hidden')} icon={<EyeOff size={12} />}>Masquer</Button>
          <Button size="sm" variant="ghost" disabled={!selected.length || busy !== null} loading={busy === 'bulk-draft'}
            onClick={() => void bulk('draft')}>Retirer</Button>
          {selected.length > 0 && <button type="button" className="text-[11px] text-gris-500 hover:text-white" onClick={() => setSelected([])}>tout désélectionner</button>}
        </div>

        {!data || data.items.length === 0 ? (
          <EmptyState icon={<Search size={22} />} title="Aucun modèle ne correspond" description="Modifiez les filtres ou lancez une synchronisation du catalogue fournisseur." />
        ) : (
          <div className="table-wrap"><table className="table">
            <thead><tr><th></th><th>Modèle</th><th>Catégorie</th><th>Niveau</th><th>État technique</th><th>Visibilité</th><th>Actions</th></tr></thead>
            <tbody>{data.items.map((m) => (
              <tr key={m.provider_model_id}>
                <td><input type="checkbox" className="accent-brand-400" checked={selected.includes(m.provider_model_id)}
                  onChange={(e) => setSelected((s) => e.target.checked ? [...s, m.provider_model_id] : s.filter((x) => x !== m.provider_model_id))} /></td>
                <td><p className="font-medium text-white">{m.display_name}</p><p className="font-mono text-[10.5px] text-gris-500">{m.provider_model_id}</p></td>
                <td className="text-xs">{data.categories.find((c) => c.category_key === m.category_key)?.label ?? m.category_key}</td>
                <td className="text-xs">{TIER_LABEL[m.tier] ?? m.tier}</td>
                <td><div className="flex flex-wrap gap-1">
                  <Badge tone={m.priced ? 'success' : 'warning'}>{m.priced ? 'Prix réel' : 'Prix manquant'}</Badge>
                  <Badge tone={m.verified ? 'success' : 'neutral'}>{m.verified ? 'Validé' : 'Non validé'}</Badge>
                </div></td>
                <td><Badge tone={VISIBILITY[m.visibility].tone}>{VISIBILITY[m.visibility].label}</Badge></td>
                <td><div className="flex gap-1">
                  <Button size="sm" variant="outline" onClick={() => openEditor(m)}>Modifier</Button>
                  <Button size="sm" variant="ghost" onClick={() => void showHistory(m)} icon={<FileClock size={12} />}>Historique</Button>
                </div></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}

        <p className="mt-3 flex items-start gap-2 text-[11px] text-gris-500">
          <ShieldAlert size={12} className="mt-0.5 shrink-0 text-amber-300" />
          Un modèle publié pour la génération doit d’abord réussir une validation payante réelle. Le serveur refuse toute autre publication.
        </p>
        </div>
      </Card>

      {editing && (
        <Card>
          <CardHeader title={`Modifier · ${editing.display_name}`} description={editing.provider_model_id}
            action={<Button size="sm" variant="ghost" onClick={() => setEditing(null)}>Fermer</Button>} />
          <div className="grid gap-3 px-5 pb-5 pt-4 sm:grid-cols-2">
            <Select label="Catégorie commerciale" value={draft.category_key} onChange={(e) => setDraft((d) => ({ ...d, category_key: e.target.value }))}>
              {data?.categories.map((c) => <option key={c.category_key} value={c.category_key}>{c.label}</option>)}
            </Select>
            <Select label="Niveau commercial" value={draft.tier} onChange={(e) => setDraft((d) => ({ ...d, tier: e.target.value }))}>
              <option value="economy">Économique</option><option value="standard">Standard</option><option value="premium">Premium</option>
            </Select>
            <Select label="Visibilité" value={draft.visibility} onChange={(e) => setDraft((d) => ({ ...d, visibility: e.target.value }))}>
              <option value="draft">Non sélectionné</option>
              <option value="listed">Publié · bientôt</option>
              <option value="published">Publié · génération</option>
              <option value="hidden">Masqué</option>
            </Select>
            <Input label="Ordre d’affichage" type="number" min={0} max={10000} value={draft.sort_order}
              onChange={(e) => setDraft((d) => ({ ...d, sort_order: Number(e.target.value) }))} />
            <Input label="Nom commercial (facultatif)" value={draft.commercial_name}
              onChange={(e) => setDraft((d) => ({ ...d, commercial_name: e.target.value }))} placeholder={editing.display_name} />
            <label className="field sm:col-span-2"><span className="field-label">Description commerciale</span>
              <textarea className="input min-h-20" value={draft.description} onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))} /></label>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 px-5">
            <Button loading={busy === 'save'} onClick={() => void save()} icon={<CheckCircle2 size={14} />}>Enregistrer</Button>
            <span className="text-[11px] text-gris-500">
              Coût maximum fournisseur : {editing.max_cost_usd === null ? 'inconnu' : `${editing.max_cost_usd} USD`} · marge cible {(Number(editing.margin_target) * 100).toFixed(0)} %
            </span>
          </div>

          {history && (
            <div className="mt-4 px-5 pb-5">
              <p className="mb-2 text-[12px] font-semibold text-white">Historique</p>
              {history.length === 0 ? <p className="text-[11px] text-gris-500">Aucune modification enregistrée.</p> : (
                <ul className="divide-y divide-white/[0.06]">
                  {history.map((h, i) => (
                    <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-2 text-[11px]">
                      <span className="text-gris-400">{FORMAT_ACTION[h.action] ?? h.action}</span>
                      <span className="text-gris-500">{formatDate(h.created_at, true)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </Card>
      )}

      <p className="flex items-center gap-2 text-[11px] text-gris-500"><Coins size={12} /> Les prix ne sont jamais saisis ici : ils viennent du coût fournisseur mesuré et de la règle de marge.</p>
    </div>
  );
}

const FORMAT_ACTION: Record<string, string> = { catalog_update: 'Mise à jour catalogue' };
