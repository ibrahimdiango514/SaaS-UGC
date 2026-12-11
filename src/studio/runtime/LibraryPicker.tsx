/**
 * Sélecteur de médias de la bibliothèque, pour réutiliser une image, une vidéo
 * ou un audio dans une nouvelle génération.
 *
 * Le serveur copie le fichier choisi dans l'espace d'entrées privé et renvoie
 * une référence `storage://…` : le navigateur ne fabrique jamais ce chemin.
 */
import { useEffect, useState } from 'react';
import { Check, ImagePlus, Loader2, X } from 'lucide-react';
import { Button, EmptyState, ErrorState } from '../../components/ui';
import { asAppError } from '../../lib/errors';
import {
  listRuntimeLibrary, reuseRuntimeLibrary, type RuntimeLibraryItem,
} from './client';

const LABELS: Record<string, string> = {
  image: 'images',
  video: 'vidéos',
  audio: 'fichiers audio',
  file: 'fichiers',
};

export default function LibraryPicker({ open, kind, multiple, onClose, onPick }: {
  open: boolean;
  kind: 'image' | 'video' | 'audio' | 'file';
  multiple: boolean;
  onClose: () => void;
  onPick: (references: string[]) => void;
}) {
  const [items, setItems] = useState<RuntimeLibraryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [pickError, setPickError] = useState('');

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoading(true);
    setError('');
    setChosen([]);
    setPickError('');
    listRuntimeLibrary({ kind: kind === 'file' ? undefined : kind, limit: 60 })
      .then((page) => { if (alive) setItems(page.items); })
      .catch((e) => { if (alive) setError(asAppError(e).message); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [open, kind]);

  const choose = async (fileIds: string[]) => {
    if (!fileIds.length) return;
    setBusy(true);
    setPickError('');
    try {
      const refs: string[] = [];
      for (const id of fileIds.slice(0, 8)) refs.push((await reuseRuntimeLibrary(id)).storage_ref);
      onPick(refs);
      onClose();
    } catch (e) {
      setPickError(asAppError(e).message);
    } finally {
      setBusy(false);
    }
  };

  const toggle = (id: string) => {
    setChosen((current) => {
      if (current.includes(id)) return current.filter((entry) => entry !== id);
      return multiple ? [...current, id].slice(0, 8) : [id];
    });
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Choisir un média de la bibliothèque">
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-t-2xl border border-white/10 bg-[#0b0614] p-4 sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10.5px] uppercase tracking-[0.16em] text-white/35">Bibliothèque</p>
            <h2 className="text-base font-semibold text-white">Choisir {multiple ? `des ${LABELS[kind] ?? 'médias'}` : `un média (${LABELS[kind] ?? 'fichier'})`}</h2>
          </div>
          <button type="button" onClick={onClose} className="text-white/40 hover:text-white" aria-label="Fermer">
            <X size={18} />
          </button>
        </div>

        {error && <div className="mt-3"><ErrorState message={error} /></div>}
        {loading ? (
          <p className="mt-6 inline-flex items-center gap-2 text-[12px] text-white/50"><Loader2 size={14} className="animate-spin" /> Chargement…</p>
        ) : items.length === 0 ? (
          <div className="mt-4">
            <EmptyState title="Bibliothèque vide" description={`Aucun média de type ${LABELS[kind] ?? 'fichier'} n’est encore enregistré.`} />
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
            {items.map((item) => {
              const active = chosen.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggle(item.id)}
                  className={`relative overflow-hidden rounded-lg border text-left transition ${
                    active ? 'border-brand-300 ring-2 ring-brand-300/40' : 'border-white/10 hover:border-white/25'
                  }`}
                >
                  <div className="aspect-square bg-black/40">
                    {item.kind === 'video' ? (
                      <video src={item.url} muted preload="metadata" className="h-full w-full object-cover" />
                    ) : item.kind === 'image' ? (
                      <img src={item.thumbnail_url ?? item.url} alt={item.display_name ?? 'Média'} loading="lazy" onError={(event) => { event.currentTarget.src = item.url; }} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full items-center justify-center text-[11px] text-white/40">
                        <ImagePlus size={16} />
                      </div>
                    )}
                  </div>
                  <span className="block truncate px-2 py-1.5 text-[10.5px] text-white/65">
                    {item.display_name ?? item.original_name ?? item.id.slice(0, 8)}
                  </span>
                  {active && (
                    <span className="absolute right-1.5 top-1.5 rounded-full bg-brand-300 p-0.5 text-black">
                      <Check size={12} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {pickError && <p className="mt-3 text-[12px] text-rose-200">{pickError}</p>}

        {multiple && items.length > 0 && (
          <div className="mt-4 flex items-center justify-end gap-2 border-t border-white/[0.06] pt-3">
            <span className="mr-auto text-[11px] text-white/40">{chosen.length} sélectionné{chosen.length > 1 ? 's' : ''}</span>
            <Button variant="outline" onClick={onClose}>Annuler</Button>
            <Button onClick={() => void choose(chosen)} disabled={busy || chosen.length === 0}>
              {busy ? 'Préparation…' : 'Utiliser cette sélection'}
            </Button>
          </div>
        )}

        {!multiple && items.length > 0 && (
          <div className="mt-4 flex items-center justify-end gap-2 border-t border-white/[0.06] pt-3">
            <Button onClick={() => void choose(chosen)} disabled={busy || chosen.length === 0}>
              {busy ? 'Préparation…' : 'Utiliser ce média'}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
