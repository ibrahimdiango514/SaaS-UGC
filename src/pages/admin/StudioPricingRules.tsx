/**
 * Administration — règle de tarification Studio.
 *
 * Marge cible, taux USD→FCFA, valeur du crédit et frais fixes. Aucun prix
 * n'est saisi à la main : la simulation appelle la même fonction SQL que le
 * devis réel, donc un chiffre affiché ici est le chiffre facturé.
 */
import { useCallback, useEffect, useState } from 'react';
import { Calculator, Coins, History, Save } from 'lucide-react';
import { Badge, Banner, Button, Card, CardHeader, ErrorState, Input, LoadingState } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { asAppError } from '../../lib/errors';
import { formatDate } from '../../lib/format';
import { adminPriceSimulation, adminPricing, adminPricingSet, type PriceSimulation } from '../../lib/api';

interface Form {
  margin: string; rate: string; credit: string; processing: string;
}

export default function StudioPricingRules() {
  const toast = useToast();
  const [form, setForm] = useState<Form>({ margin: '50', rate: '620', credit: '100', processing: '0' });
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [history, setHistory] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [costUsd, setCostUsd] = useState('0.65');
  const [simulation, setSimulation] = useState<PriceSimulation | null>(null);
  const [simulating, setSimulating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const data = await adminPricing();
      setForm({
        margin: String(Number(data.margin_target) * 100),
        rate: String(data.usd_to_xof),
        credit: String(data.credit_value_xof),
        processing: String(data.processing_cost_usd),
      });
      setUpdatedAt(data.updated_at);
      setHistory(data.history ?? []);
    } catch (e) { setError(asAppError(e).message); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const simulate = async () => {
    const cost = Number(costUsd);
    if (!Number.isFinite(cost) || cost < 0) { toast.warning('Entrez un coût fournisseur valide en USD.'); return; }
    setSimulating(true);
    try { setSimulation(await adminPriceSimulation(cost)); }
    catch (e) { toast.error(asAppError(e).message); }
    finally { setSimulating(false); }
  };

  const save = async () => {
    const margin = Number(form.margin);
    const rate = Number(form.rate);
    const credit = Number(form.credit);
    const processing = Number(form.processing);
    if (!Number.isFinite(margin) || margin < 0 || margin >= 100) { toast.warning('La marge doit être comprise entre 0 et 99 %.'); return; }
    if (!Number.isFinite(rate) || rate <= 0) { toast.warning('Le taux USD → FCFA doit être positif.'); return; }
    if (!Number.isFinite(credit) || credit <= 0) { toast.warning('La valeur du crédit doit être positive.'); return; }
    if (!Number.isFinite(processing) || processing < 0) { toast.warning('Les frais fixes doivent être positifs ou nuls.'); return; }
    setSaving(true);
    try {
      await adminPricingSet({ margin_target: margin / 100, usd_to_xof: rate, credit_value_xof: credit, processing_cost_usd: processing });
      toast.success('Règle de tarification enregistrée.');
      await load();
      setSimulation(null);
    } catch (e) { toast.error(asAppError(e).message); }
    finally { setSaving(false); }
  };

  if (loading) return <LoadingState label="Chargement de la tarification…" />;
  if (error) return <ErrorState message={error} onRetry={() => void load()} />;

  return (
    <div className="space-y-5">
      <Banner tone="info" title="Une seule formule pour tous les modèles">
        Majoration commerciale de 100 % sur le coût fournisseur réel : prix de vente HT = coût × 2 (marge cible 50 %).
        Formule générale : prix HT = coût ÷ (1 − marge cible). Crédits = plafond du prix ÷ valeur du crédit. Exemple : 500 FCFA de coût → 1 000 FCFA → 10 crédits.
        Le devis, le lancement et la facturation utilisent cette même règle.
      </Banner>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Paramètres de la règle" description={updatedAt ? `Dernière modification : ${formatDate(updatedAt, true)}` : undefined} />
          <div className="grid gap-3 px-5 pb-5 pt-4 sm:grid-cols-2">
            <div>
              <Input label="Marge cible sur le prix de vente (%)" type="number" min={0} max={99} step="0.1" value={form.margin}
                onChange={(e) => setForm((f) => ({ ...f, margin: e.target.value }))} />
              <p className="mt-1 text-[10.5px] text-gris-500">
                {(() => { const m = Number(form.margin); if (!Number.isFinite(m) || m < 0 || m >= 100) return 'Entrez une marge entre 0 et 99 %.';
                  const mult = 1 / (1 - m / 100); return `Soit une majoration de ${((mult - 1) * 100).toFixed(1)} % : prix = coût × ${mult.toFixed(2)}.`; })()}
              </p>
            </div>
            <Input label="Valeur d’un crédit (FCFA)" type="number" min="0.01" step="0.01" value={form.credit}
              onChange={(e) => setForm((f) => ({ ...f, credit: e.target.value }))} />
            <Input label="Taux USD → FCFA" type="number" min="0.01" step="0.01" value={form.rate}
              onChange={(e) => setForm((f) => ({ ...f, rate: e.target.value }))} />
            <Input label="Frais fixes par génération (USD)" type="number" min="0" step="0.000001" value={form.processing}
              onChange={(e) => setForm((f) => ({ ...f, processing: e.target.value }))} />
          </div>
          <div className="mt-3 flex items-center gap-2 px-5 pb-5">
            <Button loading={saving} onClick={() => void save()} icon={<Save size={14} />}>Enregistrer la règle</Button>
            <span className="text-[11px] text-gris-500">Chaque changement est historisé.</span>
          </div>
        </Card>

        <Card>
          <CardHeader title="Simulation officielle" description="Même fonction que le devis réel. Aucun montant n’est deviné ici." />
          <div className="flex flex-wrap items-end gap-2 px-5 pt-4">
            <Input label="Coût fournisseur (USD)" type="number" min="0" step="0.000001" value={costUsd}
              onChange={(e) => setCostUsd(e.target.value)} className="max-w-[200px]" />
            <Button variant="outline" loading={simulating} onClick={() => void simulate()} icon={<Calculator size={14} />}>Calculer</Button>
          </div>
          {simulation && (
            <div className="mt-4 grid gap-2 px-5 pb-5 text-[12.5px]">
              <Row label="Coût fournisseur" value={`${simulation.cost_usd} USD · ${simulation.cost_xof} FCFA`} />
              <Row label="Prix de vente HT" value={`${simulation.price_xof} FCFA`} />
              <Row label="Majoration appliquée" value={simulation.markup_percent === null || simulation.markup_percent === undefined ? '—' : `${simulation.markup_percent} %`} />
              <Row label="Crédits facturés" value={`${simulation.credits}`} />
              <Row label="Montant encaissé" value={`${simulation.charged_xof} FCFA`} />
              <Row label="Marge avant frais" value={simulation.margin_before_fees === null ? '—' : `${(simulation.margin_before_fees * 100).toFixed(1)} %`} />
              <div className="flex items-center gap-2 pt-1">
                <Badge tone="neutral">{simulation.pricing_version}</Badge>
                <span className="text-[11px] text-gris-500">Frais SasPay non confirmés : la marge nette n’est pas affichée.</span>
              </div>
            </div>
          )}
        </Card>
      </div>

      <Card>
        <CardHeader title="Historique des règles" description="20 dernières modifications." />
        <div className="px-5 pb-5 pt-4">
        {history.length === 0 ? <p className="text-[12px] text-gris-500">Aucun changement enregistré.</p> : (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Date</th><th>Marge</th><th>Taux</th><th>Crédit</th><th>Frais fixes</th></tr></thead>
            <tbody>{history.map((h, i) => (
              <tr key={i}>
                <td className="text-xs">{formatDate(String(h.changed_at), true)}</td>
                <td>{(Number(h.margin_target) * 100).toFixed(1)} %</td>
                <td>{String(h.usd_to_xof)}</td>
                <td>{String(h.credit_value_xof)} FCFA</td>
                <td>{String(h.processing_cost_usd)} USD</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <p className="mt-3 flex items-center gap-2 text-[11px] text-gris-500"><Coins size={12} /> Les packs de crédits (5 000 / 15 000 / 35 000 FCFA) ne sont pas modifiés par cet écran.</p>
        <p className="mt-1 flex items-center gap-2 text-[11px] text-gris-500"><History size={12} /> Une modification de règle ne change pas les achats déjà effectués.</p>
        </div>
      </Card>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-white/[0.05] pb-1">
      <span className="text-gris-500">{label}</span>
      <span className="font-medium text-white">{value}</span>
    </div>
  );
}
