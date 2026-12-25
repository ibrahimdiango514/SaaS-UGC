/**
 * Récupération des créations issues de Business Grow — lecture seule.
 *
 * Depuis Business Grow, chaque demande de contenu franchit Studio (le brief est
 * prérempli, la génération se déroule là-bas). Ce panneau montre, sans jamais
 * écrire ni débiter, ce que chaque demande a produit depuis Grow : son statut,
 * l'état de la tâche Studio liée et le résumé des sorties. Studio reste la
 * source de vérité : aucune génération, aucun débit et aucune bibliothèque
 * n'est modifié depuis cet espace.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ExternalLink, Loader2, RefreshCw, Sparkles, ThumbsUp } from 'lucide-react';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState } from '../../components/ui';
import { formatDate } from '../../lib/format';
import { useOptionalToast } from '../../context/ToastContext';
import { runtimeOutputUrl } from '../../studio/runtime/client';
import {
  listStudioContentRequests,
  requestSummary,
  type StudioContentRequest,
} from '../../studio/runtime/contentRequests';
import { studioMediaFromRequests, type StudioMediaItem } from './studioMedia';
import { stashReuseStudioMedia } from './pendingReuse';

const STATUS_LABELS: Record<StudioContentRequest['status'], string> = {
  submitted: 'Soumise',
  accepted: 'Acceptée',
  in_progress: 'En cours',
  completed: 'Terminée',
  cancelled: 'Annulée',
};

function statusTone(status: StudioContentRequest['status']): string {
  if (status === 'completed') return 'success';
  if (status === 'cancelled') return 'neutral';
  if (status === 'in_progress' || status === 'accepted') return 'info';
  return 'warning';
}

function linkedJobLabel(status: string | null | undefined): string {
  if (!status) return '';
  const labels: Record<string, string> = {
    queued: 'en file',
    submitting: 'envoi en cours',
    processing: 'génération en cours',
    uncertain: 'vérification en cours',
    succeeded: 'réussie',
    failed: 'en échec',
    cancelled: 'annulée',
    canceled: 'annulée',
    expired: 'expirée',
  };
  return labels[status] ?? status;
}

interface OutputCounts {
  files: number;
  text: number;
  video: number;
  image: number;
  audio: number;
  other: number;
}

function countOutputs(outputs: unknown[]): OutputCounts {
  const counts: OutputCounts = { files: 0, text: 0, video: 0, image: 0, audio: 0, other: 0 };
  for (const item of outputs) {
    if (!item || typeof item !== 'object') continue;
    const output = item as { kind?: unknown; mime?: unknown };
    if (output.kind === 'text') {
      counts.text += 1;
      continue;
    }
    if (output.kind !== 'file') continue;
    const mime = typeof output.mime === 'string' ? output.mime : '';
    counts.files += 1;
    if (mime.startsWith('video/')) counts.video += 1;
    else if (mime.startsWith('image/')) counts.image += 1;
    else if (mime.startsWith('audio/')) counts.audio += 1;
    else counts.other += 1;
  }
  return counts;
}

function outputSummary(outputs: unknown[]): string {
  const { files, text, video, image, audio, other } = countOutputs(outputs);
  if (files === 0 && text === 0) return '';
  const parts: string[] = [];
  if (video > 0) parts.push(`${video} vidéo${video > 1 ? 's' : ''}`);
  if (image > 0) parts.push(`${image} image${image > 1 ? 's' : ''}`);
  if (audio > 0) parts.push(`${audio} audio${audio > 1 ? 's' : ''}`);
  if (other > 0) parts.push(`${other} fichier${other > 1 ? 's' : ''}`);
  if (text > 0) parts.push(`${text} texte${text > 1 ? 's' : ''}`);
  return parts.join(' · ');
}

function MediaItemRow({ item, opening, onOpen, onReuse }: {
  item: StudioMediaItem;
  opening: boolean;
  onOpen: (item: StudioMediaItem) => void;
  onReuse: (item: StudioMediaItem) => void;
}) {
  const kindLabel = ({ video: 'Vidéo', image: 'Image', audio: 'Audio', file: 'Fichier' } as Record<StudioMediaItem['kind'], string>)[item.kind];
  return (
    <li className="flex flex-wrap items-center gap-2 rounded-lg border border-white/[0.05] bg-black/25 px-2 py-1.5 text-[10.5px]" data-testid="studio-media-item">
      <Badge tone={item.kind === 'video' ? 'info' : item.kind === 'image' ? 'success' : 'neutral'}>{kindLabel}</Badge>
      <span className="min-w-0 flex-1 truncate text-gris-200" title={item.title}>{item.title}</span>
      <button
        type="button"
        onClick={() => onOpen(item)}
        disabled={opening}
        className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-[10.5px] font-semibold text-gris-100 hover:border-cyan-300/30 hover:text-cyan-200 disabled:opacity-50"
      >
        {opening ? <Loader2 size={11} className="animate-spin" /> : <ExternalLink size={11} />} Consulter
      </button>
      <button
        type="button"
        onClick={() => onReuse(item)}
        className="inline-flex items-center gap-1 rounded-md border border-violet-300/25 bg-violet-500/10 px-2 py-1 text-[10.5px] font-semibold text-violet-200 hover:border-violet-300/40"
      >
        <ThumbsUp size={11} /> Réutiliser
      </button>
    </li>
  );
}

function GrowRequestRow({ request, media, openingKey, onOpen, onReuse }: {
  request: StudioContentRequest;
  media: StudioMediaItem[];
  openingKey: string | null;
  onOpen: (item: StudioMediaItem, key: string) => void;
  onReuse: (item: StudioMediaItem) => void;
}) {
  const outputs = useMemo<unknown[]>(() => (Array.isArray(request.linked_outputs) ? request.linked_outputs : []), [request]);
  const summary = outputSummary(outputs);
  const jobLabel = linkedJobLabel(request.linked_job_status);
  return (
    <li className="rounded-xl border border-white/[0.06] bg-white/[0.03] p-3" data-testid="studio-recovery-row">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={statusTone(request.status)}>{STATUS_LABELS[request.status] ?? request.status}</Badge>
        <span className="text-[10.5px] text-gris-500">{formatDate(request.created_at) || ''}</span>
        {jobLabel && <span className="text-[10.5px] text-gris-400">Tâche Studio : {jobLabel}</span>}
      </div>
      <p className="mt-1.5 text-[12px] leading-relaxed text-gris-200">
        {requestSummary(request) || 'Brief sans résumé.'}
      </p>
      {request.status === 'completed' && (
        <p className="mt-1 text-[11px] text-gris-300">
          {summary
            ? `Création récupérée : ${summary}${request.note ? ` — ${request.note}` : ''}.`
            : 'Terminée — aucun élément en sortie.'}
        </p>
      )}
      {request.status !== 'completed' && (
        <p className="mt-1 text-[11px] text-gris-400">
          {request.status === 'cancelled'
            ? 'Demande annulée. Aucune génération ni aucun débit.'
            : 'La récupération suit la demande dans Studio ; aucun crédit n’est débité ici.'}
        </p>
      )}
      {request.status === 'completed' && media.length > 0 && (
        <ul className="mt-2 space-y-1.5">
          {media.map((item, index) => {
            const key = `${item.requestId}-${index}`;
            return (
              <MediaItemRow key={key} item={item} opening={openingKey === key} onOpen={(item_) => onOpen(item_, key)} onReuse={onReuse} />
            );
          })}
        </ul>
      )}
      <Link
        to="/app/studio"
        className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-300 hover:text-cyan-200"
      >
        Ouvrir dans Studio <ExternalLink size={11} />
      </Link>
    </li>
  );
}

export function StudioCreationsRecovery() {
  const toast = useOptionalToast();
  const navigate = useNavigate();
  const [requests, setRequests] = useState<StudioContentRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [openingKey, setOpeningKey] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const all = await listStudioContentRequests(20);
      setRequests(all.filter((request) => request.source === 'business_grow'));
    } catch {
      setRequests([]);
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Médias des demandes terminées : seul chemin vers les fichiers, jamais un
  // accès direct à Storage. La signature du lien se fait à la demande, jamais
  // en masse dès l'ouverture.
  const mediaItems = useMemo(() => studioMediaFromRequests(requests), [requests]);

  const openMedia = useCallback(async (item: StudioMediaItem, key: string) => {
    setOpeningKey(key);
    try {
      const url = await runtimeOutputUrl(item.path);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
      toast?.error('Lien du média indisponible. Studio reste la source de vérité.');
    } finally {
      setOpeningKey(null);
    }
  }, [toast]);

  const reuseMedia = useCallback((item: StudioMediaItem, target: 'marketing' | 'messages' = 'marketing') => {
    // Le singleton est consommé une seule fois par la fiche de destination ; la
    // navigation n'est qu'un routage, aucune donnée n'est persistée.
    stashReuseStudioMedia(item, target);
    navigate(target === 'messages' ? '/app/business/messages' : '/app/business/marketing');
  }, [navigate]);

  const pending = requests.filter((request) => request.status !== 'completed' && request.status !== 'cancelled').length;
  const done = requests.filter((request) => request.status === 'completed').length;

  return (
    <Card data-testid="studio-creations-recovery">
      <CardHeader
        title="Créations issues du Grow"
        description="Suivi et récupération des demandes de contenu nées ici — lecture seule, sans débit."
        action={(
          <Button size="sm" variant="ghost" icon={<RefreshCw size={13} />} onClick={() => void refresh()} disabled={loading}>
            Rafraîchir
          </Button>
        )}
      />

      {error ? (
        <ErrorState
          message="Impossible de lire les créations depuis Grow. Aucun crédit n’a été utilisé."
          onRetry={() => void refresh()}
        />
      ) : loading && requests.length === 0 ? (
        <p className="py-6 text-center text-[11.5px] text-gris-400" data-testid="studio-recovery-loading">
          Chargement des créations…
        </p>
      ) : requests.length === 0 ? (
        <EmptyState
          icon={<Sparkles size={22} />}
          title="Aucune création née depuis Grow"
          description="Dès que vous transmettez un brief à Studio, la demande et son statut apparaîtront ici — sans qu’aucun crédit ne soit débité."
        />
      ) : (
        <>
          <div className="mb-3 flex flex-wrap gap-2 text-[10.5px] text-gris-400">
            <span>{done} terminée{done > 1 ? 's' : ''}</span>
            <span aria-hidden>·</span>
            <span>{pending} en cours</span>
            <span aria-hidden>·</span>
            <span>{requests.length - done - pending} annulée{requests.length - done - pending > 1 ? 's' : ''}</span>
          </div>
          <ul className="space-y-2">
            {requests.map((request) => (
              <GrowRequestRow
                key={request.id}
                request={request}
                media={mediaItems.filter((item) => item.requestId === request.id)}
                openingKey={openingKey}
                onOpen={openMedia}
                onReuse={reuseMedia}
              />
            ))}
          </ul>
          <p className="mt-3 text-[10px] text-gris-500">
            Lecture seule. Studio reste la source de vérité et seule la génération y lance le débit.
          </p>
        </>
      )}
    </Card>
  );
}
