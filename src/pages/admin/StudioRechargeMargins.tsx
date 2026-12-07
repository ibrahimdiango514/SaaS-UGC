/**
 * Administration — marge du propriétaire sur chaque palier du levier de recharge.
 *
 * Cette information n'est JAMAIS montrée à l'acheteur : elle vit dans l'écran
 * d'administration. Le coût d'un crédit vient de la grille serveur (valeur du
 * crédit × (1 − marge cible)) : à 100 FCFA et 60 % de marge cible, le coût est
 * de 40 FCFA, soit 58 % de marge à 95 FCFA et 56 % à 90 FCFA.
 */
import { useCallback, useEffect, useState } from 'react';
import { Percent } from 'lucide-react';
import { Banner, Card, CardHeader, LoadingState } from '../../components/ui';
import { asAppError } from '../../lib/errors';
import { rpc } from '../../lib/api';
import { normalizeRechargeLadder, tierMargins, type TierMargin } from '../../lib/studioRecharge';

const XOF = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const formatXof = (value: number) => `${XOF.format(Math.round(value))} FCFA`;

interface GridResponse {
  credit_value_xof?: number | string | null;
  degressive_recharge?: unknown;
  target_margin_percent?: number | string | null;
}

export default function StudioRechargeMargins() {
  const [rows, setRows] = useState<TierMargin[]>([]);
  const [creditValue, setCreditValue] = useState<number | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setBusy(true); setError('');
    try {
      const grid = await rpc<GridResponse>('studio_credit_grid');
      const ladder = normalizeRechargeLadder(grid?.degressive_recharge);
      const value = Number(grid?.credit_value_xof);
      const target = Number(grid?.target_margin_percent);
      setCreditValue(Number.isFinite(value) && value > 0 ? value : null);
      setRows(tierMargins(ladder, value, Number.isFinite(target) ? target : 0));
    } catch (err) {
      setRows([]);
      setError(asAppError(err, 'La marge des paliers n’a pas pu être lue.').message);
    } finally { setBusy(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  return (
    <Card data-testid="studio-recharge-margins">
      <CardHeader
        title="Marge des paliers de recharge Studio"
        description="Réservé au propriétaire : coût d’un crédit = valeur du crédit × (1 − marge cible). Jamais affiché à l’acheteur."
      />
      <div className="p-5">
        {error && <Banner tone="danger" title="Marge non vérifiée">{error}</Banner>}
        {busy && rows.length === 0 && <LoadingState label="Lecture des paliers…" />}
        {!busy && rows.length === 0 && !error && (
          <p className="text-[12.5px] text-gris-400" data-testid="studio-recharge-margins-empty">
            Aucun barème dégressif publié : la marge par palier ne peut pas être calculée.
          </p>
        )}
        {rows.length > 0 && (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Tranche</th><th>Prix du crédit</th><th>Marge</th></tr></thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.min_credits}>
                      <td className="text-xs text-gris-300">
                        {row.max_credits === null
                          ? `${row.min_credits} crédits et plus`
                          : `${row.min_credits} à ${row.max_credits} crédits`}
                      </td>
                      <td>{formatXof(row.xof_per_credit)}</td>
                      <td className="font-semibold text-emerald-300" data-testid={`marge-palier-${row.min_credits}`}>
                        {row.margin_percent === null ? '—' : `${row.margin_percent} %`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 flex items-center gap-1.5 text-[10.5px] text-gris-600">
              <Percent size={10} /> Calculé sur la valeur d’un crédit{creditValue === null ? '' : ` (${formatXof(creditValue)})`} et la marge cible de la grille.
            </p>
          </>
        )}
      </div>
    </Card>
  );
}
