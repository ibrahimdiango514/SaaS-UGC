/**
 * Prévisualisation sécurisée d'un média Studio rattaché.
 *
 * Composant partagé (Studio → Marketing / Messages / Bibliothèque).
 * - N'affiche jamais la clé de stockage : seule l'URL signée temporaire
 *   (TTL ≈ 2 h, même chemin sécurisé que Studio) est utilisée, jamais
 *   persistée.
 * - Gestion de l'expiration et des erreurs : échec de signature → message
 *   d'erreur honnête + bouton de réessai, jamais un faux lien.
 * - Écran de panne : média indisponible (demande Studio introuvable) →
 *   message honnête, aucune URL inventée.
 */
import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Eye, File, FileAudio, FileImage, FileVideo, Loader2 } from 'lucide-react';
import { runtimeOutputUrl } from '../../studio/runtime/client';
import type { StudioMediaItem } from './studioMedia';

type PreviewState =
  | { phase: 'loading' }
  | { phase: 'ready'; url: string }
  | { phase: 'error' }
  | { phase: 'unavailable' };

function KindIcon({ kind }: { kind: StudioMediaItem['kind'] }) {
  const size = 16;
  if (kind === 'image') return <FileImage size={size} />;
  if (kind === 'video') return <FileVideo size={size} />;
  if (kind === 'audio') return <FileAudio size={size} />;
  return <File size={size} />;
}

export function StudioMediaPreview({ item, className = '' }: { item: StudioMediaItem | null; className?: string }) {
  const [state, setState] = useState<PreviewState>(item ? { phase: 'loading' } : { phase: 'unavailable' });

  const load = useCallback(async () => {
    if (!item) { setState({ phase: 'unavailable' }); return; }
    setState({ phase: 'loading' });
    try {
      const url = await runtimeOutputUrl(item.path);
      setState({ phase: 'ready', url });
    } catch {
      setState({ phase: 'error' });
    }
  }, [item]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!item) {
    return (
      <div className={`flex items-center gap-2 rounded-lg border border-white/[0.06] bg-black/20 px-2.5 py-2 text-[11px] text-gris-400 ${className}`} data-testid="studio-media-preview">
        <KindIcon kind="file" />
        <span>Média indisponible — la demande Studio n’a plus été retrouvée.</span>
      </div>
    );
  }

  if (state.phase === 'loading') {
    return (
      <div className={`flex items-center gap-2 rounded-lg border border-white/[0.06] bg-black/20 px-2.5 py-2 text-[11px] text-gris-400 ${className}`} data-testid="studio-media-preview">
        <Loader2 size={14} className="animate-spin" />
        <span>Chargement du média…</span>
      </div>
    );
  }

  if (state.phase === 'error') {
    return (
      <div className={`flex flex-wrap items-center gap-2 rounded-lg border border-amber-400/20 bg-amber-500/[0.06] px-2.5 py-2 text-[11px] text-amber-100 ${className}`} data-testid="studio-media-preview" role="alert">
        <span>Lien du média indisponible — il peut être expiré ou la demande inaccessible.</span>
        <button type="button" onClick={() => void load()} className="inline-flex items-center gap-1 rounded-md border border-amber-300/30 px-2 py-0.5 text-[10.5px] font-semibold hover:bg-amber-300/10">
          <Eye size={11} /> Réessayer
        </button>
      </div>
    );
  }

  const url = state.phase === 'ready' ? state.url : '';

  return (
    <div className={`rounded-lg border border-white/[0.06] bg-black/20 p-2 ${className}`} data-testid="studio-media-preview">
      {item.kind === 'image' && (
        <img src={url} alt={item.title} loading="lazy" className="max-h-56 w-full rounded-md object-contain" />
      )}
      {item.kind === 'video' && (
        <video src={url} controls preload="metadata" className="max-h-56 w-full rounded-md bg-black" />
      )}
      {item.kind === 'audio' && (
        <div className="flex items-center gap-2 rounded-md border border-white/[0.05] bg-black/40 px-2 py-1.5">
          <KindIcon kind="audio" />
          <audio src={url} controls className="h-9 w-full" />
        </div>
      )}
      {item.kind === 'file' && (
        <div className="flex items-center gap-2 rounded-md border border-white/[0.05] bg-black/40 px-2.5 py-2">
          <KindIcon kind="file" />
          <span className="min-w-0 flex-1 truncate text-[11.5px] font-medium text-gris-200" title={item.title}>{item.title}</span>
        </div>
      )}
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <p className="min-w-0 truncate text-[10px] text-gris-400" title={item.title}>{item.title} · {item.kind}</p>
        <button
          type="button"
          onClick={() => window.open(url, '_blank', 'noopener,noreferrer')}
          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-cyan-300/25 bg-cyan-500/10 px-2 py-1 text-[10.5px] font-semibold text-cyan-200 hover:border-cyan-300/40"
        >
          <ExternalLink size={11} /> Ouvrir le média
        </button>
      </div>
    </div>
  );
}
