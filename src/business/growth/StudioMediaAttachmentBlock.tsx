/**
 * Média rattaché à un workflow de communication — chargement, prévisualisation
 * sécurisée et indisponibilité honnête.
 *
 * Le rattachement (métadonnées uniquement, jamais la clé Storage) est
 * retrouvé parmi les créations Studio ; la signature du lien reste faite
 * côté Store à la demande. Le bloc n'écrit jamais : c'est l'appelant qui
 * gère la suppression du rattachement (le média original n'est pas touché).
 */
import { useEffect, useState } from 'react';
import { listStudioContentRequests } from '../../studio/runtime/contentRequests';
import { studioMediaFromRequests, type StudioMediaAttachment, type StudioMediaItem } from './studioMedia';
import { StudioMediaPreview } from './StudioMediaPreview';

export function StudioMediaAttachmentBlock({ attachment, className = '' }: { attachment: StudioMediaAttachment; className?: string }) {
  const [items, setItems] = useState<StudioMediaItem[] | null>(null);

  useEffect(() => {
    let alive = true;
    setItems(null);
    listStudioContentRequests(20)
      .then((requests) => {
        if (!alive) return;
        const all = studioMediaFromRequests(requests);
        setItems(all.filter((item) => item.requestId === attachment.requestId));
      })
      .catch(() => { if (alive) setItems([]); });
    return () => { alive = false; };
  }, [attachment.requestId]);

  if (items === null) {
    return <p className={`mt-1.5 text-[10.5px] text-gris-400 ${className}`}>Chargement du média…</p>;
  }
  if (items.length === 0) {
    return (
      <p role="alert" className={`mt-1.5 rounded-lg border border-amber-400/20 bg-amber-500/10 px-2 py-1.5 text-[10.5px] text-amber-100 ${className}`}>
        Média indisponible — la demande Studio n’a plus été retrouvée dans la liste. Le média original reste dans Studio intact.
      </p>
    );
  }
  return (
    <div className={`mt-1.5 space-y-1.5 ${className}`}>
      {items.map((item, index) => (
        <StudioMediaPreview key={`${item.requestId}-${index}`} item={item} />
      ))}
    </div>
  );
}
