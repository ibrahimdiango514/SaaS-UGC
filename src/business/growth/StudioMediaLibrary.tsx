/**
 * Bibliothèque de médias réutilisables — créations Studio terminées issues de
 * Business Grow.
 *
 * Lecture seule : aucun fichier n'est copié ni dupliqué ; chaque entrée
 * conserve une référence sécurisée (la demande Studio et sa clé Storage,
 * jamais exposée telle quelle) et les métadonnées. La réutilisation ouvre
 * Marketing ou Messages via le singleton de passage (déjà existant).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Library, Loader2, MessageCircle, RefreshCw, Sparkles, ThumbsUp } from 'lucide-react';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState } from '../../components/ui';
import { listStudioContentRequests } from '../../studio/runtime/contentRequests';
import { studioMediaFromRequests, type StudioMediaItem, type StudioMediaKind } from './studioMedia';
import { stashReuseStudioMedia } from './pendingReuse';
import { StudioMediaPreview } from './StudioMediaPreview';

const KIND_LABELS: Record<StudioMediaKind, string> = {
  video: 'Vidéo', image: 'Image', audio: 'Audio', file: 'Fichier',
};

export function StudioMediaLibrary() {
  const navigate = useNavigate();
  const [items, setItems] = useState<StudioMediaItem[] | null>(null);
  const [error, setError] = useState(false);
  const [kind, setKind] = useState<StudioMediaKind | 'all'>('all');
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    setItems(null);
    setError(false);
    try {
      const requests = await listStudioContentRequests(30);
      setItems(studioMediaFromRequests(requests));
    } catch {
      setItems([]);
      setError(true);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    if (!items) return [];
    const needle = search.trim().toLowerCase();
    return items.filter((item) => {
      if (kind !== 'all' && item.kind !== kind) return false;
      if (!needle) return true;
      return item.title.toLowerCase().includes(needle);
    });
  }, [items, kind, search]);

  const reuseIn = (item: StudioMediaItem, target: 'marketing' | 'messages') => {
    stashReuseStudioMedia(item, target);
    navigate(target === 'messages' ? '/app/business/messages' : '/app/business/marketing');
  };

  return (
    <Card data-testid="studio-media-library">
      <CardHeader
        title="Bibliothèque de médias"
        description="Vos créations Studio terminées — référence sécurisée, aucun fichier dupliqué, réutilisables dans Marketing ou Messages."
        action={(
          <Button size="sm" variant="ghost" icon={<RefreshCw size={13} />} onClick={() => void load()} disabled={items === null}>
            Rafraîchir
          </Button>
        )}
      />

      {items === null ? (
        <p className="flex items-center justify-center gap-2 py-6 text-[11.5px] text-gris-400" data-testid="studio-lib-loading">
          <Loader2 size={14} className="animate-spin" /> Chargement des créations…
        </p>
      ) : error ? (
        <ErrorState message="Impossible de charger la bibliothèque. Aucune génération ni débit." onRetry={() => void load()} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Library size={22} />}
          title="Aucune création terminée"
          description="Dès qu’une demande Business Grow est terminée, ses médias apparaîtront ici — consultables et réutilisables sans dupliquer les fichiers."
        />
      ) : (
        <>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Rechercher une création…"
              aria-label="Rechercher une création"
              className="w-full rounded-lg border border-white/10 bg-black/30 px-2.5 py-1.5 text-[11.5px] text-white placeholder:text-gris-600 sm:max-w-xs"
            />
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrer par type">
              {(['all', 'video', 'image', 'audio', 'file'] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={kind === value}
                  onClick={() => setKind(value)}
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold transition ${kind === value ? 'border-violet-300/50 bg-violet-500/20 text-violet-100' : 'border-white/10 text-gris-300 hover:border-violet-300/30 hover:text-white'}`}
                >
                  {value === 'all' ? 'Tous' : KIND_LABELS[value]}
                </button>
              ))}
            </div>
          </div>

          {filtered.length === 0 ? (
            <p className="py-4 text-center text-[11.5px] text-gris-400">Aucune création ne correspond à ce filtre.</p>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {filtered.map((item, index) => {
                const key = `${item.requestId}-${index}`;
                return (
                  <li key={key} className="flex flex-col gap-2 rounded-xl border border-white/[0.06] bg-white/[0.03] p-2.5" data-testid="studio-lib-item">
                    <StudioMediaPreview item={item} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Badge tone={item.kind === 'video' ? 'info' : item.kind === 'image' ? 'success' : 'neutral'}>{KIND_LABELS[item.kind]}</Badge>
                        <p className="truncate text-[11.5px] font-semibold text-white" title={item.title}>{item.title}</p>
                      </div>
                      <p className="mt-0.5 text-[10px] text-gris-500">
                        {item.linkedJobStatus === 'succeeded' ? 'Tâche réussie' : item.linkedJobStatus ?? 'Tâche inconnue'}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Button size="sm" variant="outline" icon={<ThumbsUp size={12} />} onClick={() => reuseIn(item, 'marketing')}>Réutiliser dans Marketing</Button>
                      <Button size="sm" variant="ghost" icon={<MessageCircle size={12} />} onClick={() => reuseIn(item, 'messages')}>Utiliser dans Messages</Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <p className="mt-2 flex items-center gap-1 text-[10px] text-gris-500">
            <Sparkles size={11} /> Les fichiers restent dans Studio. Ici, aucune copie : consulter via le lien signé à la demande, réutiliser via Marketing ou Messages.
          </p>
        </>
      )}
    </Card>
  );
}
