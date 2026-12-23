/**
 * Champ fichier du monteur Studio — un fichier, jamais une URL.
 *
 * Pour chaque champ média déclaré par une fiche (image, vidéo, audio), affiche
 * un sélecteur de fichier local. Modes d'ajout : bouton, glisser-déposer, coller.
 * Aperçu immédiat (vignette image, image vidéo, icône audio), poids et durée
 * affichés, retrait possible avant l'envoi.
 *
 * Le fichier part dans l'espace privé de l'utilisateur (`uploadUniversalInput`,
 * compartiment `ugc-assets`, dossier `<espace>/studio-inputs/`), puis la
 * référence `storage://…` est conservée dans le brouillon. Au devis et à la
 * génération, le serveur la remplace par un lien signé : le navigateur ne parle
 * jamais directement au fournisseur. Un fichier est une donnée, jamais une
 * instruction.
 */
import { useEffect, useRef, useState } from 'react';
import { FileAudio, FileImage, FileVideo, Loader2, Plus, RefreshCw, Trash2, Upload } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { uploadUniversalInput } from '../lib/api';
import { inputFileKind, type InputFileKind } from './catalogue/input-files';
import type { CatalogueParam } from './catalogue/types';

export const MAX_INPUT_BYTES = 50 * 1024 * 1024;

export function acceptForKind(kind: InputFileKind): string {
  switch (kind) {
    case 'image': return 'image/png,image/jpeg,image/webp,image/gif';
    case 'video': return 'video/mp4,video/webm';
    case 'audio': return 'audio/mpeg,audio/wav,audio/ogg';
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

interface FileMeta {
  name: string;
  size: number;
  duration: number | null;
  previewUrl: string | null;
}

/** Aperçu local : si le navigateur ne sait pas créer d'objet-blob, aucun aperçu
 * n'est affiché, mais l'import continue (le fichier reste la donnée de référence). */
function createPreview(file: File): string | null {
  try {
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return null;
    return URL.createObjectURL(file);
  } catch {
    return null;
  }
}

function readDuration(file: File, kind: InputFileKind): Promise<number | null> {
  if (kind === 'image') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const url = createPreview(file);
      if (!url) { resolve(null); return; }
      const element = document.createElement(kind === 'video' ? 'video' : 'audio');
      element.preload = 'metadata';
      element.src = url;
      const done = () => {
        try { URL.revokeObjectURL(url); } catch { /* déjà libéré */ }
        resolve(Number.isFinite(element.duration) ? element.duration : null);
      };
      element.onloadedmetadata = done;
      element.onerror = done;
      setTimeout(done, 3000);
    } catch {
      resolve(null);
    }
  });
}

export function FileField({ param, value, error, onChange, multiple }: {
  param: CatalogueParam;
  value: string | string[] | undefined | null;
  error?: string;
  onChange: (value: string | string[]) => void;
  multiple?: boolean;
}) {
  const { workspaceId } = useAuth();
  const kind = inputFileKind(param) ?? 'image';
  const inputId = `fichier-${param.key}`;
  const [meta, setMeta] = useState<FileMeta | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const previewRef = useRef<string | null>(null);

  const releasePreview = () => {
    if (!previewRef.current) return;
    try { URL.revokeObjectURL(previewRef.current); } catch { /* déjà libéré */ }
    previewRef.current = null;
  };

  useEffect(() => releasePreview, []);

  const currentRefs: string[] = Array.isArray(value) ? value.filter(Boolean) : value ? [value] : [];

  const acceptFile = async (file: File) => {
    setUploadError('');
    if (!workspaceId) {
      setUploadError('Espace de travail introuvable : reconnectez-vous puis réessayez.');
      return;
    }
    if (file.size <= 0 || file.size > MAX_INPUT_BYTES) {
      setUploadError('Fichier vide ou trop volumineux (50 Mo maximum).');
      return;
    }
    setBusy(true);
    try {
      const ref = await uploadUniversalInput(workspaceId, file);
      const duration = await readDuration(file, kind);
      const previewUrl = kind === 'image' || kind === 'video' ? createPreview(file) : null;
      releasePreview();
      previewRef.current = previewUrl;
      setMeta({ name: file.name, size: file.size, duration, previewUrl });
      onChange(multiple ? [...currentRefs, ref] : ref);
    } catch {
      setUploadError('Import impossible. Vérifiez votre connexion puis réessayez.');
    } finally {
      setBusy(false);
    }
  };

  const remove = (index?: number) => {
    releasePreview();
    setMeta(null);
    setUploadError('');
    if (multiple && index !== undefined) onChange(currentRefs.filter((_, position) => position !== index));
    else onChange(multiple ? [] : '');
  };

  const onPaste = (event: React.ClipboardEvent) => {
    const file = Array.from(event.clipboardData.files)[0];
    if (file) { event.preventDefault(); void acceptFile(file); }
  };

  const onDrop = (event: React.DragEvent) => {
    event.preventDefault();
    setDragOver(false);
    const file = Array.from(event.dataTransfer.files)[0];
    if (file) void acceptFile(file);
  };

  const KindIcon = kind === 'video' ? FileVideo : kind === 'audio' ? FileAudio : FileImage;
  const kindLabel = kind === 'video' ? 'Vidéo' : kind === 'audio' ? 'Audio' : 'Image';
  const formats = kind === 'video' ? 'MP4, WebM' : kind === 'audio' ? 'MP3, WAV, OGG' : 'PNG, JPG, WebP, GIF';

  return (
    <div
      data-testid="studio-file-field"
      data-file-kind={kind}
      className={`rounded-xl border p-3 transition ${dragOver ? 'border-[#22D3EE]/60 bg-[#22D3EE]/[0.06]' : 'border-white/10 bg-white/[0.02]'}`}
      onDragOver={(event) => { event.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={onDrop}
      onPaste={onPaste}
    >
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={inputId} className="flex items-center gap-2 text-[12px] font-medium text-[#F4F7F8]">
          <KindIcon size={14} className="text-[#22D3EE]" />
          {param.label}
          {param.required ? <span aria-hidden="true" className="text-[#22D3EE]">*</span> : null}
        </label>
        <span className="shrink-0 rounded-md bg-white/[0.05] px-1.5 py-0.5 text-[9.5px] uppercase tracking-[0.12em] text-white/40">{kindLabel}</span>
      </div>

      {currentRefs.length > 0 ? (
        <div className="mt-2.5 space-y-2">
          {currentRefs.map((ref, index) => (
            <div key={`${ref}-${index}`} className="flex items-center gap-2.5 rounded-lg border border-white/10 bg-black/30 p-2">
              {meta?.previewUrl && index === currentRefs.length - 1 && kind === 'image' ? (
                <img src={meta.previewUrl} alt={`Aperçu : ${param.label}`} className="h-12 w-12 shrink-0 rounded-md border border-white/10 object-cover" />
              ) : meta?.previewUrl && index === currentRefs.length - 1 && kind === 'video' ? (
                <video src={meta.previewUrl} className="h-12 w-16 shrink-0 rounded-md border border-white/10 object-cover" muted playsInline />
              ) : (
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-md border border-white/10 bg-white/[0.04] text-white/50">
                  <KindIcon size={18} />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-[11.5px] font-medium text-white">{meta?.name ?? 'Fichier importé'}</p>
                <p className="mt-0.5 text-[10px] text-white/40">
                  {meta ? `${formatBytes(meta.size)}${meta.duration !== null ? ` · ${meta.duration.toFixed(1)} s` : ''}` : 'Fichier prêt à être envoyé'}
                </p>
              </div>
              {!multiple && index === 0 ? (
                <label
                  title={`Remplacer le fichier ${param.label}`}
                  className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-lg border border-white/10 text-white/50 transition hover:border-[#22D3EE]/40 hover:text-white"
                >
                  <RefreshCw size={13} />
                  <input
                    type="file"
                    accept={acceptForKind(kind)}
                    disabled={busy}
                    aria-label={`Remplacer le fichier ${param.label}`}
                    className="sr-only"
                    onChange={(event) => { const file = event.target.files?.[0]; if (file) void acceptFile(file); event.target.value = ''; }}
                  />
                </label>
              ) : null}
              <button
                type="button"
                onClick={() => remove(multiple ? index : undefined)}
                aria-label={`Retirer le fichier ${param.label}`}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-white/10 text-white/50 transition hover:border-[#F43F5E]/40 hover:text-[#FDA4AF]"
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
          {multiple ? (
            <label htmlFor={inputId} className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-white/12 px-2.5 text-[11px] text-white/60 transition hover:border-[#22D3EE]/40 hover:text-white">
              <Plus size={12} /> Ajouter un autre fichier
              <input
                id={`${inputId}-plus`}
                type="file"
                accept={acceptForKind(kind)}
                multiple
                disabled={busy}
                className="sr-only"
                onChange={(event) => { const file = event.target.files?.[0]; if (file) void acceptFile(file); event.target.value = ''; }}
              />
            </label>
          ) : null}
        </div>
      ) : (
        <label
          htmlFor={inputId}
          className="mt-2.5 flex min-h-16 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-white/15 px-3 py-3 text-center text-white/45 transition hover:border-[#22D3EE]/45 hover:text-white"
        >
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
          <span className="text-[11.5px] font-medium">{busy ? 'Import en cours…' : `Ajouter un fichier ${kindLabel.toLocaleLowerCase('fr')}`}</span>
          <span className="text-[10px] text-white/30">Glisser-déposer ou coller · {formats} · 50 Mo max</span>
          <input
            id={inputId}
            type="file"
            accept={acceptForKind(kind)}
            multiple={multiple}
            disabled={busy}
            className="sr-only"
            onChange={(event) => { const file = event.target.files?.[0]; if (file) void acceptFile(file); event.target.value = ''; }}
          />
        </label>
      )}

      {/* La fiche d'origine parle souvent d'« URL » : ici l'entrée est un
          fichier, la description brute contredirait l'interface. */}
      {param.description && !/\burls?\b|https?:/i.test(param.description)
        ? <p className="mt-1.5 text-[10.5px] leading-relaxed text-white/35">{param.description}</p>
        : null}
      <p className="mt-1 text-[10px] text-white/30">Fichier conservé dans votre espace privé. Aucune URL à saisir.</p>
      {uploadError ? <p role="alert" className="mt-1 text-[11px] text-[#FDA4AF]">{uploadError}</p> : null}
      {error ? <p className="mt-1 text-[11px] text-[#FDA4AF]">{error}</p> : null}
    </div>
  );
}
