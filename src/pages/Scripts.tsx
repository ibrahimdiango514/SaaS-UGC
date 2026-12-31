import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, FileText, Trash2 } from 'lucide-react';
import { PageHeader, Card, CardHeader, Button, Badge, LoadingState, EmptyState, ConfirmDialog } from '../components/ui';
import { useToast } from '../context/ToastContext';
import { asAppError } from '../lib/errors';
import { formatDate, statusLabel, truncate } from '../lib/format';
import { deleteScript, listScripts, updateScript } from '../lib/api';
import type { Script } from '../lib/types';

const SCRIPTS_PAGE_SIZE = 24;

export default function Scripts() {
  const toast = useToast();
  const [scripts, setScripts] = useState<Script[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [loadMoreError, setLoadMoreError] = useState('');
  const [hasMoreScripts, setHasMoreScripts] = useState(false);
  const [toDelete, setToDelete] = useState<Script | null>(null);
  const load = useCallback(async () => {
    setLoading(true); setLoadError(''); setLoadMoreError('');
    try {
      const s = await listScripts(undefined, SCRIPTS_PAGE_SIZE + 1);
      setScripts(s.slice(0, SCRIPTS_PAGE_SIZE));
      setHasMoreScripts(s.length > SCRIPTS_PAGE_SIZE);
    } catch (err) { setLoadError(asAppError(err).message); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const loadMoreScripts = async () => {
    if (loadingMore || !hasMoreScripts) return;
    setLoadingMore(true); setLoadMoreError('');
    try {
      const next = await listScripts(undefined, SCRIPTS_PAGE_SIZE + 1, scripts.length);
      setScripts((current) => [...current, ...next.slice(0, SCRIPTS_PAGE_SIZE)]);
      setHasMoreScripts(next.length > SCRIPTS_PAGE_SIZE);
    } catch (err) {
      setLoadMoreError(asAppError(err).message);
    } finally {
      setLoadingMore(false);
    }
  };

  const onCopy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); toast.success('Copié dans le presse-papiers.'); }
    catch { toast.error('Copie impossible depuis ce navigateur.'); }
  };

  const onDelete = async () => {
    if (!toDelete) return;
    try { await deleteScript(toDelete.id); toast.success('Script supprimé.'); setToDelete(null); await load(); }
    catch (err) { toast.error(asAppError(err).message); }
  };

  const onApprove = async (s: Script) => {
    try { await updateScript(s.id, { status: 'approved' }); toast.success('Script approuvé.'); await load(); }
    catch (err) { toast.error(asAppError(err).message); }
  };

  return (
    <>
      <PageHeader eyebrow="Studio" title="Mes scripts" description="Vos scripts enregistrés : approbation, copie et suppression." />

      {loadError && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-400/20 bg-rose-400/[0.06] px-4 py-3" role="alert">
          <p className="text-sm text-rose-100">{loadError}</p>
          <Button size="sm" variant="outline" onClick={() => void load()}>Réessayer</Button>
        </div>
      )}

      <Card><CardHeader title="Scripts enregistrés" description={loading ? 'Chargement…' : `${scripts.length} script(s) chargés${hasMoreScripts ? ' · d’autres scripts sont disponibles' : ''}`} />
          {loading ? <LoadingState /> : loadError ? null : scripts.length === 0 ? <EmptyState icon={<FileText size={22} />} title="Aucun script enregistré" description="Les scripts que vous enregistrez apparaîtront ici." /> : (
            <>
              <div className="divide-y divide-white/[0.06]">{scripts.map((s) => (
              <div key={s.id} className="px-5 py-4">
                <div className="flex flex-wrap items-center gap-2"><Badge status={s.status}>{statusLabel(s.status)}</Badge><span className="text-xs text-gris-500">v{s.version} · {formatDate(s.created_at, true)}</span></div>
                {s.hook && <p className="mt-2 text-sm font-semibold text-brand-200">{s.hook}</p>}
                <p className="mt-2 whitespace-pre-wrap text-sm text-gris-300">{truncate(s.script_text, 500)}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {s.status !== 'approved' && <Button size="sm" variant="outline" icon={<Check size={13} />} onClick={() => void onApprove(s)}>Approuver</Button>}
                  <Button size="sm" variant="ghost" icon={<Copy size={13} />} onClick={() => void onCopy(s.script_text)}>Copier</Button>
                  <Button size="sm" variant="ghost" icon={<Trash2 size={13} />} onClick={() => setToDelete(s)}>Supprimer</Button>
                </div>
              </div>
              ))}</div>
              {loadMoreError && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3" role="alert">
                  <p className="text-sm text-rose-200">{loadMoreError}</p>
                  <Button size="sm" variant="outline" onClick={() => void loadMoreScripts()}>Réessayer</Button>
                </div>
              )}
              {hasMoreScripts && (
                <div className="flex justify-center border-t border-line p-4">
                  <Button variant="outline" loading={loadingMore} onClick={() => void loadMoreScripts()}>Charger plus de scripts</Button>
                </div>
              )}
            </>
          )}
        </Card>

      <ConfirmDialog open={Boolean(toDelete)} title="Supprimer ce script ?" danger confirmLabel="Supprimer" onClose={() => setToDelete(null)} onConfirm={() => void onDelete()} message="Cette version du script sera définitivement supprimée." />
    </>
  );
}
