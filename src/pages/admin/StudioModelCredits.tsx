import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Coins, RefreshCw } from 'lucide-react';

import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, Input, LoadingState } from '../../components/ui';
import { asAppError } from '../../lib/errors';
import { formatDate } from '../../lib/format';
import {
  getStudioAdminModelCredits, setStudioAdminModelCredits,
  type StudioAdminModelCredit, type StudioAdminModelCreditsPage,
} from '../../lib/api';

const USD = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 6 });

function priceLabel(model: StudioAdminModelCredit): string {
  if (!model.price_published || model.cost_usd === null || model.cost_usd === undefined) return 'Prix non publié';
  return `${USD.format(model.cost_usd)} USD`;
}

/**
 * Crédits par génération, modèle par modèle (espace administrateur).
 *
 * - Un modèle sans prix publié reste « Prix non publié » et n'a aucun crédit :
 *   la saisie est refusée tant qu'aucun montant n'est publié.
 * - Chaque modification est enregistrée avec sa date et son auteur, relus depuis
 *   le journal serveur (aucune valeur n'est écrite par le navigateur seul).
 */
export function StudioModelCredits() {
  const [page, setPage] = useState<StudioAdminModelCreditsPage | null>(null);
  const [queryInput, setQueryInput] = useState('');
  const [query, setQuery] = useState('');
  const [history, setHistory] = useState<string[]>(['']);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<{ model: StudioAdminModelCredit; credits: string; note: string } | null>(null);
  const after = history[history.length - 1];

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setPage(await getStudioAdminModelCredits({ query, after })); }
    catch (err) { setError(asAppError(err).message); }
    finally { setLoading(false); }
  }, [query, after]);

  useEffect(() => { void load(); }, [load]);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!draft) return;
    const credits = Number(draft.credits);
    if (!Number.isInteger(credits) || credits < 1 || credits > 1000000) {
      setMessage('Indiquez un nombre entier de crédits entre 1 et 1 000 000.');
      return;
    }
    setBusy(true); setMessage('');
    try {
      const result = await setStudioAdminModelCredits(draft.model.provider_model_id, credits, draft.note);
      setMessage(
        `Crédits enregistrés : ${result.previous_credits ?? '—'} → ${result.credits} · `
        + `${formatDate(result.changed_at, true)} · ${result.actor_email ?? 'auteur non renseigné'}.`,
      );
      setDraft(null);
      await load();
    } catch (err) {
      setMessage(asAppError(err).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title="Crédits par génération (par modèle)"
        description="Prix publié ou « Prix non publié », crédits enregistrés et dernière modification avec sa date et son auteur."
        action={<Button size="sm" variant="outline" loading={loading} icon={<RefreshCw size={13} />} onClick={() => void load()}>Relire</Button>}
      />
      <div className="space-y-4 p-5 pt-0 text-sm text-gris-300">
        <form className="flex flex-wrap gap-2" onSubmit={(event) => {
          event.preventDefault(); setHistory(['']); setDraft(null); setQuery(queryInput.trim());
        }}>
          <label className="sr-only" htmlFor="studio-model-credits-query">Rechercher un modèle</label>
          <input
            id="studio-model-credits-query"
            className="studio-input min-w-48 flex-1"
            value={queryInput}
            maxLength={200}
            placeholder="Nom, identifiant ou catégorie"
            onChange={(event) => setQueryInput(event.target.value)}
          />
          <Button type="submit" size="sm" variant="outline">Rechercher</Button>
        </form>

        {loading && <LoadingState label="Lecture des crédits par modèle…" />}
        {error && <ErrorState message={error} onRetry={() => void load()} />}
        {!loading && !error && page && page.items.length === 0 && (
          <EmptyState icon={<Coins size={22} />} title="Aucun modèle" description="Aucun modèle ne correspond à cette recherche." />
        )}

        {!loading && !error && page && page.items.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead><tr>
                <th>Modèle / identifiant</th><th>Prix fournisseur</th><th>Crédits</th>
                <th>Dernière modification</th><th>Action</th>
              </tr></thead>
              <tbody>
                {page.items.map((model) => (
                  <tr key={model.provider_model_id}>
                    <td>
                      <p className="font-medium text-white">{model.display_name}</p>
                      <p className="font-mono text-[11px] text-gris-500">{model.provider_model_id}</p>
                      <p className="text-[11px] text-gris-500">{model.category}</p>
                    </td>
                    <td>
                      {model.price_published
                        ? priceLabel(model)
                        : <Badge tone="warning">Prix non publié</Badge>}
                    </td>
                    <td>
                      {model.credits === null || model.credits === undefined
                        ? <span className="text-gris-500">Aucun crédit</span>
                        : <span className="font-semibold text-brand-200">{model.credits} crédits</span>}
                    </td>
                    <td className="text-xs">
                      {model.last_change
                        ? <>
                          <p>{formatDate(model.last_change.at, true)}</p>
                          <p className="text-gris-500">{model.last_change.actor_email ?? 'auteur non renseigné'}</p>
                        </>
                        : <span className="text-gris-500">Jamais modifié</span>}
                    </td>
                    <td>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!model.price_published}
                        title={model.price_published ? undefined : 'Prix non publié : aucun crédit tant qu’aucun montant n’est saisi.'}
                        onClick={() => {
                          setMessage('');
                          setDraft({ model, credits: String(model.credits ?? 1), note: '' });
                        }}
                      >
                        Modifier
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {page && (
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={history.length === 1}
              onClick={() => { setHistory((rows) => rows.slice(0, -1)); setDraft(null); }}>
              Page précédente
            </Button>
            <Button size="sm" variant="outline" disabled={!page.next_cursor}
              onClick={() => { if (page.next_cursor) { setHistory((rows) => [...rows, page.next_cursor!]); setDraft(null); } }}>
              Page suivante
            </Button>
          </div>
        )}

        {draft && (
          <form
            className="space-y-3 rounded-xl border border-brand-400/25 bg-brand-400/[0.04] p-4"
            aria-label="Modifier les crédits d’un modèle"
            onSubmit={(event) => void save(event)}
          >
            <p className="text-sm font-semibold text-white">
              {draft.model.display_name} · <code>{draft.model.provider_model_id}</code>
            </p>
            <p className="text-xs text-gris-400">
              Prix publié : {priceLabel(draft.model)}. Crédits actuels : {draft.model.credits ?? 'aucun'}.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Crédits par génération"
                type="number"
                min={1}
                max={1000000}
                step={1}
                required
                value={draft.credits}
                onChange={(event) => setDraft((current) => current && ({ ...current, credits: event.target.value }))}
              />
              <Input
                label="Motif (facultatif, 300 caractères)"
                value={draft.note}
                maxLength={300}
                onChange={(event) => setDraft((current) => current && ({ ...current, note: event.target.value }))}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="sm" loading={busy} icon={<Coins size={13} />}>Enregistrer les crédits</Button>
              <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setDraft(null)}>Annuler</Button>
            </div>
            <p className="text-[11px] text-gris-500">
              La modification est enregistrée avec sa date et son auteur. Elle invalide la validation payante
              antérieure du modèle : aucun test périmé ne reste valable après un changement de prix.
            </p>
          </form>
        )}

        {message && <p role="status" aria-live="polite" className="text-xs text-gris-200">{message}</p>}
      </div>
    </Card>
  );
}
