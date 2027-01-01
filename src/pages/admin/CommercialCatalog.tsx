/**
 * Administration — catalogue commercial SORAHNEX.
 *
 * Deux niveaux distincts : l'inventaire fournisseur (privé, jamais exposé au
 * client) et le catalogue commercial (sélection, niveau, visibilité).
 *
 * La publication exige l'accès API, une intégration technique complète
 * (endpoint, schéma, protocole), un tarif fournisseur et un devis estimate-cost
 * configurés, AINSI qu'une vérification réelle réussie (`verified_at` + hash).
 * Un modèle non vérifié reste bloqué : il peut être listé « bientôt », jamais
 * publié pour la génération.
 */
import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Coins, EyeOff, FileClock, RefreshCw, Search, ShieldAlert, Sparkles, Star } from 'lucide-react';
import { AutoTextarea, Badge, Banner, Button, Card, CardHeader, EmptyState, ErrorState, LoadingState, Select, Input } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { asAppError } from '../../lib/errors';
import { formatDate } from '../../lib/format';
import {
  adminCatalogAutoselect, adminCatalogBulk, adminCatalogHistory, adminCatalogList, adminCatalogSave,
  adminRefreshCatalog, adminRefreshDetails, adminRefreshIntegrations, adminRefreshRuntime,
  type AdminCatalogItem, type AdminCatalogResponse, type AdminDeclaredCapabilities, type AvailabilityState,
} from '../../lib/api';

const VISIBILITY: Record<AdminCatalogItem['visibility'], { label: string; tone: 'success' | 'warning' | 'neutral' | 'danger' | 'info' }> = {
  draft: { label: 'Non sélectionné', tone: 'neutral' },
  listed: { label: 'Listé · bientôt', tone: 'warning' },
  published: { label: 'Publié · génération', tone: 'success' },
  hidden: { label: 'Masqué', tone: 'danger' },
};

const STATE_LABEL: Record<AvailabilityState, { label: string; tone: 'success' | 'warning' | 'neutral' | 'danger' | 'info' }> = {
  discovered: { label: 'Découvert', tone: 'neutral' },
  available: { label: 'Accessible', tone: 'info' },
  configured: { label: 'Configuré', tone: 'info' },
  priced: { label: 'Tarifé', tone: 'success' },
  published: { label: 'Publié', tone: 'success' },
  unavailable: { label: 'Indisponible', tone: 'danger' },
  pricing_unavailable: { label: 'Non tarifable', tone: 'warning' },
  configuration_error: { label: 'Erreur de configuration', tone: 'danger' },
};

const TIER_LABEL: Record<string, string> = { economy: 'Économique', standard: 'Standard', premium: 'Premium' };

const BLOCKER_LABEL: Record<string, string> = {
  RESPONSE_CONTRACT_UNSUPPORTED: 'contrat de sortie non déclaré par le fournisseur',
  OUTPUT_FORMAT_UNSUPPORTED: 'format de sortie non déclaré',
  OPENAPI_OPERATION_UNCONFIRMED: 'opération OpenAPI non confirmée',
  SCHEMA_UNSUPPORTED: 'schéma non supporté',
  UPLOAD_FORMAT_UNSUPPORTED: 'format de téléversement non supporté',
  EXTERNAL_ACTION_REQUIRED: 'action externe de publication (compte lié requis)',
  PROVIDER_ACCOUNT_LINK_MISSING: 'compte fournisseur non lié',
};
const TRANSVERSE_BLOCKERS = new Set(['REAL_TEST_PENDING', 'CONSTRAINT_REVIEW_REQUIRED']);

/** Statut précis exhibé à l'administrateur : jamais « opérationnel » sans validation réelle. */
function preciseStatus(m: AdminCatalogItem): { label: string; tone: 'success' | 'info' | 'danger'; detail?: string } {
  if (m.operational) return { label: 'Opérationnel', tone: 'success', detail: m.generation_tested ? 'Génération de validation réussie' : undefined };
  const ready = m.ready_runtime ?? (m.integration_prepared && m.api_available && m.technical_available && m.pricing_available && m.configured);
  if (ready) return { label: 'Prêt techniquement · validation réelle en attente', tone: 'info' };
  const motifs = (m.integration_blockers ?? []).filter((b) => !TRANSVERSE_BLOCKERS.has(b));
  const principal = motifs[0] ? (BLOCKER_LABEL[motifs[0]] ?? motifs[0]) : (m.integration_status === 'blocked' ? 'intégration bloquée' : 'préparation incomplète');
  return { label: 'Bloqué', tone: 'danger', detail: `Motif principal : ${principal}${motifs.length > 1 ? ` (+${motifs.length - 1} autre(s))` : ''}` };
}

function creditsLabel(m: AdminCatalogItem): string {
  if (m.billing === 'free') return 'Gratuit';
  if (!m.priced) return 'Non tarifé';
  if (m.billing === 'metered') {
    const parts: string[] = [];
    if (m.credits != null) parts.push(`dès ${m.credits} cr.`);
    if (m.credits_from != null && m.credits_from !== m.credits) parts.push(`plafond ${m.credits_from} cr.`);
    return parts.length ? parts.join(' · ') : 'Devis selon paramètres';
  }
  const v = m.credits_from ?? m.credits;
  return v != null ? `${v} cr.` : '—';
}

function capacityLines(c: AdminDeclaredCapabilities | null | undefined): string[] {
  if (!c) return ['Capacités non résolues (fiche illisible)'];
  const inputs = [c.image_input ? 'Image' : '', c.video_input ? 'Vidéo' : '', c.audio_input ? 'Audio' : '', c.text_input ? 'Texte' : ''].filter(Boolean);
  const lines: string[] = [`Entrées déclarées : ${inputs.length ? inputs.join(', ') : 'aucun média/texte typé'}`];
  if (c.durations && c.durations.length) {
    const min = Math.min(...c.durations), max = Math.max(...c.durations);
    lines.push(`Durées déclarées : ${c.durations.length <= 8 ? c.durations.join(', ') : `${min}–${max}`} s`);
  }
  if (c.resolutions && c.resolutions.length) {
    lines.push(`Résolutions déclarées : ${c.resolutions.length <= 4 ? c.resolutions.join(', ') : `${c.resolutions.slice(0, 3).join(', ')}… (+${c.resolutions.length - 3})`}`);
  }
  lines.push(`Paramètres déclarés : ${c.parameters}${c.required_parameters.length ? ` (requis : ${c.required_parameters.join(', ')})` : ''}`);
  return lines;
}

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
    if (draft.visibility === 'published' && !editing.verified) {
      toast.error('Modèle non vérifié : la publication pour la génération est impossible. Choisissez « Listé · bientôt » ou « Non sélectionné ».');
      return;
    }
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

  const bulk = async (target: 'listed' | 'published' | 'hidden' | 'draft') => {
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

  const refresh = async (kind: 'catalog' | 'details' | 'integrations' | 'runtime' | 'autoselect') => {
    setBusy(kind);
    try {
      if (kind === 'catalog') {
        const r = await adminRefreshCatalog();
        toast.success(`Catalogue fournisseur actualisé : ${r.total ?? 0} modèle(s), +${r.added ?? 0}, ~${r.changed ?? 0}, -${r.missing ?? 0}.`);
      } else if (kind === 'details') {
        const r = await adminRefreshDetails(30);
        toast.success(`Fiches et tarifs : ${r.saved ?? 0}/${r.attempted ?? 0} enregistrée(s).`);
      } else if (kind === 'integrations') {
        const r = await adminRefreshIntegrations('', 500);
        toast.success(`Intégrations analysées : ${r.assessed ?? 0}, prêtes : ${r.prepared ?? 0}, erreurs : ${r.failed ?? 0}.`);
      } else if (kind === 'runtime') {
        const r = await adminRefreshRuntime(500);
        toast.success(`Runtime préparé : ${r.configured ?? 0} configuré(s), ${r.enabled ?? 0} activé(s), ${r.capabilities?.capabilities ?? 0} capacité(s) Extend.`);
      } else {
        const r = await adminCatalogAutoselect(16, true);
        toast.success(`Sélection : ${r.selected ?? 0} modèle(s), publiés vérifiés : ${r.published ?? 0}, total publié ${r.total_published ?? 0}. Les modèles non vérifiés restent listés « bientôt ».`);
      }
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
  const unverifiedSelected = (data?.items ?? []).filter((m) => selected.includes(m.provider_model_id) && !m.verified);

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-line bg-white/[0.03] p-3"><p className="text-[11px] text-gris-500">Inventaire fournisseur</p><p className="mt-1 text-xl font-bold text-white">{counts?.total ?? 0}</p></div>
        <div className="rounded-xl border border-line bg-white/[0.03] p-3"><p className="text-[11px] text-gris-500">Tarif + technique prêts</p><p className="mt-1 text-xl font-bold text-white">{counts?.priced ?? 0}</p></div>
        <div className="rounded-xl border border-line bg-white/[0.03] p-3"><p className="text-[11px] text-gris-500">Publiés (génération ouverte)</p><p className="mt-1 text-xl font-bold text-emerald-200">{counts?.operational ?? 0}</p></div>
        <div className="rounded-xl border border-line bg-white/[0.03] p-3"><p className="text-[11px] text-gris-500">Non tarifables</p><p className="mt-1 text-xl font-bold text-amber-200">{counts?.pricing_unavailable ?? 0}</p></div>
      </div>

      {data?.category_counts && data.category_counts.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {data.category_counts.map((c) => (
            <button key={c.category_key} type="button" onClick={() => setCategory(category === c.category_key ? '' : c.category_key)}
              className={`rounded-lg border px-2.5 py-1.5 text-left text-[11px] ${category === c.category_key ? 'border-brand-400/60 bg-brand-400/10 text-white' : 'border-line bg-white/[0.03] text-gris-300'} ${c.open ? '' : 'opacity-50'}`}>
              <span className="font-medium">{c.label}</span>{!c.open && <span className="text-gris-500"> · fermée</span>}
              <span className="block text-gris-400">{c.ready_runtime}/{c.total} prêts techniquement{c.operational > 0 ? ` · ${c.operational} opérationnel(s)` : ''}</span>
            </button>
          ))}
        </div>
      )}

      <Banner tone="info" title="Publication réservée aux modèles réellement vérifiés">
        Accès API ({counts?.total ?? 0} inventoriés) · technique ({counts?.technical_ready ?? 0} prêts) · tarif fournisseur + devis ({counts?.pricing_available ?? 0} prêts) ·
        vérifiés ({counts?.generation_tested ?? 0} testés avec succès). Un modèle non vérifié reste bloqué : il peut être listé « bientôt », mais jamais publié pour la génération. Les {counts?.total ?? 0} modèles fournisseur restent privés ; seul le catalogue publié est visible des clients.
      </Banner>

      <Card>
        <CardHeader title="Catalogue commercial" description="Sélection, catégorie, niveau et visibilité de chaque modèle."
          action={<Button size="sm" variant="ghost" onClick={() => void load()} icon={<RefreshCw size={13} />}>Actualiser</Button>} />
        <div className="space-y-3 px-5 pb-5 pt-4">
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
          <Button size="sm" variant="outline" loading={busy === 'catalog'} disabled={busy !== null} onClick={() => void refresh('catalog')} icon={<RefreshCw size={12} />}>Catalogue MuAPI</Button>
          <Button size="sm" variant="outline" loading={busy === 'details'} disabled={busy !== null} onClick={() => void refresh('details')} icon={<RefreshCw size={12} />}>Fiches & tarifs</Button>
          <Button size="sm" variant="outline" loading={busy === 'integrations'} disabled={busy !== null} onClick={() => void refresh('integrations')} icon={<RefreshCw size={12} />}>Intégrations</Button>
          <Button size="sm" variant="outline" loading={busy === 'runtime'} disabled={busy !== null} onClick={() => void refresh('runtime')} icon={<RefreshCw size={12} />}>Runtime & Extend</Button>
          <Button size="sm" loading={busy === 'autoselect'} disabled={busy !== null} onClick={() => void refresh('autoselect')} icon={<Sparkles size={12} />}>Sélectionner (vérifiés publiés)</Button>
        </div>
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
            <option value="listed">Listé · bientôt</option>
            <option value="published">Publié · génération</option>
            <option value="hidden">Masqué</option>
          </Select>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2">
          <span className="text-[11px] text-gris-400">{selected.length} sélectionné(s)</span>
          {unverifiedSelected.length > 0 && (
            <span className="text-[11px] text-amber-200">
              {unverifiedSelected.length} sélectionné(s) non vérifié(s) : publication impossible.
            </span>
          )}
          <Button size="sm" variant="outline" disabled={!selected.length || unverifiedSelected.length > 0 || busy !== null} loading={busy === 'bulk-published'}
            onClick={() => void bulk('published')} icon={<CheckCircle2 size={12} />}>Publier (génération)</Button>
          <Button size="sm" variant="outline" disabled={!selected.length || busy !== null} loading={busy === 'bulk-listed'}
            onClick={() => void bulk('listed')} icon={<Star size={12} />}>Lister (bientôt)</Button>
          <Button size="sm" variant="ghost" disabled={!selected.length || busy !== null} loading={busy === 'bulk-hidden'}
            onClick={() => void bulk('hidden')} icon={<EyeOff size={12} />}>Masquer</Button>
          <Button size="sm" variant="ghost" disabled={!selected.length || busy !== null} loading={busy === 'bulk-draft'}
            onClick={() => void bulk('draft')}>Retirer</Button>
          {selected.length > 0 && <button type="button" className="text-[11px] text-gris-500 hover:text-white" onClick={() => setSelected([])}>tout désélectionner</button>}
        </div>

        {!data || data.items.length === 0 ? (
          <EmptyState icon={<Search size={22} />} title="Aucun modèle ne correspond" description="Modifiez les filtres ou actualisez le catalogue fournisseur." />
        ) : (
          <div className="table-wrap"><table className="table">
            <thead><tr><th></th><th>Modèle</th><th>Catégorie</th><th>Statut précis</th><th>Capacités déclarées</th><th>Crédits estimés</th><th>Visibilité</th><th>Actions</th></tr></thead>
            <tbody>{data.items.map((m) => {
              const status = preciseStatus(m);
              return (
              <tr key={m.provider_model_id}>
                <td><input type="checkbox" className="accent-brand-400" checked={selected.includes(m.provider_model_id)}
                  onChange={(e) => setSelected((s) => e.target.checked ? [...s, m.provider_model_id] : s.filter((x) => x !== m.provider_model_id))} /></td>
                <td><p className="font-medium text-white">{m.display_name}</p><p className="font-mono text-[10.5px] text-gris-500">{m.provider_model_id}</p>
                  <p className="text-[11px] text-gris-400">{m.provider_name ?? 'MuAPI'} · {m.provider_category}</p>
                  <p className="text-[11px] text-gris-500">{TIER_LABEL[m.tier] ?? m.tier} · sortie {m.output_kind ?? 'non déclarée'}</p></td>
                <td className="text-xs">{data.categories.find((c) => c.category_key === m.category_key)?.label ?? m.category_key}</td>
                <td><Badge tone={status.tone}>{status.label}</Badge>
                  {status.detail && <p className="mt-1 text-[11px] text-gris-400">{status.detail}</p>}
                  <div className="mt-1 flex flex-wrap gap-1">
                    <Badge tone={m.api_available ? 'success' : 'danger'}>API</Badge>
                    <Badge tone={m.technical_available ? 'success' : 'warning'}>Technique</Badge>
                    <Badge tone={m.pricing_available ? 'success' : 'warning'}>Tarif</Badge>
                    <Badge tone={m.verified ? 'success' : 'danger'}>{m.verified ? 'Vérifié' : 'Non vérifié'}</Badge>
                    {m.generation_tested && <Badge tone="info">Test réel OK</Badge>}
                    {m.extendable && <Badge tone="info">Extend</Badge>}
                  </div></td>
                <td><div className="space-y-0.5">{capacityLines(m.capabilities).map((l, i) => <p key={i} className="whitespace-nowrap text-[11px] text-gris-300">{l}</p>)}</div></td>
                <td className="whitespace-nowrap text-xs">{creditsLabel(m)}
                  {m.billing === 'metered' && m.priced && <p className="text-[10.5px] text-gris-500">Devis exact calculé serveur selon paramètres</p>}</td>
                <td><Badge tone={VISIBILITY[m.visibility].tone}>{VISIBILITY[m.visibility].label}</Badge></td>
                <td><div className="flex gap-1">
                  <Button size="sm" variant="outline" onClick={() => openEditor(m)}>Modifier</Button>
                  <Button size="sm" variant="ghost" onClick={() => void showHistory(m)} icon={<FileClock size={12} />}>Historique</Button>
                </div></td>
              </tr>
            );
            })}</tbody>
          </table></div>
        )}

        <p className="mt-3 flex items-start gap-2 text-[11px] text-gris-500">
          <ShieldAlert size={12} className="mt-0.5 shrink-0 text-amber-300" />
          La publication exige l’accès API, l’endpoint, le schéma, le protocole, le tarif fournisseur, le devis estimate-cost et une vérification réelle réussie (hash de spécification valide). Sans vérification, le modèle ne peut être que listé « bientôt » ou masqué.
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
              <option value="listed">Listé · bientôt</option>
              <option value="published" disabled={!editing.verified}>Publié · génération{editing.verified ? '' : ' (vérification requise)'}</option>
              <option value="hidden">Masqué</option>
            </Select>
            <Input label="Ordre d’affichage" type="number" min={0} max={10000} value={draft.sort_order}
              onChange={(e) => setDraft((d) => ({ ...d, sort_order: Number(e.target.value) }))} />
            <Input label="Nom commercial (facultatif)" value={draft.commercial_name}
              onChange={(e) => setDraft((d) => ({ ...d, commercial_name: e.target.value }))} placeholder={editing.display_name} />
            <label className="field sm:col-span-2"><span className="field-label">Description commerciale</span>
              <AutoTextarea className="input min-h-32" minRows={4} value={draft.description} onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))} /></label>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 px-5">
            <Button loading={busy === 'save'} onClick={() => void save()} icon={<CheckCircle2 size={14} />}>Enregistrer</Button>
            {!editing.verified && (
              <span className="text-[11px] text-amber-200">
                Modèle non vérifié : la publication pour la génération est bloquée.
              </span>
            )}
            <span className="text-[11px] text-gris-500">
              Coût maximum fournisseur : {editing.max_cost_usd === null ? 'inconnu' : `${editing.max_cost_usd} USD`} · marge cible {(Number(editing.margin_target) * 100).toFixed(0)} % ·
              crédits estimés : {creditsLabel(editing)} · statut précis : {preciseStatus(editing).label} ·
              intégration : {editing.integration_status ?? 'non évaluée'} ·
              état catalogue : {STATE_LABEL[(editing.availability_state ?? 'discovered') as AvailabilityState]?.label ?? editing.availability_state}
              {editing.integration_blockers && editing.integration_blockers.length > 0 && (
                <span className="block">Blocages d'intégration : {editing.integration_blockers.join(' · ')}</span>
              )}
              <span className="block">Capacités déclarées : {capacityLines(editing.capabilities).join(' · ')}</span>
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

      <p className="flex items-center gap-2 text-[11px] text-gris-500"><Coins size={12} /> Les prix ne sont jamais saisis ici : ils viennent du coût fournisseur mesuré, de la majoration et de la valeur du crédit.</p>
    </div>
  );
}

const FORMAT_ACTION: Record<string, string> = {
  catalog_update: 'Mise à jour catalogue',
  catalog_publish: 'Publication',
  catalog_bulk_update: 'Mise à jour par lot',
  catalog_bulk_publish: 'Publication par lot',
  autoselect_publish: 'Sélection et publication automatiques',
  autoselect_list: 'Sélection automatique (bientôt)',
};
