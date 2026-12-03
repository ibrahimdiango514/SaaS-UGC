import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Check, Film, Loader2, Save, Scissors, Type, Volume2, VolumeX } from 'lucide-react';
import { Button, Card } from '../components/ui';
import { useToast } from '../context/ToastContext';
import { asAppError } from '../lib/errors';
import { listAssets, listJobs, signedStorageUrl } from '../lib/api';
import type { GeneratedAsset, GenerationJob } from '../lib/types';
import { createEditorProject, saveEditorProject, saveLocalDraft } from './editor/persistence';
import { EDITOR_VERSION, emptyAudio, sceneId, type EditorProject } from './editor/types';

/**
 * Montage manuel — parcours simple.
 *
 * Quatre actions seulement, chacune avec sa phrase d'aide : couper le début ou
 * la fin, rallonger, ajouter un texte, changer le son de fond. Aucun réglage
 * avancé, aucun codec, aucune image par seconde. Un seul bouton d'enregistrement.
 *
 * « Enregistrer la version » conserve la version (découpe, texte, son) par le
 * moteur d'édition existant ; aucun rendu vidéo n'est lancé ici.
 */

type Son = 'origine' | 'sans';

function nombre(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

/** Le modèle accepte une durée choisie si la génération a reçu ce paramètre. */
function modeleAccepteDuree(job: GenerationJob | null | undefined): boolean {
  if (!job) return false;
  const payload = asRecord(job.request_payload);
  const params = asRecord(payload.params);
  return nombre(params.duration ?? params.duration_seconds ?? payload.duration) !== null;
}

function secondes(value: number): string {
  return `${value.toFixed(1).replace('.', ',')} s`;
}

export default function MontageSimple() {
  const [params] = useSearchParams();
  const toast = useToast();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [assets, setAssets] = useState<GeneratedAsset[]>([]);
  const [jobs, setJobs] = useState<GenerationJob[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState('');
  const [assetId, setAssetId] = useState(params.get('video') ?? '');
  const [url, setUrl] = useState('');
  const [urlErreur, setUrlErreur] = useState('');
  const [dureeSource, setDureeSource] = useState(0);
  const [debut, setDebut] = useState(0);
  const [fin, setFin] = useState(0);
  const [extension, setExtension] = useState(0);
  const [texte, setTexte] = useState('');
  const [son, setSon] = useState<Son>('origine');
  const [enregistrement, setEnregistrement] = useState(false);

  const projet = params.get('projet') ?? '';

  useEffect(() => {
    let vivant = true;
    void (async () => {
      try {
        const [listeAssets, listeJobs] = await Promise.all([
          listAssets(60, 0),
          listJobs(60, 0, undefined, projet || undefined),
        ]);
        if (!vivant) return;
        const videos = listeAssets.filter((a) => (a.mime_type ?? '').startsWith('video/') || a.asset_type === 'video');
        setAssets(projet ? videos.filter((a) => a.project_id === projet) : videos);
        setJobs(listeJobs);
        if (!assetId && videos.length) setAssetId(params.get('video') ?? videos[0].id);
      } catch (err) {
        if (vivant) setErreur(asAppError(err).message);
      } finally {
        if (vivant) setChargement(false);
      }
    })();
    return () => { vivant = false; };
  }, [assetId, params, projet]);

  const asset = useMemo(() => assets.find((a) => a.id === assetId) ?? null, [assets, assetId]);
  const job = useMemo(
    () => jobs.find((j) => j.id === asset?.generation_job_id) ?? null,
    [jobs, asset],
  );

  useEffect(() => {
    if (!asset) return;
    let vivant = true;
    setUrlErreur('');
    setUrl('');
    signedStorageUrl(asset.storage_path, 3600)
      .then((signee) => { if (vivant) setUrl(signee); })
      .catch((err) => { if (vivant) setUrlErreur(asAppError(err).message); });
    return () => { vivant = false; };
  }, [asset]);

  const surMetadonnees = () => {
    const duree = videoRef.current?.duration ?? 0;
    if (!Number.isFinite(duree) || duree <= 0) return;
    const arrondie = Number(duree.toFixed(2));
    setDureeSource(arrondie);
    setFin(arrondie);
    setDebut(0);
    setExtension(0);
  };

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.currentTime < debut || video.currentTime > fin) video.currentTime = debut;
  }, [debut, fin]);

  const coupe = Math.max(0.5, Number((fin - debut).toFixed(2)));
  const dureeFinale = Number((coupe + extension).toFixed(2));
  const extensionAutorisee = modeleAccepteDuree(job) && dureeSource > 0 && coupe < 60;
  const creditsOrigine = job ? (job.credits_charged || job.credits_reserved || 0) : 0;
  const creditsExtension = extensionAutorisee && dureeSource > 0 && creditsOrigine > 0 && extension > 0
    ? Math.max(1, Math.ceil((creditsOrigine * extension) / dureeSource))
    : 0;

  const enregistrer = useCallback(async () => {
    if (!asset || dureeSource <= 0) {
      toast.warning('Choisissez une vidéo et vérifiez la découpe avant d’enregistrer.');
      return;
    }
    setEnregistrement(true);
    const version: EditorProject = {
      version: EDITOR_VERSION,
      projectId: null,
      title: `Montage — ${(job?.id ?? asset.id).slice(0, 8)}`,
      prompt: '',
      sector: '',
      quality: 'standard',
      mode: 'montage',
      modelId: job ? String(asRecord(job.request_payload).model_id ?? '') : '',
      aspect: '9:16',
      subtitlesEnabled: texte.trim().length > 0,
      planSource: 'deterministic',
      scenes: [
        {
          id: sceneId('sc'),
          role: 'custom',
          label: 'Vidéo modifiée',
          duration: dureeFinale,
          trimStart: debut,
          source: {
            kind: 'asset',
            name: asset.storage_path.split('/').pop() ?? 'Vidéo',
            storagePath: asset.storage_path,
            assetId: asset.id,
            jobId: asset.generation_job_id ?? undefined,
            sourceDuration: dureeSource,
            mimeType: asset.mime_type ?? 'video/mp4',
          },
          visualPrompt: '',
          spokenText: '',
          subtitle: texte.trim(),
          transition: 'cut',
          transitionDuration: 0.4,
          fitMode: 'cover',
          volume: 1,
          muted: son === 'sans',
        },
      ],
      audio: emptyAudio(0.8),
      updatedAt: new Date().toISOString(),
    };

    try {
      const id = await createEditorProject({ ...version, demo: undefined });
      const saved = await saveEditorProject(id, { ...version, projectId: id, demo: undefined });
      saveLocalDraft(saved);
      toast.success('Version enregistrée dans votre projet SORAHNEX.');
    } catch {
      saveLocalDraft(version);
      toast.success('Version enregistrée sur cet appareil.');
    } finally {
      setEnregistrement(false);
    }
  }, [asset, debut, dureeFinale, dureeSource, job, son, texte, toast]);

  return (
    <div data-testid="montage-simple" className="min-w-0 space-y-4">
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white"><Scissors size={15} /> Montage manuel</h2>
          <span className="text-[11px] text-white/45">4 actions, rien d’autre</span>
        </div>
        {chargement ? (
          <p className="flex items-center gap-2 text-xs text-white/45"><Loader2 size={14} className="animate-spin" /> Chargement de vos vidéos…</p>
        ) : erreur ? (
          <p role="alert" className="rounded-lg border border-rose-400/25 bg-rose-400/[0.06] p-3 text-xs text-rose-200">{erreur}</p>
        ) : assets.length === 0 ? (
          <p className="text-xs text-white/55">
            Aucune vidéo générée pour le moment. <Link to="/app/studio" className="text-brand-300 underline">Créer une vidéo</Link>
          </p>
        ) : (
          <label className="block">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-white/50">Vidéo à modifier</span>
            <select
              aria-label="Vidéo à modifier"
              value={assetId}
              onChange={(e) => setAssetId(e.target.value)}
              className="mt-1 min-h-11 w-full rounded-xl border border-white/12 bg-[#0b0614] px-3 text-sm text-white"
            >
              {assets.map((a, index) => (
                <option key={a.id} value={a.id}>
                  {`Vidéo du ${new Date(a.created_at).toLocaleDateString('fr-FR')} — ${index + 1}`}
                </option>
              ))}
            </select>
          </label>
        )}
      </Card>

      {asset && (
        <>
          <Card className="overflow-hidden">
            {url ? (
              <video
                ref={videoRef}
                src={url}
                controls
                playsInline
                preload="metadata"
                onLoadedMetadata={surMetadonnees}
                className="aspect-[9/16] max-h-[52vh] w-full bg-black object-contain"
              />
            ) : urlErreur ? (
              <div className="grid aspect-video place-items-center bg-black/60 p-4 text-center text-xs text-rose-200">{urlErreur}</div>
            ) : (
              <div className="grid aspect-video place-items-center bg-black/60"><Film size={26} className="text-white/25" /></div>
            )}
            <div className="flex flex-wrap items-center gap-3 border-t border-white/[0.06] px-4 py-3 text-[11px] text-white/55">
              <span>Durée d’origine : {dureeSource ? secondes(dureeSource) : '—'}</span>
              <span>Nouvelle durée : {secondes(dureeFinale)}</span>
              {extension > 0 && <span className="text-amber-200">Rallonge : {secondes(extension)}</span>}
            </div>
          </Card>

          {dureeSource > 0 && (
            <Card className="space-y-4 p-4">
              <div>
                <p className="text-sm font-semibold text-white">Couper le début ou la fin</p>
                <p className="mt-0.5 text-[11px] text-white/45">Faites glisser les deux poignées : l’aperçu saute à l’image choisie.</p>
                <div className="mt-3 space-y-3">
                  <label className="block">
                    <span className="text-[11px] text-white/55">Début · {secondes(debut)}</span>
                    <input
                      type="range" min={0} max={Math.max(0.5, dureeSource - 0.5)} step={0.1} value={debut}
                      aria-label="Couper le début"
                      onChange={(e) => {
                        const valeur = Number(e.target.value);
                        setDebut(Math.min(valeur, fin - 0.5));
                        if (videoRef.current) videoRef.current.currentTime = valeur;
                      }}
                      className="mt-1 h-11 w-full accent-[#FF5FA8]"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] text-white/55">Fin · {secondes(fin)}</span>
                    <input
                      type="range" min={0.5} max={dureeSource} step={0.1} value={fin}
                      aria-label="Couper la fin"
                      onChange={(e) => {
                        const valeur = Number(e.target.value);
                        setFin(Math.max(valeur, debut + 0.5));
                        if (videoRef.current) videoRef.current.currentTime = valeur;
                      }}
                      className="mt-1 h-11 w-full accent-[#E0248F]"
                    />
                  </label>
                </div>
              </div>

              {extensionAutorisee && (
                <div>
                  <p className="text-sm font-semibold text-white">Rallonger la vidéo</p>
                  <p className="mt-0.5 text-[11px] text-white/45">
                    Ce modèle accepte une durée choisie. Les crédits affichés sont une estimation du serveur.
                  </p>
                  <div className="mt-2 flex items-center gap-2">
                    <Button
                      variant="outline" size="sm" className="min-h-11"
                      onClick={() => setExtension((v) => Math.min(60 - coupe, Number((v + 2).toFixed(1))))}
                    >
                      Étendre de 2 s
                    </Button>
                    <span className="text-[11px] text-white/60">{extension ? `+${secondes(extension)}` : 'Aucune rallonge'}</span>
                  </div>
                  {creditsExtension > 0 && (
                    <p className="mt-2 text-[11px] text-amber-200">Crédits estimés pour la rallonge : {creditsExtension} (aucun débit ici).</p>
                  )}
                  {extension > 0 && (
                    <Button variant="ghost" size="sm" className="mt-2 min-h-11" onClick={() => setExtension(0)}>Retirer la rallonge</Button>
                  )}
                </div>
              )}

              <div>
                <p className="text-sm font-semibold text-white">Ajouter un texte</p>
                <p className="mt-0.5 text-[11px] text-white/45">Un titre court ou un sous-titre, sur une seule ligne.</p>
                <input
                  type="text"
                  value={texte}
                  onChange={(e) => setTexte(e.target.value)}
                  placeholder="Titre ou sous-titre (facultatif)"
                  aria-label="Ajouter un texte"
                  maxLength={120}
                  className="mt-2 min-h-11 w-full rounded-xl border border-white/12 bg-[#0b0614] px-3 text-sm text-white placeholder:text-white/30"
                />
                <p className="mt-1 flex items-center gap-1 text-[10.5px] text-white/40"><Type size={11} /> {texte.length}/120</p>
              </div>

              <div>
                <p className="text-sm font-semibold text-white">Son de fond</p>
                <p className="mt-0.5 text-[11px] text-white/45">Gardez le son d’origine ou rendez la vidéo muette.</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {([['origine', 'Son d’origine'], ['sans', 'Sans son']] as const).map(([valeur, libelle]) => (
                    <Button
                      key={valeur}
                      size="sm"
                      variant={son === valeur ? 'primary' : 'outline'}
                      className="min-h-11"
                      icon={valeur === 'sans' ? <VolumeX size={13} /> : <Volume2 size={13} />}
                      onClick={() => setSon(valeur)}
                    >
                      {libelle}
                    </Button>
                  ))}
                </div>
              </div>
            </Card>
          )}

          <Button
            className="min-h-12 w-full"
            icon={enregistrement ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
            loading={enregistrement}
            disabled={dureeSource <= 0}
            onClick={() => void enregistrer()}
          >
            Enregistrer la version
          </Button>
          <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-white/40">
            <Check size={12} className="mt-0.5 shrink-0 text-emerald-300" />
            La version conserve la découpe, le texte et le son. Aucun rendu vidéo n’est lancé depuis cet écran.
          </p>
        </>
      )}
    </div>
  );
}
