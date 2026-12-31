import { useCallback, useEffect, useState } from 'react';
import { Coins, Plus, RefreshCw, Star, Trash2 } from 'lucide-react';
import { Badge, Banner, Button, Card, CardHeader, EmptyState, Input, LoadingState } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { asAppError } from '../../lib/errors';
import { formatMoney } from '../../lib/format';
import { adminListSettings, adminSetCreditPacks, type CreditPackInput } from '../../lib/api';
import { AideFonction } from '../../components/HelpHint';

/**
 * Administration des packs de crédits Studio.
 *
 * Lit la configuration tarifaire réelle (`studio_pricing_config`) et envoie
 * uniquement le tableau des packs à la RPC validée
 * `reelora_admin_set_credit_packs` : le serveur recalcule les crédits
 * (prix ÷ valeur du crédit, sans rabais), refuse la suppression d'un pack
 * existant et journalise avant/après. La marge et le taux restent réglés
 * dans « Tarification & marges ».
 */
interface PackRow extends CreditPackInput {
  isNew: boolean;
}

function friendlyError(error: unknown): string {
  const message = asAppError(error).message;
  const known: Array<[string, string]> = [
    ['pack_price_not_multiple_of_credit_value', 'Le prix doit être un multiple exact de la valeur du crédit (aucun rabais n’est appliqué).'],
    ['existing_pack_removal_forbidden', 'Un pack existant ne peut pas être supprimé (les achats le référencent).'],
    ['duplicate_pack_key', 'Deux packs portent la même clé.'],
    ['multiple_recommended_packs', 'Un seul pack peut être recommandé.'],
    ['invalid_pack', 'Un pack est invalide : vérifiez clé, libellé et prix.'],
    ['studio_pricing_not_configured', 'La configuration tarifaire Studio est absente.'],
  ];
  for (const [code, label] of known) if (message.includes(code)) return label;
  return message;
}

export function CreditPacksManager() {
  const toast = useToast();
  const [rows, setRows] = useState<PackRow[]>([]);
  const [creditValue, setCreditValue] = useState(100);
  const [original, setOriginal] = useState<CreditPackInput[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const settings = await adminListSettings();
      const raw = settings.find((s) => s.setting_key === 'studio_pricing_config')?.setting_value as
        | { packs?: Array<{ pack_key?: string; label?: string; price_xof?: number; recommended?: boolean }>; credit_value_xof?: number }
        | undefined;
      const packs = (raw?.packs ?? []).filter((p) => typeof p.pack_key === 'string' && typeof p.price_xof === 'number');
      setCreditValue(Number(raw?.credit_value_xof) > 0 ? Number(raw?.credit_value_xof) : 100);
      setRows(packs.map((p) => ({
        pack_key: String(p.pack_key), label: String(p.label ?? p.pack_key),
        price_xof: Number(p.price_xof), recommended: p.recommended === true, isNew: false,
      })));
      setOriginal(packs.map((p) => ({
        pack_key: String(p.pack_key), label: String(p.label ?? p.pack_key),
        price_xof: Number(p.price_xof), recommended: p.recommended === true,
      })));
    } catch (err) { setError(friendlyError(err)); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const creditsFor = (priceXof: number) => (creditValue > 0 ? priceXof / creditValue : 0);
  const dirty = JSON.stringify(rows.map(({ isNew: _isNew, ...rest }) => rest)) !== JSON.stringify(original);

  const updateRow = (index: number, patch: Partial<PackRow>) =>
    setRows((list) => list.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  const addRow = () => {
    if (rows.length >= 8) { toast.warning('Huit packs maximum.'); return; }
    setRows((list) => [...list, { pack_key: '', label: '', price_xof: 10000, recommended: false, isNew: true }]);
  };

  const removeRow = (index: number) => {
    const row = rows[index];
    if (!row.isNew) { toast.warning('Un pack existant ne peut pas être supprimé depuis cet écran (les achats le référencent).'); return; }
    setRows((list) => list.filter((_, i) => i !== index));
  };

  const toggleRecommended = (index: number) =>
    setRows((list) => list.map((row, i) => ({ ...row, recommended: i === index ? !row.recommended : false })));

  const onSave = async () => {
    for (const row of rows) {
      if (!/^[a-z][a-z0-9_]{1,39}$/.test(row.pack_key.trim())) { toast.warning(`Clé invalide pour « ${row.label || 'nouveau pack'} » : minuscules, chiffres et tirets bas. Une clé existante ne peut pas être changée.`); return; }
      if (!row.label.trim()) { toast.warning('Chaque pack doit avoir un libellé.'); return; }
      if (!Number.isInteger(row.price_xof) || row.price_xof <= 0) { toast.warning(`Prix invalide pour « ${row.label} » : entier positif en FCFA.`); return; }
      if (row.price_xof % creditValue !== 0) { toast.warning(`« ${row.label} » : le prix doit être un multiple de ${creditValue} FCFA (valeur du crédit, sans rabais).`); return; }
    }
    const summary = rows.map((row) => {
      const before = original.find((p) => p.pack_key === row.pack_key);
      if (!before) return `Nouveau pack ${row.label} : ${formatMoney(row.price_xof * 100, 'XOF')} → ${creditsFor(row.price_xof)} crédits`;
      if (before.price_xof !== row.price_xof) return `${row.label} : ${formatMoney(before.price_xof * 100, 'XOF')} → ${formatMoney(row.price_xof * 100, 'XOF')} (${creditsFor(row.price_xof)} crédits)`;
      return null;
    }).filter(Boolean).join('\n');
    if (!window.confirm(`Enregistrer les packs de crédits Studio ?\n\n${summary || 'Aucun changement de prix.'}\n\nLes crédits sont recalculés côté serveur (prix ÷ ${creditValue} FCFA). La grille publique et l’achat utilisent la même configuration.`)) return;

    setBusy(true);
    try {
      await adminSetCreditPacks(rows.map(({ pack_key, label, price_xof, recommended }) => ({
        pack_key: pack_key.trim(), label: label.trim(), price_xof, recommended,
      })));
      toast.success('Packs de crédits enregistrés.');
      await load();
    } catch (err) { toast.error(friendlyError(err)); }
    finally { setBusy(false); }
  };

  if (loading && rows.length === 0) return <LoadingState label="Chargement des packs de crédits…" />;

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title="Packs de crédits Studio"
          description={`Grille publique des packs (valeur du crédit : ${creditValue} FCFA, sans rabais). Les crédits de chaque pack sont recalculés côté serveur à l’enregistrement.`}
          action={(
            <div className="flex items-center gap-2">
              <Button size="sm" variant="ghost" icon={<RefreshCw size={13} />} loading={loading} onClick={() => void load()}>Actualiser</Button>
              <Button size="sm" icon={<Plus size={14} />} onClick={addRow}>Nouveau pack</Button>
            </div>
          )}
        />
        {error && <div className="px-5 pb-3"><Banner tone="danger" title="Packs indisponibles">{error}<div className="mt-3"><Button size="sm" variant="outline" onClick={() => void load()}>Réessayer</Button></div></Banner></div>}
        {!error && rows.length === 0 && (
          <EmptyState icon={<Coins size={22} />} title="Aucun pack configuré" description="Ajoutez un premier pack pour alimenter la grille publique." />
        )}
        {rows.length > 0 && (
          <div className="space-y-3 p-5">
            {rows.map((row, index) => (
              <div key={`${row.pack_key}-${index}`} className="grid items-end gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4 sm:grid-cols-[1fr_150px_170px_auto] md:grid-cols-[1fr_160px_180px_150px_auto]">
                <Input
                  label="Libellé affiché"
                  value={row.label}
                  onChange={(e) => updateRow(index, { label: e.target.value })}
                  placeholder="Créateur"
                />
                <Input
                  label="Prix (FCFA)"
                  type="number"
                  min="1"
                  step={String(creditValue)}
                  value={String(row.price_xof)}
                  onChange={(e) => updateRow(index, { price_xof: Number(e.target.value) })}
                />
                <div>
                  <p className="field-label">Crédits (calcul serveur)</p>
                  <p className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-white">
                    <Coins size={14} className="text-amber-300" aria-hidden="true" />
                    {Number.isFinite(creditsFor(row.price_xof)) ? creditsFor(row.price_xof) : '—'} crédits
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => toggleRecommended(index)}
                  aria-pressed={row.recommended}
                  className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition ${row.recommended ? 'border-amber-300/40 bg-amber-400/10 text-amber-100' : 'border-white/[0.09] text-gris-400 hover:text-white'}`}
                >
                  <Star size={13} aria-hidden="true" /> {row.recommended ? 'Recommandé' : 'Recommander'}
                </button>
                <div className="flex items-center gap-2">
                  {row.isNew ? (
                    <Button size="sm" variant="ghost" icon={<Trash2 size={13} />} onClick={() => removeRow(index)} aria-label={`Retirer le nouveau pack ${row.label || index + 1}`}>Retirer</Button>
                  ) : (
                    <span title="Clé stable : les achats la référencent"><Badge tone="neutral">{row.pack_key}</Badge></span>
                  )}
                </div>
                {row.isNew && (
                  <div className="sm:col-span-4 md:col-span-5">
                    <Input
                      label="Clé du nouveau pack (immuable ensuite)"
                      value={row.pack_key}
                      onChange={(e) => updateRow(index, { pack_key: e.target.value.toLowerCase() })}
                      placeholder="business_plus"
                    />
                  </div>
                )}
              </div>
            ))}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button onClick={() => void onSave()} disabled={!dirty || busy} loading={busy} icon={<Coins size={15} />}>
                Enregistrer les packs
              </Button>
              <span className="text-[11px] text-gris-500">Confirmation avec le détail des changements avant écriture. Journalisation serveur (avant/après).</span>
            </div>
          </div>
        )}
        <div className="border-t border-white/[0.06] p-5">
          <AideFonction
            utilite="Régler la grille des packs vendus sur la page Crédits de Studio : libellé, prix en FCFA et pack recommandé."
            probleme="Sans cet écran, changer un prix de pack demandait une modification de code, avec un risque de divergence entre la grille affichée et le prix réellement facturé."
            usage="Ajustez les prix (multiples de la valeur du crédit), choisissez le pack recommandé, puis enregistrez : les crédits sont recalculés par le serveur et la confirmation résume chaque changement. La marge cible et le taux de change se règlent dans « Tarification & marges »."
            limites="Un pack existant ne peut pas être supprimé ni renommé par sa clé (les achats et l’historique la référencent) ; seul un nouveau pack pas encore enregistré peut être retiré de la liste."
          />
        </div>
      </Card>
    </div>
  );
}
