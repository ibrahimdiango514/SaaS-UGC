/**
 * Business Grow 2 — pièces jointes des fiches métier.
 *
 * Réutilise le système de fichiers de l'app (`src/files`) : validation du
 * type réel et de la taille, envoi dans le bucket privé `ugc-assets` sous le
 * préfixe de l'entreprise, métadonnées dans `vyora_files` (la base refuse une
 * ligne sans binaire réel). La fiche ne stocke que les identifiants
 * (`piecesJointes: string[]`) ; cette vue résout nom, format, taille et date
 * depuis la table des métadonnées.
 *
 * Supprimer une pièce la retire de la fiche ET du stockage (confirmation
 * requise). Supprimer la fiche elle-même déclenche `supprimerFichiers` pour
 * ne laisser aucun orphelin.
 */

import { useEffect, useRef, useState } from 'react';
import { Download, Eye, FileText, Image as ImageIcon, Loader2, Paperclip, Trash2, Upload } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { remove as supprimerFichierApi, signedUrl, upload, validate, type VyoraFile } from '../files/api';
import { btnDanger, btnGhost, dateFr } from './ui';
import { cn } from '../components/ui';

/** Taille lisible : « 1,2 Mo ». */
export function formatTaille(octets: number): string {
  if (!Number.isFinite(octets) || octets < 0) return '—';
  if (octets < 1024) return `${octets} o`;
  if (octets < 1024 * 1024) return `${Math.round((octets / 1024) * 10) / 10} Ko`.replace('.', ',');
  return `${Math.round((octets / (1024 * 1024)) * 10) / 10} Mo`.replace('.', ',');
}

/** Supprime définitivement les fichiers donnés (métadonnées puis contenu). Best-effort : utilisé lors de la suppression d'une fiche. */
export async function supprimerFichiers(ids: readonly string[]): Promise<void> {
  if (!ids.length) return;
  const { data } = await supabase.from('vyora_files').select('*').in('id', [...ids]);
  for (const fichier of (data ?? []) as VyoraFile[]) {
    try {
      await supprimerFichierApi(fichier);
    } catch {
      // Best-effort : la fiche est déjà supprimée ; un échec isolé ne doit pas
      // empêcher les autres suppressions. L'objet restant reste visible dans
      // le panneau Fichiers de l'entreprise, où il peut être retiré.
    }
  }
}

interface Props {
  workspaceId: string | null;
  ids: string[];
  onChange: (ids: string[]) => void;
  lectureSeule?: boolean;
  /** Libellé du champ, ex. « Justificatif de paiement ». */
  libelle?: string;
}

export function PiecesJointes({ workspaceId, ids, onChange, lectureSeule = false, libelle = 'Pièces jointes' }: Props) {
  const [fichiers, setFichiers] = useState<VyoraFile[]>([]);
  const [chargement, setChargement] = useState(false);
  const [envoi, setEnvoi] = useState<{ nom: string; pct: number; index: number; total: number } | null>(null);
  const [survol, setSurvol] = useState(false);
  const [vignettes, setVignettes] = useState<Record<string, string>>({});
  const [erreur, setErreur] = useState('');
  const [aSupprimer, setASupprimer] = useState<string | null>(null);
  const saisieRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let annule = false;
    if (!ids.length || !workspaceId) {
      setFichiers([]);
      return;
    }
    setChargement(true);
    void (async () => {
      const { data, error } = await supabase
        .from('vyora_files')
        .select('*')
        .eq('workspace_id', workspaceId)
        .in('id', ids);
      if (annule) return;
      setChargement(false);
      if (error) {
        setErreur(`Lecture des pièces jointes impossible : ${error.message}`);
        return;
      }
      setFichiers((data ?? []) as VyoraFile[]);
    })();
    return () => { annule = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId, ids.join(',')]);

  // Vignettes des images : URL signée récupérée une fois par fichier, pour
  // reconnaître la photo sans l'ouvrir. L'ouverture reste le clic sur la vue.
  useEffect(() => {
    let annule = false;
    for (const f of fichiers) {
      if (f.kind !== 'image' || vignettes[f.id]) continue;
      void signedUrl(f).then((url) => {
        if (!annule) setVignettes((v) => (v[f.id] ? v : { ...v, [f.id]: url }));
      }).catch(() => undefined);
    }
    return () => { annule = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fichiers]);

  const manquants = ids.length - fichiers.length;

  const ajouterFichiers = async (selection: FileList | File[] | null | undefined) => {
    if (!selection || !workspaceId) return;
    const tous = Array.from(selection);
    if (!tous.length) return;
    setErreur('');
    // Même plafond que la lecture (`listePiecesJointes`) : refuser avant
    // l'envoi plutôt que perdre des fichiers après coup.
    const restes = Math.max(0, 20 - ids.length);
    const retenus = tous.slice(0, restes);
    const refuses: string[] = [];
    if (tous.length > restes) {
      refuses.push(`Fiche limitée à 20 pièces jointes : ${tous.length - restes} fichier(s) non ajouté(s).`);
    }
    const nouveaux: string[] = [];
    try {
      for (let i = 0; i < retenus.length; i += 1) {
        const file = retenus[i];
        try {
          const valide = await validate(file);
          const ligne = await upload(workspaceId, valide, {
            onProgress: (pct) => setEnvoi({ nom: file.name, pct, index: i + 1, total: retenus.length }),
          });
          nouveaux.push(ligne.id);
          onChange([...ids, ...nouveaux]);
        } catch (e) {
          refuses.push(e instanceof Error ? e.message : `« ${file.name} » : envoi impossible.`);
        }
      }
    } finally {
      setEnvoi(null);
      if (saisieRef.current) saisieRef.current.value = '';
    }
    if (refuses.length) setErreur(refuses.join('\n'));
  };

  const ouvrir = async (fichier: VyoraFile) => {
    setErreur('');
    try {
      const url = await signedUrl(fichier);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Ouverture impossible.');
    }
  };

  const telecharger = async (fichier: VyoraFile) => {
    setErreur('');
    try {
      const url = await signedUrl(fichier);
      const reponse = await fetch(url);
      if (!reponse.ok) throw new Error(`Téléchargement refusé (${reponse.status}).`);
      const blob = await reponse.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = fichier.original_name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(a.href);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Téléchargement impossible.');
    }
  };

  const supprimer = async (fichier: VyoraFile) => {
    setErreur('');
    try {
      await supprimerFichierApi(fichier);
      setASupprimer(null);
      onChange(ids.filter((id) => id !== fichier.id));
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Suppression impossible.');
    }
  };

  return (
    <div
      className={cn('rounded-xl border bg-white/[0.02] p-3 transition-colors', survol && !lectureSeule ? 'border-dashed border-cyan-400/70 bg-cyan-400/[0.06]' : 'border-white/[0.07]')}
      onDragOver={(e) => { if (!lectureSeule) { e.preventDefault(); setSurvol(true); } }}
      onDragLeave={() => setSurvol(false)}
      onDrop={(e) => { if (!lectureSeule) { e.preventDefault(); setSurvol(false); void ajouterFichiers(e.dataTransfer.files); } }}
    >
      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400">
        <Paperclip size={12} /> {libelle}
        {ids.length > 0 && <span className="text-cyan-300">({ids.length})</span>}
      </p>

      {chargement && <p className="flex items-center gap-2 text-xs text-slate-400"><Loader2 size={13} className="animate-spin" /> Chargement des pièces jointes…</p>}

      {!chargement && fichiers.length === 0 && manquants === 0 && (
        <p className="text-xs text-slate-500">Aucun fichier joint.</p>
      )}

      <ul className="space-y-1.5">
        {fichiers.map((f) => (
          <li key={f.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-2.5 py-1.5">
            {f.kind === 'image' && vignettes[f.id] ? (
              <button type="button" onClick={() => void ouvrir(f)} aria-label={`Voir ${f.original_name} en grand`} className="shrink-0">
                <img src={vignettes[f.id]} alt="" className="h-11 w-11 rounded-lg border border-white/10 object-cover" />
              </button>
            ) : f.kind === 'image' ? <ImageIcon size={15} className="shrink-0 text-cyan-300" /> : <FileText size={15} className="shrink-0 text-slate-400" />}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-medium text-white">{f.original_name}</span>
              <span className="block text-[11px] text-slate-500">
                {(f.extension || '').toUpperCase() || 'fichier'} · {formatTaille(f.size_bytes)} · ajoutée le {dateFr(f.created_at)}
              </span>
            </span>
            <button type="button" className={btnGhost} onClick={() => void ouvrir(f)} aria-label={`Ouvrir ${f.original_name}`}><Eye size={13} /> Ouvrir</button>
            <button type="button" className={btnGhost} onClick={() => void telecharger(f)} aria-label={`Télécharger ${f.original_name}`}><Download size={13} /> Télécharger</button>
            {!lectureSeule && (
              aSupprimer === f.id ? (
                <span className="flex items-center gap-1.5">
                  <span className="text-[11px] text-rose-200">Supprimer définitivement ?</span>
                  <button type="button" className={btnDanger} onClick={() => void supprimer(f)}>Oui, supprimer</button>
                  <button type="button" className={btnGhost} onClick={() => setASupprimer(null)}>Annuler</button>
                </span>
              ) : (
                <button type="button" className={btnDanger} onClick={() => setASupprimer(f.id)} aria-label={`Supprimer ${f.original_name}`}><Trash2 size={13} /> Supprimer</button>
              )
            )}
          </li>
        ))}
      </ul>

      {manquants > 0 && (
        <p className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-amber-200">
          {manquants} pièce(s) jointe(s) introuvable(s) (déjà supprimée(s) du stockage).
          {!lectureSeule && (
            <button type="button" className={btnGhost} onClick={() => onChange(fichiers.map((f) => f.id))}>Nettoyer la fiche</button>
          )}
        </p>
      )}

      {!lectureSeule && workspaceId && (
        <div className="mt-2">
          <input
            ref={saisieRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => void ajouterFichiers(e.target.files)}
          />
          <button type="button" className={btnGhost} onClick={() => saisieRef.current?.click()} disabled={envoi !== null}>
            <Upload size={13} /> {envoi !== null ? `Envoi de « ${envoi.nom} » (${envoi.index}/${envoi.total})…` : 'Ajouter des fichiers'}
          </button>
          {envoi !== null && (
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={envoi.pct} aria-valuemin={0} aria-valuemax={100}>
              <div className={cn('h-full bg-cyan-400 transition-all')} style={{ width: `${envoi.pct}%` }} />
            </div>
          )}
          <p className="mt-1.5 text-[11px] text-slate-500">Plusieurs fichiers à la fois, ou glissez-déposez-les ici. Images, PDF et documents (50 Mo max). Les fichiers sont enregistrés dans le coffre de l’entreprise et restent accessibles après actualisation.</p>
        </div>
      )}

      {!workspaceId && <p className="text-xs text-slate-500">Sélectionnez une entreprise pour joindre des fichiers.</p>}
      {erreur && <p className="mt-2 whitespace-pre-line rounded-lg border border-rose-400/30 bg-rose-400/10 px-2.5 py-1.5 text-xs text-rose-200" role="alert">{erreur}</p>}
    </div>
  );
}
