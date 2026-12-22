/**
 * SORAHNEX Studio — espace de création unique.
 *
 * UN écran de travail, pas un catalogue avec un formulaire :
 *  - colonne gauche permanente (repliable sur téléphone) : catégories en
 *    accordéon, modèles de la catégorie ouverte juste dessous, puis le format ;
 *  - zone centrale : aperçu du résultat et entrée média du modèle choisi,
 *    visible immédiatement ;
 *  - barre basse : prompt, paramètres essentiels (durée, résolution…), rappel
 *    des crédits et bouton Générer.
 *
 * Choisir un modèle reconfigure le centre et la barre basse : aucun panneau ne
 * s'ouvre sous la liste, rien n'est dupliqué. Les entrées média passent par
 * `FileField` (stockage privé, `storage://…`) et le contrat de payload reste
 * celui de `catalogue/payload.ts` : ce fichier ne réimplémente ni l'import ni
 * la validation côté serveur.
 *
 * Aucun prix monétaire, aucun nom de fournisseur, aucune clé : le catalogue
 * est un fichier statique généré par `scripts/build-studio-catalogue.mjs`.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle, ArrowLeft, Check, ChevronDown, Clock3, Coins, CreditCard,
  FileAudio, FileImage, FileText, FileVideo, ImagePlus, Film, Loader2,
  Search, ShieldCheck, SlidersHorizontal, Sparkles, Upload, Wand2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { uploadUniversalInput } from '../lib/api';
import { validate as validateFile, upload as uploadFile } from '../files/api';
import { listPublishedModels } from './runtime/client';
import { CATEGORIES as TAXONOMY, canonicalCategoryOf, categoryLabel } from './catalogue/categories';
import type {
  CatalogueDuration, CatalogueFile, CatalogueModel, CatalogueParam,
} from './catalogue/types';
import {
  durationValueLabel, formatCredits, initialValues,
  validateDraft, type DraftValues, type FieldValue,
} from './catalogue/payload';
import { FileField } from './FileField';
import {
  declaredPublicLink, inputFileKind, inputFileParams, missingRequiredFiles, publicLinkParams,
  referenceVideoStatus, storageRefs,
} from './catalogue/input-files';


/** Formats proposés quand aucun modèle n'est choisi : les quatre usuels. */
const FORMATS_USUELS = ['16:9', '9:16', '1:1', '4:5'];

/**
 * Plafond d'affichage du Studio vidéo. Les modèles qui déclarent plus restent
 * dans le catalogue, marqués « hors Studio vidéo » : aucun curseur ne dépasse
 * 30 s ici, quelle que soit la borne de la fiche.
 */
const DUREE_STUDIO_MAX = 30;

/**
 * Modes de création vidéo, déduits des champs RÉELLEMENT déclarés par chaque
 * fiche (aucun mode n'est inventé : un modèle n'apparaît dans un mode que s'il
 * accepte l'entrée correspondante).
 */
interface ModeVideo {
  id: string;
  label: string;
  test: (model: CatalogueModel) => boolean;
}

const MODES_VIDEO: ModeVideo[] = [
  { id: 'tout', label: 'Tout', test: () => true },
  {
    id: 'animer', label: 'Animer une image',
    test: (model) => model.params.some((param) => param.key === 'image_url') && !model.params.some((param) => param.key === 'last_image'),
  },
  {
    id: 'debut-fin', label: 'Début et fin',
    test: (model) => model.params.some((param) => param.key === 'last_image'),
  },
  {
    id: 'reference', label: 'Utiliser une référence',
    test: (model) => model.params.some((param) => ['images_list', 'image_urls', 'reference_images'].includes(param.key)),
  },
  {
    id: 'modifier', label: 'Modifier une vidéo',
    test: (model) => model.params.some((param) => ['video_url', 'input_video', 'mask_video_url'].includes(param.key))
      && !/extend/i.test(model.id),
  },
  {
    id: 'prolonger', label: 'Prolonger une vidéo',
    test: (model) => /extend/i.test(model.id) || model.params.some((param) => /^extend(_times)?$/i.test(param.key)),
  },
];


function availabilityTone(status: CatalogueModel['availability']['status']): string {
  if (status === 'public') return 'border-emerald-400/25 bg-emerald-400/[0.07] text-emerald-200';
  if (status === 'coming_soon') return 'border-[#FF8A3D]/30 bg-[#FF8A3D]/[0.08] text-[#FFC49B]';
  return 'border-[#FB7185]/30 bg-[#FB7185]/[0.08] text-[#FFC2CE]';
}

function availabilityLabel(model: CatalogueModel): string {
  switch (model.availability.status) {
    case 'public': return 'Disponible';
    case 'coming_soon': return 'Bientôt';
    case 'disabled': return 'Désactivé';
    default: return 'À vérifier';
  }
}

/** Le prompt est un champ texte de la fiche, jamais un champ média. */
function promptParamDe(model: CatalogueModel): CatalogueParam | null {
  // Un vrai champ de description, reconnu par sa clé : « audio_url » ou
  // « video_url » ne deviennent jamais le prompt de la barre basse.
  return model.params.find((param) => /^(prompt|text|texte|description|script|instruction|instructions)$/i.test(param.key) && param.type === 'text')
    ?? null;
}

/** Paramètres « essentiels » de la barre basse : format, résolution, mode. */
function parametreEssentielDe(model: CatalogueModel, motif: RegExp): CatalogueParam | null {
  return model.params.find((param) => param.type === 'enum' && motif.test(param.key)) ?? null;
}

/* ------------------------------------------------------------------ champs */

const CHAMP_BASE = 'w-full rounded-xl border border-white/12 bg-black/35 px-3 py-2.5 text-[13px] text-[#F7F2FA] outline-none transition placeholder:text-white/25 focus:border-[#F0389E]/70 focus:ring-2 focus:ring-[#F0389E]/20 min-h-11';

function FieldInput({ param, value, error, onChange }: {
  param: CatalogueParam;
  value: FieldValue | undefined;
  error?: string;
  onChange: (value: FieldValue) => void;
}) {
  // Fichiers d'abord : image, vidéo ou audio → sélecteur de fichier, jamais d'URL.
  const fileKind = inputFileKind(param);
  if (fileKind) {
    const multiple = param.type === 'array';
    // Un champ média est un FICHIER : son nom catalogue (« Audio URL ») ne
    // décrit pas ce qu'on demande. Le libellé visible parle du fichier.
    const libelleFichier = { image: 'Image', video: 'Vidéo', audio: 'Audio' }[fileKind];
    const stored = Array.isArray(value) ? value.map(String) : value ? String(value) : multiple ? [] : '';
    return (
      <FileField
        param={{ ...param, label: `${libelleFichier} — fichier importé` }}
        value={stored}
        error={error}
        multiple={multiple}
        onChange={(next) => onChange(next as FieldValue)}
      />
    );
  }
  // Un champ média que la fiche déclare « lien public » n'est jamais saisi ici.
  if (declaredPublicLink(param)) {
    return (
      <div data-testid="monteur-lien-public" className="rounded-xl border border-[#FF8A3D]/25 bg-[#FF8A3D]/[0.06] p-3">
        <p className="text-[12px] font-medium text-[#FFD1B3]">{param.label}</p>
        <p className="mt-1 text-[11px] leading-relaxed text-[#FFD1B3]/80">
          Cette fiche attend un lien public fourni par le fournisseur. Le Studio n’accepte aucune URL : le modèle est
          proposé en lecture seule, sans génération, tant que ce champ reste obligatoire.
        </p>
      </div>
    );
  }

  const inputId = `champ-${param.key}`;
  const describedBy = error ? `${inputId}-erreur` : undefined;
  const label = (
    <span className="flex items-baseline justify-between gap-2">
      <label htmlFor={inputId} className="text-[12px] font-medium text-[#E9E0F1]">
        {param.label}
        {param.required ? <span aria-hidden="true" className="ml-1 text-[#FF8A3D]">*</span> : null}
      </label>
      <span className="shrink-0 text-[9.5px] uppercase tracking-[0.12em] text-white/30">{param.type}</span>
    </span>
  );

  if (param.type === 'boolean') {
    return (
      <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5">
        <label htmlFor={inputId} className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-[12px] text-[#E9E0F1]">
          <span>{param.label}{param.required ? <span className="ml-1 text-[#FF8A3D]">*</span> : null}</span>
          <input
            id={inputId}
            type="checkbox"
            checked={value === true}
            onChange={(event) => onChange(event.target.checked)}
            className="h-5 w-5 accent-[#F0389E]"
          />
        </label>
        {param.description ? <p className="mt-1 text-[10.5px] leading-relaxed text-white/35">{param.description}</p> : null}
        {error ? <p id={describedBy} className="mt-1 text-[11px] text-[#FFC2CE]">{error}</p> : null}
      </div>
    );
  }

  if (param.type === 'enum') {
    return (
      <div>
        {label}
        <select
          id={inputId}
          value={value === undefined || value === null ? '' : String(value)}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.value)}
          className={`mt-1.5 ${CHAMP_BASE}`}
        >
          <option value="">— Choisir une valeur —</option>
          {(param.options ?? []).map((option) => (
            <option key={String(option)} value={String(option)}>{String(option)}</option>
          ))}
        </select>
        {error ? <p id={describedBy} className="mt-1 text-[11px] text-[#FFC2CE]">{error}</p> : null}
      </div>
    );
  }

  if (param.type === 'array' || param.type === 'object') {
    const text = Array.isArray(value) ? value.join('\n') : value === null || value === undefined ? '' : String(value);
    return (
      <div>
        {label}
        <textarea
          id={inputId}
          rows={3}
          value={text}
          aria-describedby={describedBy}
          placeholder={param.type === 'array' ? 'Une valeur par ligne (ou séparées par des virgules)' : '{ "clé": "valeur" }'}
          onChange={(event) => onChange(event.target.value)}
          className={`mt-1.5 resize-y font-mono text-[12px] ${CHAMP_BASE}`}
        />
        {error ? <p id={describedBy} className="mt-1 text-[11px] text-[#FFC2CE]">{error}</p> : null}
      </div>
    );
  }

  // Jamais d'URL : les champs média sont traités plus haut, le reste est du texte.
  const inputType = param.type === 'int' || param.type === 'number' ? 'number' : 'text';
  return (
    <div>
      {label}
      <input
        id={inputId}
        type={inputType}
        value={value === undefined || value === null ? '' : String(value)}
        aria-describedby={describedBy}
        step={param.type === 'int' ? 1 : param.step ?? 'any'}
        min={param.min}
        max={param.max}
        inputMode={param.type === 'int' || param.type === 'number' ? 'numeric' : undefined}
        placeholder={param.default !== undefined ? `Valeur par défaut : ${String(param.default)}` : ''}
        onChange={(event) => onChange(event.target.value)}
        className={`mt-1.5 ${CHAMP_BASE}`}
      />
      {param.description ? <p className="mt-1 text-[10.5px] leading-relaxed text-white/35">{param.description}</p> : null}
      {error ? <p id={describedBy} className="mt-1 text-[11px] text-[#FFC2CE]">{error}</p> : null}
    </div>
  );
}

/**
 * Durée : le bloc n'apparaît que si la fiche en déclare une.
 *
 * Le curseur suit la plage RÉELLE du modèle, plafonnée à 30 s : au-delà, la
 * fiche reste dans le catalogue mais l'option n'est pas proposée dans le
 * Studio vidéo. Aucune valeur n'est inventée entre deux options déclarées.
 */
function DurationStrip({ duration, value, onChange }: {
  duration: CatalogueDuration;
  value: FieldValue | undefined;
  onChange: (value: number) => void;
}) {
  const unite = duration.unit === 'images' ? 'images' : 's';
  const plafonne = duration.kind === 'range' && (duration.max ?? 0) > DUREE_STUDIO_MAX;
  const maxAffiche = duration.max !== undefined ? Math.min(duration.max, DUREE_STUDIO_MAX) : DUREE_STUDIO_MAX;
  const optionsAffichees = (duration.options ?? []).filter((option) => option <= DUREE_STUDIO_MAX);
  const courant = typeof value === 'number' ? value : Number(value);
  const sur = Number.isFinite(courant)
    ? Math.min(courant, maxAffiche)
    : Math.min(duration.default, maxAffiche);
  return (
    <div data-testid="monteur-duration" className="min-w-0">
      <p className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.14em] text-white/35">
        <Clock3 size={11} /> {duration.label}
        {duration.required ? <span aria-hidden="true" className="text-[#FF8A3D]">*</span> : null}
      </p>
      {duration.kind === 'range' ? (
        <div className="mt-1 flex items-center gap-2">
          <input
            aria-label={`${duration.label}, de ${duration.min} à ${maxAffiche}`}
            type="range"
            min={duration.min}
            max={maxAffiche}
            step={duration.step ?? 1}
            value={sur}
            onChange={(event) => onChange(Number(event.target.value))}
            className="studio-range h-1.5 w-28 cursor-pointer appearance-none rounded-full bg-white/15 accent-[#F0389E]"
          />
          <span className="rounded-md bg-[#F0389E]/15 px-1.5 py-0.5 text-[11px] font-semibold text-[#FFB3D6]">{durationValueLabel(duration, sur)}</span>
        </div>
      ) : (
        <select
          aria-label={duration.label}
          value={sur}
          onChange={(event) => onChange(Number(event.target.value))}
          className="mt-1 min-h-9 rounded-lg border border-white/12 bg-black/40 px-2 text-[12px] text-white outline-none focus:border-[#F0389E]/70"
        >
          {optionsAffichees.map((option) => (
            <option key={option} value={option}>{option} {unite}</option>
          ))}
        </select>
      )}
      {plafonne ? (
        <p className="mt-1 text-[9.5px] leading-snug text-white/30">
          Plage réelle {duration.min}–{duration.max} s · Studio limité à {DUREE_STUDIO_MAX} s.
        </p>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------- page */

export default function MonteurCreation() {
  const navigate = useNavigate();
  const { workspaceId, quota } = useAuth();
  const solde = quota?.credits ?? 0;
  const [models, setModels] = useState<CatalogueModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  // Identifiants publiés par le serveur, ou `null` tant que la liste n'est pas
  // connue. Aucun modèle n'est affiché avant cette réponse : le catalogue
  // statique sert de fiche, jamais d'autorisation.
  const [publies, setPublies] = useState<Set<string> | null>(null);
  const [publicationError, setPublicationError] = useState('');
  const [query, setQuery] = useState('');
  const [openCategory, setOpenCategory] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [values, setValues] = useState<DraftValues>({});
  const [format, setFormat] = useState(FORMATS_USUELS[1]);
  const [submitted, setSubmitted] = useState(false);
  const [plusDeParams, setPlusDeParams] = useState(false);
  const [colonneOuverte, setColonneOuverte] = useState(false);
  const [modeSelectionne, setModeSelectionne] = useState<string>('tout');
  const [documents, setDocuments] = useState<{ name: string; path: string }[]>([]);
  const [importEnCours, setImportEnCours] = useState(false);
  const [importErreur, setImportErreur] = useState('');
  const [survol, setSurvol] = useState(false);
  const centreRef = useRef<HTMLDivElement | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);
  /** Référence importée dans la zone vide, posée sur le champ du modèle choisi. */
  const importEnAttente = useRef<{ cle: string; ref: string } | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await fetch('/catalogue/sorahnex-studio.json', { signal, headers: { accept: 'application/json' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as CatalogueFile;
      if (!Array.isArray(data.models)) throw new Error('catalogue illisible');
      setModels(data.models);
    } catch {
      if (signal?.aborted) return;
      setLoadError('Le catalogue n’a pas pu être chargé. Réessayez.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  const loadPublication = useCallback(async () => {
    setPublicationError('');
    try {
      const list = await listPublishedModels();
      setPublies(new Set(list.map((entry) => entry.model_id)));
    } catch {
      // Une liste inconnue n'autorise rien : sélecteur vide et message explicite.
      setPublies(new Set());
      setPublicationError('La liste des modèles validés n’a pas pu être chargée. Aucun modèle n’est proposé.');
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    void loadPublication();
    return () => controller.abort();
  }, [load, loadPublication]);

  // Sélection stricte : catalogue statique ∩ modèles publiés par le serveur.
  const modelsValides = useMemo(
    () => (publies ? models.filter((model) => publies.has(model.id)) : []),
    [models, publies],
  );

  const modeActif = MODES_VIDEO.find((mode) => mode.id === modeSelectionne) ?? MODES_VIDEO[0];

  const modelsParCategorie = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('fr');
    const map = new Map<string, CatalogueModel[]>();
    for (const entry of TAXONOMY) {
      map.set(entry.id, modelsValides.filter((model) => {
        if (canonicalCategoryOf(model) !== entry.id) return false;
        if (!modeActif.test(model)) return false;
        if (!needle) return true;
        const haystack = `${model.name} ${model.description} ${model.id} ${entry.label}`
          .toLocaleLowerCase('fr');
        return haystack.includes(needle);
      }));
    }
    return map;
  }, [modelsValides, query, modeActif]);

  // Une seule bibliothèque : une catégorie sans modèle publié n'est jamais
  // affichée. La première catégorie non vide s'ouvre automatiquement.
  const categoriesVisibles = useMemo(
    () => TAXONOMY.filter((entry) => (modelsParCategorie.get(entry.id)?.length ?? 0) > 0),
    [modelsParCategorie],
  );

  useEffect(() => {
    if (!categoriesVisibles.length) return;
    if (!openCategory || !categoriesVisibles.some((entry) => entry.id === openCategory)) {
      setOpenCategory(categoriesVisibles[0].id);
    }
  }, [categoriesVisibles, openCategory]);

  const model = selectedId ? modelsValides.find((model) => model.id === selectedId) ?? null : null;

  // Changer de modèle réinitialise le brouillon et aligne le format déclaré.
  useEffect(() => {
    if (!model) { setValues({}); setSubmitted(false); return; }
    const base = initialValues(model);
    const ratio = parametreEssentielDe(model, /aspect|ratio|format/i);
    const options = (ratio?.options ?? []).map(String);
    // On garde le format déjà choisi s'il existe dans la fiche ; sinon le
    // premier ratio déclaré, sinon le portrait par défaut de la plateforme.
    const retenu = options.find((option) => option === format) ?? options[0] ?? format;
    if (ratio && retenu) base[ratio.key] = retenu;
    // Fichier importé depuis la zone vide : il rejoint le champ RÉEL du modèle.
    const attente = importEnAttente.current;
    if (attente && model.params.some((parametre) => parametre.key === attente.cle)) {
      base[attente.cle] = attente.ref;
      importEnAttente.current = null;
    }
    setFormat(retenu);
    setValues(base);
    setSubmitted(false);
    setPlusDeParams(false);
  }, [selectedId]);

  const durationKey = model?.duration?.field;
  const promptParam = model ? promptParamDe(model) : null;
  const mediaParams = model ? inputFileParams(model) : [];
  const ratioParam = model ? parametreEssentielDe(model, /aspect|ratio|format/i) : null;
  const resolutionParam = model ? parametreEssentielDe(model, /resolution|qualite|quality/i) : null;
  const modeParam = model ? parametreEssentielDe(model, /mode|mouvement|motion|style/i) : null;
  // Champs qui ne tiennent pas dans la barre basse : ils restent saisissables
  // dans « Autres paramètres », jamais masqués ni inventés.
  const resteSaisissable = (param: CatalogueParam) => param.key !== durationKey
    && param.key !== promptParam?.key && inputFileKind(param) === null
    && param.key !== ratioParam?.key && param.key !== resolutionParam?.key && param.key !== modeParam?.key;
  const requiredParams = model ? model.params.filter((param) => param.required && resteSaisissable(param)) : [];
  const optionalParams = model ? model.params.filter((param) => !param.required && resteSaisissable(param)) : [];

  const validation = model ? validateDraft(model, values) : { ok: false, missing: [] as string[], errors: {} as Record<string, string> };
  const missingFiles = model ? missingRequiredFiles(model, values) : [];
  const reference = model ? referenceVideoStatus(model, values) : { declared: false, keys: [], received: [], missing: [] };
  const fichiersChoisis = model
    ? mediaParams.reduce((total, { param }) => total + storageRefs(values[param.key]).length, 0)
    : 0;
  const formatsDisponibles = ratioParam ? (ratioParam.options ?? []).map(String) : FORMATS_USUELS;
  const pretAGenerer = Boolean(model) && validation.ok;

  const setValue = (key: string, value: FieldValue) => {
    setValues((current) => ({ ...current, [key]: value }));
  };

  const choisirFormat = (ratio: string) => {
    setFormat(ratio);
    if (ratioParam) setValue(ratioParam.key, ratio);
  };

  const choisirModele = (id: string) => {
    setSelectedId(id);
    setColonneOuverte(false);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      window.setTimeout(() => centreRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }), 30);
    }
  };

  const generer = () => {
    setSubmitted(true);
    // Sur téléphone, le tiroir des catégories ne doit pas cacher le résultat.
    setColonneOuverte(false);
    centreRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    // Configuration complète : le bouton ouvre la génération RÉELLE avec ce
    // modèle et cette instruction, au lieu de s'arrêter sur un message.
    if (!model || !validation.ok) return;
    const instruction = promptParam ? String(values[promptParam.key] ?? '').trim() : '';
    const requete = new URLSearchParams({ model: model.id });
    if (instruction) requete.set('prompt', instruction.slice(0, 1500));
    navigate(`/app/studio/generation?${requete.toString()}`);
  };

  /**
   * Import universel de la zone de génération : image, vidéo, audio (stockage
   * privé du Studio) et PDF (signature vérifiée puis enregistrement dans
   * `vyora_files`). Le contenu d'un fichier n'est jamais lu comme une consigne.
   */
  const importerFichier = async (fichier: File) => {
    setImportErreur('');
    if (!workspaceId) {
      setImportErreur('Espace de travail indisponible : reconnectez-vous puis réessayez.');
      return;
    }
    if (fichier.size <= 0 || fichier.size > 50 * 1024 * 1024) {
      setImportErreur('Fichier vide ou trop volumineux (50 Mo maximum).');
      return;
    }
    setImportEnCours(true);
    try {
      const nom = fichier.name.toLowerCase();
      if (fichier.type === 'application/pdf' || nom.endsWith('.pdf')) {
        const valide = await validateFile(fichier);
        const ligne = await uploadFile(workspaceId, valide);
        setDocuments((liste) => [...liste, { name: ligne.original_name, path: ligne.storage_path }]);
        return;
      }
      const genre = fichier.type.startsWith('image/') ? 'image'
        : fichier.type.startsWith('video/') ? 'video'
          : fichier.type.startsWith('audio/') ? 'audio' : null;
      if (!genre) {
        setImportErreur('Format non pris en charge : image, vidéo, audio ou PDF.');
        return;
      }
      const cle = genre === 'image' ? 'image_url' : genre === 'video' ? 'video_url' : 'audio_url';
      const cible = modelsValides.find((candidat) => candidat.params.some((parametre) => parametre.key === cle)) ?? null;
      if (!cible) {
        setImportErreur('Aucun modèle disponible n’accepte ce type de fichier pour le moment.');
        return;
      }
      const reference = await uploadUniversalInput(workspaceId, fichier);
      importEnAttente.current = { cle, ref: reference };
      setSelectedId(cible.id);
      setModeSelectionne(genre === 'image' ? 'animer' : 'reference');
    } catch {
      setImportErreur('Import impossible. Vérifiez le format du fichier puis réessayez.');
    } finally {
      setImportEnCours(false);
    }
  };

  const surDepot = (event: React.DragEvent) => {
    event.preventDefault();
    setSurvol(false);
    const fichier = Array.from(event.dataTransfer.files)[0];
    if (fichier) void importerFichier(fichier);
  };

  const surCollage = (event: React.ClipboardEvent) => {
    const fichier = Array.from(event.clipboardData.files)[0];
    if (!fichier) return;
    event.preventDefault();
    void importerFichier(fichier);
  };

  const nomParam = (key: string) => model?.params.find((param) => param.key === key)?.label ?? key;

  return (
    <div data-testid="monteur-creation" className="min-h-[calc(100dvh-4rem)] bg-[#050106] pb-72 text-[#F7F2FA] lg:pb-32">
      <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 -z-10 h-96 bg-[radial-gradient(ellipse_at_15%_-10%,rgba(240,56,158,.20),transparent_60%),radial-gradient(ellipse_at_90%_0%,rgba(139,43,255,.16),transparent_58%)]" />

      <header className="mx-auto flex max-w-[1700px] flex-wrap items-end justify-between gap-3 px-3 pt-5 sm:px-5 lg:px-6">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.24em] text-[#FF8A3D]">
            <Sparkles size={12} /> SORAHNEX · création
          </p>
          <h1 className="mt-1 font-display text-[2.5rem] font-semibold leading-[0.92] tracking-[-0.05em] sm:text-[3.4rem]">
            <span className="bg-gradient-to-r from-[#B879FF] via-[#E0248F] to-[#FF8A3D] bg-clip-text text-transparent">Studio</span>
          </h1>
          <p className="mt-1.5 max-w-md text-[12.5px] leading-relaxed text-white/45">
            Choisissez un mode, déposez vos fichiers, décrivez la scène. Le devis en crédits est arrêté par le serveur avant chaque génération.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <p className="hidden rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-[10px] uppercase tracking-[0.14em] text-white/40 sm:block">
            {loading || publies === null ? '…' : `${modelsValides.length} modèles validés`}
          </p>
          <span data-testid="monteur-solde" className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#F0389E]/30 bg-[#F0389E]/[0.08] px-3 text-[12px] font-semibold text-[#FFB3D6]">
            <Coins size={13} /> {solde} crédits
          </span>
          <Link
            to="/app/credits"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/12 px-3 text-[12px] text-white/75 transition hover:border-white/25 hover:text-white"
          >
            <CreditCard size={13} /> Recharger
          </Link>
          <button
            type="button"
            data-testid="monteur-basculer-categories"
            onClick={() => setColonneOuverte((ouvert) => !ouvert)}
            aria-expanded={colonneOuverte}
            aria-label={colonneOuverte ? 'Fermer la liste des catégories' : 'Choisir une catégorie et un modèle'}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/12 px-3 text-[12px] text-white/75 transition hover:border-white/25 hover:text-white lg:hidden"
          >
            <SlidersHorizontal size={13} /> Catégories
          </button>
          <Link to="/app" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/10 px-3 text-[12px] text-white/70 transition hover:border-white/25 hover:text-white">
            <ArrowLeft size={13} /> Mes espaces
          </Link>
        </div>
      </header>

      <div className="mx-auto mt-4 grid max-w-[1700px] gap-4 px-3 sm:px-5 lg:grid-cols-[290px_minmax(0,1fr)] lg:px-6">
        {/* Colonne gauche : catégories, modèles dessous, format. */}
        <aside
          data-testid="monteur-selecteur"
          className={`${colonneOuverte ? 'pb-4' : 'hidden'} min-w-0 lg:block lg:sticky lg:top-4 lg:max-h-[calc(100dvh-9rem)] lg:self-start lg:overflow-y-auto`}
        >
          {/* Sur téléphone, la colonne remplace l'aperçu : un retour explicite. */}
          <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-1.5 lg:hidden">
            <p className="text-[10.5px] text-white/45">Catégories et modèles</p>
            <button
              type="button"
              onClick={() => setColonneOuverte(false)}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[#F0389E]/40 px-2 text-[11px] text-white/80"
            >
              <ArrowLeft size={11} /> Aperçu
            </button>
          </div>
          {/* Mode de création : chacun n'affiche que les modèles qui acceptent
              réellement l'entrée correspondante. */}
          <div className="mb-3 rounded-2xl border border-white/[0.09] bg-[#0A0512]/80 p-2.5">
            <p className="px-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#FF8A3D]">Mode</p>
            <div className="mt-1.5 flex flex-col gap-0.5">
              {MODES_VIDEO.map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  data-testid="monteur-mode"
                  onClick={() => setModeSelectionne(mode.id)}
                  aria-pressed={modeSelectionne === mode.id}
                  className={`flex min-h-9 w-full items-center justify-between gap-2 rounded-lg px-2 text-left text-[12px] transition ${
                    modeSelectionne === mode.id
                      ? 'bg-[#F0389E]/[0.14] font-medium text-white'
                      : 'text-white/60 hover:bg-white/[0.03] hover:text-white'
                  }`}
                >
                  <span className="min-w-0 truncate">{mode.label}</span>
                  <span className="shrink-0 text-[10px] text-white/30">
                    {modelsValides.filter((candidat) => mode.test(candidat)).length}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-white/[0.09] bg-[#0A0512]/80 p-2.5">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="text-[10.5px] uppercase tracking-wide text-white/35">Modèles</span>
              <span className="flex items-center gap-3">
                <Link to="/app/studio/bibliotheque" className="text-[11px] text-white/50 hover:text-white">Mes fichiers</Link>
                <Link to="/app/studio/boutique" className="text-[11px] text-[#FF8AC0] hover:text-white">Bibliothèque</Link>
              </span>
            </div>
            <label htmlFor="monteur-recherche" className="relative block">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/35" />
              <input
                id="monteur-recherche"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Nom, usage, capacité…"
                className="min-h-10 w-full rounded-lg border border-white/12 bg-black/40 pl-9 pr-3 text-[12.5px] text-white outline-none placeholder:text-white/30 focus:border-[#F0389E]/60"
              />
            </label>

            {loading || publies === null ? (
              <div role="status" className="mt-2 space-y-1.5">
                {[0, 1, 2, 3, 4].map((index) => <div key={index} className="h-9 animate-pulse rounded-lg bg-white/[0.04]" />)}
                <p className="text-[11px] text-white/40">Chargement du catalogue…</p>
              </div>
            ) : publicationError ? (
              <div role="alert" data-testid="monteur-publication-erreur" className="mt-2 rounded-lg border border-[#FB7185]/30 bg-[#FB7185]/[0.06] p-3 text-center">
                <p className="text-[12px] text-[#FFC2CE]">{publicationError}</p>
                <button type="button" onClick={() => void loadPublication()} className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/15 px-3 text-[11.5px] text-white hover:border-white/30">
                  <Loader2 size={12} /> Réessayer
                </button>
              </div>
            ) : loadError ? (
              <div role="alert" className="mt-2 rounded-lg border border-[#FB7185]/30 bg-[#FB7185]/[0.06] p-3 text-center">
                <p className="text-[12px] text-[#FFC2CE]">{loadError}</p>
                <button type="button" onClick={() => void load()} className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/15 px-3 text-[11.5px] text-white hover:border-white/30">
                  <Loader2 size={12} /> Réessayer
                </button>
              </div>
            ) : modelsValides.length === 0 ? (
              <div role="status" data-testid="monteur-catalogue-vide" className="mt-2 rounded-lg border border-[#FF8A3D]/25 bg-[#FF8A3D]/[0.06] p-3 text-center">
                <p className="text-[12px] font-semibold text-[#FFD1B3]">Catalogue en préparation</p>
                <p className="mt-1 text-[11px] leading-5 text-white/45">
                  Aucun modèle n’a encore passé la validation d’accès, de paramètres et de devis.
                  Un modèle n’apparaît ici qu’après cette vérification. Aucune génération n’est possible pour le moment.
                </p>
              </div>
            ) : (
              <div className="mt-2 space-y-0.5">
                {TAXONOMY.map((entry) => {
                  const list = modelsParCategorie.get(entry.id) ?? [];
                  const open = query.trim() ? list.length > 0 : openCategory === entry.id;
                  // Catégorie vide : masquée à l'utilisateur, avec ou sans recherche.
                  if (list.length === 0) return null;
                  return (
                    <section key={entry.id} data-testid="monteur-categorie" className="min-w-0">
                      <button
                        type="button"
                        onClick={() => setOpenCategory(open && !query.trim() ? null : entry.id)}
                        aria-expanded={open}
                        className={`flex min-h-9 w-full items-center justify-between gap-2 rounded-lg px-2 text-left text-[12px] transition ${
                          open ? 'bg-[#F0389E]/[0.10] text-white' : 'text-white/60 hover:bg-white/[0.03] hover:text-white'
                        }`}
                      >
                        <span className="min-w-0 truncate">{entry.label}</span>
                        <span className="flex shrink-0 items-center gap-1.5">
                          <span className="text-[10px] text-white/35">{modelsParCategorie.get(entry.id)?.length ?? 0}</span>
                          <ChevronDown size={13} className={`text-white/40 transition ${open ? 'rotate-180' : ''}`} />
                        </span>
                      </button>
                      {open ? (
                        <ul data-testid="monteur-liste-modeles" className="mb-1 ml-1 max-h-64 space-y-0.5 overflow-y-auto border-l border-[#F0389E]/25 pl-1.5">
                          {list.map((model) => (
                            <li key={model.id}>
                              <button
                                type="button"
                                data-testid="monteur-model-card"
                                onClick={() => choisirModele(model.id)}
                                aria-pressed={model.id === selectedId}
                                className={`flex min-h-8 w-full items-center gap-1.5 rounded-md px-1.5 text-left text-[11.5px] transition ${
                                  model.id === selectedId ? 'bg-[#F0389E]/15 font-medium text-white' : 'text-white/55 hover:bg-white/[0.04] hover:text-white'
                                }`}
                              >
                                <span className="min-w-0 flex-1 truncate">{model.name}</span>
                                <span className={`shrink-0 text-[9px] ${model.availability.status === 'public' ? 'text-emerald-300/80' : 'text-[#FFC49B]'}`}>
                                  {availabilityLabel(model)}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </section>
                  );
                })}
              </div>
            )}
          </div>

          {/* Format : les ratios réellement proposés par le modèle choisi. */}
          <div className="mt-3 rounded-2xl border border-white/[0.09] bg-[#0A0512]/80 p-2.5">
            <p className="px-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#FF8A3D]">Format</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {formatsDisponibles.map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => choisirFormat(ratio)}
                  aria-pressed={format === ratio}
                  className={`min-h-9 min-w-[3.5rem] rounded-lg border px-2 text-[11.5px] font-medium transition ${
                    format === ratio
                      ? 'border-[#F0389E]/60 bg-[#F0389E]/15 text-white'
                      : 'border-white/12 bg-white/[0.02] text-white/55 hover:border-white/25 hover:text-white'
                  }`}
                >
                  {ratio}
                </button>
              ))}
            </div>
            {!ratioParam && model ? (
              <p className="mt-1.5 px-1 text-[10px] leading-4 text-white/30">Ce modèle ne déclare pas de format : le choix sert à l’aperçu.</p>
            ) : null}
          </div>
        </aside>

        {/* Zone centrale : aperçu + entrée média du modèle choisi. */}
        <div ref={centreRef} className="min-w-0 space-y-3 scroll-mt-4">
          <section
            data-testid="monteur-apercu"
            aria-label="Aperçu de la création"
            className="overflow-hidden rounded-2xl border border-white/10 bg-[#08030F]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-3 py-2">
              <div className="flex min-w-0 items-center gap-2">
                <Film size={13} className="shrink-0 text-[#FF8A3D]" />
                <p className="min-w-0 truncate text-[12px] font-medium text-white">
                  {model ? model.name : 'Aucun modèle sélectionné'}
                </p>
                {model ? (
                  <>
                    <span className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] ${availabilityTone(model.availability.status)}`}>
                      {availabilityLabel(model)}
                    </span>
                    <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.03] px-1.5 py-0.5 text-[9px] text-white/50">
                      {categoryLabel(canonicalCategoryOf(model))}
                    </span>
                  </>
                ) : null}
              </div>
              <p className="text-[10px] text-white/35">
                {format} · {model?.duration ? durationValueLabel(model.duration, values[model.duration.field]) : 'durée selon le modèle'}
              </p>
            </div>

            {/* Cadre d'aperçu au format choisi. */}
            <div className="p-3">
              <div
                data-testid="monteur-cadre-apercu"
                style={{ aspectRatio: format.replace(':', ' / ') }}
                className="relative mx-auto flex max-h-[46vh] w-full max-w-[640px] flex-col items-center justify-center gap-2 overflow-hidden rounded-xl border border-dashed border-white/15 bg-[radial-gradient(circle_at_50%_35%,rgba(240,56,158,.10),transparent_65%)] px-4 text-center"
              >
                {model ? (
                  <>
                    <span className="grid h-12 w-12 place-items-center rounded-2xl border border-[#F0389E]/30 bg-[#F0389E]/[0.09] text-[#FFB3D6]">
                      {pretAGenerer ? <Check size={22} /> : <Wand2 size={22} />}
                    </span>
                    <p className="max-w-sm text-[12.5px] font-semibold text-white">
                      {pretAGenerer ? 'Prêt à générer' : 'Votre vidéo apparaîtra ici'}
                    </p>
                    {model.description ? (
                      <p className="line-clamp-3 max-w-md text-[10.5px] leading-4 text-white/40">{model.description}</p>
                    ) : null}
                    <p className="max-w-sm text-[11px] leading-5 text-white/40">
                      {pretAGenerer
                        ? 'Prêt : crédits confirmés au moment de générer.'
                        : 'Complétez la barre du bas pour lancer.'}
                    </p>
                    {model.availability.status !== 'public' ? (
                      <p className="flex items-start gap-1.5 rounded-lg border border-[#FF8A3D]/25 bg-[#FF8A3D]/[0.08] px-2.5 py-1.5 text-left text-[10.5px] leading-4 text-[#FFD1B3]">
                        <AlertTriangle size={12} className="mt-0.5 shrink-0" /> {model.availability.reason}
                      </p>
                    ) : null}
                  </>
                ) : (
                  <>
                    <span className="grid h-12 w-12 place-items-center rounded-2xl border border-white/12 bg-white/[0.03] text-white/40">
                      {importEnCours ? <Loader2 size={22} className="animate-spin" /> : <Upload size={22} />}
                    </span>
                    <p className="text-[12.5px] font-semibold text-white">Choisissez un modèle</p>
                    <p className="max-w-sm text-[11px] leading-5 text-white/40">
                      ou déposez une image, une vidéo, un PDF ou un audio : le Studio sélectionne le modèle compatible.
                    </p>
                  </>
                )}
              </div>
            </div>

            {/* Zone de génération vide : imports réels, aucun aperçu simulé. */}
            {!model ? (
              <div
                className="border-t border-white/10 p-3"
                onDragOver={(event) => { event.preventDefault(); setSurvol(true); }}
                onDragLeave={() => setSurvol(false)}
                onDrop={surDepot}
                onPaste={surCollage}
              >
                <div
                  data-testid="monteur-import-zone"
                  className={`flex flex-col items-center gap-2 rounded-xl border border-dashed px-3 py-4 text-center transition ${
                    survol ? 'border-[#F0389E]/70 bg-[#F0389E]/[0.06]' : 'border-white/12 bg-white/[0.02]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-center gap-1.5">
                    {([
                      { label: 'Image', icone: FileImage },
                      { label: 'Vidéo', icone: FileVideo },
                      { label: 'Audio', icone: FileAudio },
                    ] as const).map(({ label, icone: Icone }) => (
                      <button
                        key={label}
                        type="button"
                        onClick={() => importRef.current?.click()}
                        disabled={importEnCours}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/12 bg-black/30 px-2.5 text-[11.5px] text-white/70 transition hover:border-[#F0389E]/45 hover:text-white disabled:opacity-45"
                      >
                        <Icone size={12} /> {label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => importRef.current?.click()}
                      disabled={importEnCours}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/12 bg-black/30 px-2.5 text-[11.5px] text-white/70 transition hover:border-[#F0389E]/45 hover:text-white disabled:opacity-45"
                    >
                      <FileText size={12} /> PDF
                    </button>
                  </div>
                  <p className="text-[10.5px] leading-4 text-white/35">
                    Glisser-déposer, bouton ou collage (Ctrl+V) · 50 Mo maximum · fichiers conservés dans votre espace privé.
                  </p>
                  <input
                    ref={importRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime,audio/mpeg,audio/wav,audio/ogg,application/pdf"
                    className="sr-only"
                    onChange={(event) => {
                      const fichier = event.target.files?.[0];
                      event.target.value = '';
                      if (fichier) void importerFichier(fichier);
                    }}
                  />
                  {importEnCours ? <p className="text-[10.5px] text-[#FFB3D6]">Import en cours…</p> : null}
                  {importErreur ? <p role="alert" className="text-[11px] text-[#FFC2CE]">{importErreur}</p> : null}
                  {documents.length > 0 ? (
                    <ul className="w-full space-y-1 pt-1 text-left">
                      {documents.map((document) => (
                        <li key={document.path} className="flex items-center gap-2 rounded-lg border border-white/10 bg-black/25 px-2 py-1.5 text-[11px] text-white/65">
                          <FileText size={12} className="shrink-0 text-[#FF8A3D]" />
                          <span className="min-w-0 flex-1 truncate">{document.name}</span>
                          <span className="shrink-0 text-[9.5px] uppercase tracking-wide text-white/30">PDF importé</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </div>
            ) : null}

            {/* Entrée média du modèle : aucune zone si le modèle n'en déclare pas. */}
            {model && mediaParams.length > 0 ? (
              <div data-testid="monteur-entree-media" className="border-t border-white/10 p-3">
                <p className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#FF8A3D]">
                  <ImagePlus size={12} /> Entrées du modèle ({mediaParams.length})
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {mediaParams.map(({ param }) => (
                    <FieldInput
                      key={param.key}
                      param={param}
                      value={values[param.key]}
                      error={submitted ? validation.errors[param.key] : undefined}
                      onChange={(value) => setValue(param.key, value)}
                    />
                  ))}
                </div>
                {reference.declared ? (
                  <p data-testid="monteur-video-reference" className="mt-2 text-[10.5px] text-white/40">
                    Vidéo de référence : {reference.received.length ? `${reference.received.length} fichier(s) prêt(s)` : 'aucun fichier'} · envoi depuis l’espace privé.
                  </p>
                ) : null}
              </div>
            ) : null}
          </section>

          {model && publicLinkParams(model).length ? (
            <p data-testid="monteur-liens-publics" className="rounded-xl border border-[#FF8A3D]/25 bg-[#FF8A3D]/[0.06] px-3 py-2 text-[11px] leading-5 text-[#FFD1B3]">
              Ce modèle attend un lien public fourni par le fournisseur ({publicLinkParams(model).map((param) => param.label).join(', ')}). Le Studio ne demande aucune URL : il reste en lecture seule ici.
            </p>
          ) : null}

          {/* Paramètres qui ne tiennent pas dans la barre basse. */}
          {model && (requiredParams.length > 0 || optionalParams.length > 0) ? (
            <div className="rounded-2xl border border-white/10 bg-[#08030F] px-3 py-2">
              <button
                type="button"
                onClick={() => setPlusDeParams((ouvert) => !ouvert)}
                aria-expanded={plusDeParams}
                data-testid="monteur-plus-parametres"
                className="flex min-h-9 w-full items-center justify-between gap-2 text-left text-[11.5px] text-white/70 transition hover:text-white"
              >
                <span className="flex items-center gap-1.5">
                  <SlidersHorizontal size={12} className="text-[#FB7185]" />
                  Autres paramètres ({requiredParams.length + optionalParams.length})
                  {requiredParams.length ? <span className="text-[#FF8A3D]">· {requiredParams.length} obligatoire(s)</span> : null}
                </span>
                <ChevronDown size={13} className={`transition ${plusDeParams ? 'rotate-180' : ''}`} />
              </button>
              {plusDeParams ? (
                <div data-testid="monteur-parametres" className="mt-2 space-y-3 border-t border-white/10 pt-3">
                  {requiredParams.map((param) => (
                    <FieldInput
                      key={param.key}
                      param={param}
                      value={values[param.key]}
                      error={submitted ? validation.errors[param.key] : undefined}
                      onChange={(value) => setValue(param.key, value)}
                    />
                  ))}
                  {optionalParams.map((param) => (
                    <FieldInput
                      key={param.key}
                      param={param}
                      value={values[param.key]}
                      error={submitted ? validation.errors[param.key] : undefined}
                      onChange={(value) => setValue(param.key, value)}
                    />
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          {submitted && model && !validation.ok ? (
            <div role="alert" data-testid="monteur-erreurs" className="rounded-2xl border border-[#FB7185]/30 bg-[#FB7185]/[0.07] px-3.5 py-3 text-[11.5px] leading-relaxed text-[#FFC2CE]">
              {validation.missing.length ? (
                <p>À compléter : {validation.missing.map(nomParam).join(', ')}.</p>
              ) : null}
              {missingFiles.length ? (
                <p className="mt-1">Fichier obligatoire manquant : {missingFiles.map(nomParam).join(', ')}. Il s’importe depuis votre appareil, aucune URL n’est acceptée.</p>
              ) : null}
              {Object.keys(validation.errors).length ? (
                <p className="mt-1">Certaines valeurs ne respectent pas le type déclaré par la fiche.</p>
              ) : null}
            </div>
          ) : null}

          {submitted && model && validation.ok ? (
            <div data-testid="monteur-confirmation" className="rounded-2xl border border-emerald-400/25 bg-emerald-400/[0.06] px-3.5 py-3 text-[11.5px] leading-relaxed text-emerald-100/85">
              <p className="flex items-center gap-1.5 font-semibold text-emerald-200"><Check size={13} /> Configuration complète</p>
              <p className="mt-1">
                {model.name} · {fichiersChoisis} fichier(s) · {model.duration ? durationValueLabel(model.duration, values[model.duration.field]) : 'durée selon le modèle'} · {format}.
                Le coût en crédits est arrêté par le serveur au moment de générer : aucun montant n’est affiché avant cette confirmation.
              </p>
            </div>
          ) : null}
        </div>
      </div>

      {/* Barre basse : prompt, paramètres essentiels, crédits, Générer. */}
      <div data-testid="monteur-barre-basse" className="fixed inset-x-0 bottom-[4.5rem] z-20 border-t border-white/10 bg-[#070310]/95 backdrop-blur lg:bottom-0 lg:z-30">
        <div className="mx-auto max-w-[1700px] px-3 py-2 sm:px-5 lg:px-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1">
              {model && promptParam ? (
                <>
                  <label htmlFor={`champ-${promptParam.key}`} className="sr-only">{promptParam.label}</label>
                  <textarea
                    id={`champ-${promptParam.key}`}
                    data-testid="monteur-prompt"
                    rows={2}
                    value={values[promptParam.key] === undefined || values[promptParam.key] === null ? '' : String(values[promptParam.key])}
                    onChange={(event) => setValue(promptParam.key, event.target.value)}
                    placeholder={promptParam.required ? `${promptParam.label} — décrivez votre vidéo…` : `${promptParam.label} (facultatif)`}
                    className="min-h-11 w-full resize-none rounded-xl border border-[#F0389E]/40 bg-black/45 px-3 py-2 text-[12.5px] text-white outline-none placeholder:text-white/30 focus:border-[#F0389E]/80 focus:ring-2 focus:ring-[#F0389E]/20"
                  />
                </>
              ) : (
                <p className="flex min-h-11 items-center rounded-xl border border-dashed border-white/12 px-3 text-[12px] text-white/35">
                  {model ? 'Ce modèle n’attend pas de prompt.' : 'Choisissez un modèle.'}
                </p>
              )}
            </div>
            <div className="flex shrink-0 items-end gap-2">
              <button
                type="button"
                data-testid="monteur-generer"
                onClick={generer}
                disabled={!model}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#F0389E] via-[#FB7185] to-[#FF8A3D] px-5 text-[13px] font-semibold text-[#1A0510] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A3D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#070310]"
              >
                <Wand2 size={15} /> Générer
              </button>
            </div>
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-2">
            {/* Le bloc de durée n'existe que si la fiche en déclare une. */}
            {model && (model.duration ? (
              <DurationStrip
                duration={model.duration}
                value={values[model.duration.field]}
                onChange={(value) => setValue(model.duration!.field, value)}
              />
            ) : null)}

            {model && resolutionParam ? (
              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-[0.14em] text-white/35">{resolutionParam.label}</p>
                <select
                  aria-label={resolutionParam.label}
                  value={values[resolutionParam.key] === undefined || values[resolutionParam.key] === null ? '' : String(values[resolutionParam.key])}
                  onChange={(event) => setValue(resolutionParam.key, event.target.value)}
                  className="mt-1 min-h-9 rounded-lg border border-white/12 bg-black/40 px-2 text-[12px] text-white outline-none focus:border-[#F0389E]/70"
                >
                  <option value="">—</option>
                  {(resolutionParam.options ?? []).map((option) => (
                    <option key={String(option)} value={String(option)}>{String(option)}</option>
                  ))}
                </select>
              </div>
            ) : null}

            {model && modeParam ? (
              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-[0.14em] text-white/35">{modeParam.label}</p>
                <select
                  aria-label={modeParam.label}
                  value={values[modeParam.key] === undefined || values[modeParam.key] === null ? '' : String(values[modeParam.key])}
                  onChange={(event) => setValue(modeParam.key, event.target.value)}
                  className="mt-1 min-h-9 max-w-[10rem] rounded-lg border border-white/12 bg-black/40 px-2 text-[12px] text-white outline-none focus:border-[#F0389E]/70"
                >
                  <option value="">—</option>
                  {(modeParam.options ?? []).map((option) => (
                    <option key={String(option)} value={String(option)}>{String(option)}</option>
                  ))}
                </select>
              </div>
            ) : null}

            <div className="ml-auto flex flex-wrap items-center gap-2">
              <span data-testid="monteur-solde-barre" className="inline-flex items-center gap-1.5 rounded-lg border border-[#F0389E]/25 bg-[#F0389E]/[0.07] px-2.5 py-1.5 text-[10.5px] font-semibold text-[#FFB3D6]">
                <Coins size={11} /> Solde {solde} crédits
              </span>
              <Link
                to="/app/credits"
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 px-2.5 py-1.5 text-[10.5px] text-white/65 transition hover:border-white/30 hover:text-white"
              >
                <CreditCard size={11} /> Recharger
              </Link>
              <p data-testid="monteur-credits" className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[10.5px] text-white/50">
                <Coins size={11} className="text-[#FF8A3D]" />
                {formatCredits(null) ?? 'Crédits confirmés au moment de générer'}
              </p>
            </div>
          </div>

          {submitted && model && requiredParams.length > 0 ? (
            <p className="mt-1 flex items-center gap-1.5 text-[10px] text-[#FFC49B]">
              <AlertTriangle size={10} /> Certains champs obligatoires sont dans « Autres paramètres ».
            </p>
          ) : null}
        </div>
      </div>

      <p className="mx-auto mt-4 flex max-w-[1700px] items-center justify-center gap-2 px-3 text-center text-[10px] text-white/25">
        <ShieldCheck size={11} className="text-emerald-400" /> Fichiers importés dans votre espace privé.
      </p>
    </div>
  );
}
