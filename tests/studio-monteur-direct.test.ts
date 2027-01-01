import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { inputFileKind } from '../src/studio/catalogue/input-files';

/**
 * Garde-fous de l'ESPACE DE TRAVAIL du Studio (refonte UX/UI).
 *
 * Un seul écran de création : bibliothèque verticale de catégories à gauche,
 * colonne de configuration adaptée au modèle (modèles, prompt, références,
 * réglages, devis en crédits, Générer), grande scène d'aperçu et historique.
 * Aucune étape intermédiaire, aucune fiche séparée, aucune URL demandée.
 */
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const monteur = read('../src/studio/MonteurCreation.tsx');
const fileField = read('../src/studio/FileField.tsx');
const parts = read('../src/studio/workspace/parts.tsx');
const library = read('../src/studio/workspace/library.ts');
const preview = read('../src/studio/PreviewStudio.tsx');
const app = read('../src/App.tsx');

describe('Studio — un espace de travail unifié, sans étape intermédiaire', () => {
  it('la route du Studio ouvre directement l’espace de création', () => {
    expect(app).toContain('path="studio" element={<MonteurCreation />}');
    expect(monteur).not.toContain('Étape ');
    // Les zones sont rendues ensemble, sans clic préalable.
    expect(monteur).toContain('data-testid="monteur-selecteur"');
    expect(monteur).toContain('data-testid="studio-composer"');
    expect(monteur).toContain('data-testid="monteur-apercu"');
    expect(monteur).toContain('data-testid="monteur-barre-basse"');
    expect(monteur).toContain('data-testid="studio-history"');
  });

  it('expose une route d’aperçu public qui rend le même composant sans backend', () => {
    expect(app).toContain('path="/apercu-studio"');
    expect(app).toContain("import('./studio/PreviewStudio')");
    expect(preview).toContain('<MonteurCreation preview />');
    expect(monteur).toContain("searchParams.get('apercu') === '1'");
    expect(monteur).toContain('Aperçu visuel du Studio');
  });

  it('la bibliothèque verticale liste les catégories et le tiroir mobile la reprend', () => {
    expect(parts).toContain('data-testid="studio-category"');
    expect(parts).toContain("aria-current={active ? 'true' : undefined}");
    expect(monteur).toContain('<RailContent');
    expect(monteur).toContain('data-testid="studio-rail-mobile"');
    expect(monteur).toContain('data-testid="monteur-basculer-categories"');
    expect(monteur).toContain('aria-expanded={railOpen}');
    // Un clic dans le rail reste dans l'espace : pas de navigation.
    expect(monteur).toContain('const selectEntry = (entryId: string)');
    expect(monteur).toContain('setRailOpen(false)');
    // Les 14 catégories restent visibles, même celles à faible inventaire.
    expect(library).toContain('return TAXONOMY.map((entry) => {');
    expect(library).not.toContain('if (list.length === 0) continue;');
    expect(parts).toContain('data-category-key={entry.categoryId}');
    expect(parts).toContain("data-category-state={entry.preparing ? 'preparing' : 'complete'}");
  });

  it('catalogue réel : 14 catégories, sélection commerciale et statuts distincts', () => {
    expect(monteur).toContain('sorahnex-studio-selection.json');
    expect(monteur).toContain('data-testid="studio-category-count"');
    expect(monteur).toContain('data-testid="studio-category-state"');
    expect(monteur).toContain('data-testid="studio-selection-insuffisante"');
    expect(monteur).toContain('Sélection en préparation');
    expect(monteur).toContain('Aucun modèle fictif n’est ajouté.');
    expect(monteur).not.toContain('PREVIEW_MODELS');
    expect(monteur).not.toContain('PREVIEW_IDS');
    expect(monteur).toContain('<ModelStatusBadge');
    expect(parts).toContain('data-testid="studio-model-status"');
    expect(parts).toContain('data-status={key}');
    expect(parts).not.toContain('>Exemple</span>');
    expect(library).toContain("available: 'Disponible'");
    expect(library).toContain("verification: 'En vérification'");
    expect(library).toContain("soon: 'Bientôt disponible'");
    expect(library).toContain("unavailable: 'Indisponible'");
    expect(library).toContain('export const SELECTION_MIN = 10;');
    expect(library).toContain('export const SELECTION_MAX = 20;');
  });

  it('trois zones sur ordinateur : rail permanent, centre description + aperçu, droite modèles + réglages', () => {
    // Le rail desktop est visible en permanence, sans bouton « Catégories » à ouvrir.
    expect(monteur).toContain('stx-rail stx-scroll hidden w-[248px] shrink-0 flex-col overflow-y-auto px-3 py-4 lg:flex');
    expect(monteur).toContain('lg:grid-cols-[minmax(0,1fr)_minmax(300px,340px)]');
    // Centre : description, références puis aperçu.
    expect(monteur).toContain('order-1 min-w-0 space-y-4 lg:col-start-1 lg:row-start-1');
    expect(monteur).toContain('order-2 min-w-0 space-y-5 lg:col-start-1 lg:row-start-2');
    // Droite : modèle actif, modèles, réglages, devis et génération.
    expect(monteur).toContain('order-3 flex flex-col gap-3.5 lg:sticky lg:top-4 lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:max-h-[calc(100dvh-14rem)] lg:min-h-0 lg:self-start');
    // Mobile : description + aperçu d'abord, puis modèles/réglages, puis historique.
    expect(monteur).toContain('order-4 min-w-0 space-y-3 lg:col-start-1 lg:row-start-3');
    expect(monteur).toContain('data-testid="studio-creation"');
    expect(monteur).toContain('data-testid="studio-prompt"');
    expect(monteur).toContain('data-testid="studio-modele-actif"');
    // Ordre du document : centre (description) → colonne droite (modèles, réglages, devis) → scène → historique.
    const order = ['studio-creation', 'studio-prompt', 'studio-composer', 'studio-modeles', 'studio-reglages', 'monteur-apercu', 'studio-history'];
    for (let index = 1; index < order.length; index += 1) {
      expect(monteur.indexOf(order[index - 1])).toBeLessThan(monteur.indexOf(order[index]));
    }
  });

  it('la description est une grande zone dédiée avec indications et exemples de prompts', () => {
    expect(monteur).toContain('data-testid="studio-prompt"');
    expect(monteur).toContain('minRows={6}');
    expect(monteur).toContain('data-testid="monteur-prompt"');
    expect(monteur).toContain('Exemples de prompts');
    expect(monteur).toContain('data-testid={`studio-inspiration-${inspiration.label}`}');
    expect(monteur).toContain('activeCopy?.placeholder');
    expect(monteur).toContain('activeCopy?.help');
    expect(library).toContain('export function promptCopy(entry: StudioEntry, model?: CatalogueModel | null)');
    // Les exemples ne s'affichent que dans les fonctions vidéo qui ont une description.
    expect(monteur).toContain('{activeEntry.videoMode && (');
  });

  it('le modèle sélectionné reste identifiable sans grandes cartes', () => {
    expect(monteur).toContain('data-testid="studio-modele-actif"');
    expect(monteur).toContain('Modèle sélectionné');
    expect(parts).toContain("'stx-model group flex items-center gap-2.5'");
    expect(monteur).toContain('className="mt-3 grid grid-cols-1 gap-1.5"');
    // Plus de grande carte : la description du modèle n'est pas répétée dans chaque ligne.
    expect(parts).not.toContain('line-clamp-2 text-[11.5px]');
  });

  it('choisir un modèle reconfigure la scène et la configuration, sans fiche', () => {
    expect(monteur).toContain('const selectModel = (modelId: string)');
    expect(monteur).toContain('setSelectedModelId(modelId);');
    expect(parts).toContain('data-testid="monteur-model-card"');
    expect(parts).toContain('aria-pressed={active}');
    expect(parts).toContain('onClick={() => onSelect(model.id)}');
    // Aucun panneau de fiche séparé ne s'ouvre sous la liste.
    expect(monteur).not.toContain('data-testid="monteur-fiche"');
    expect(monteur).not.toContain('function ModelSheet');
    expect(monteur).toContain('{model ? model.name :');
  });
});

describe('Studio — devis, génération et barre mobile', () => {
  it('le devis en crédits et Générer restent accessibles, épinglés en bas de colonne sans masquer les réglages', () => {
    expect(monteur).toContain('<QuotePanel');
    // La colonne droite défile en interne : les réglages restent accessibles au-dessus
    // du bloc devis + Générer, qui ne recouvre jamais le formulaire.
    expect(monteur).toContain('lg:max-h-[calc(100dvh-14rem)]');
    expect(monteur).toContain('lg:overflow-y-auto');
    expect(monteur).not.toContain('lg:sticky lg:bottom-0');
    expect(monteur).not.toContain('xl:sticky xl:bottom-0');
    expect(monteur).toContain('data-testid="monteur-generer"');
    expect(monteur).toContain('Générer · ${creditsLabel}');
    expect(monteur.indexOf('<QuotePanel')).toBeLessThan(monteur.indexOf('data-testid="monteur-generer"'));
  });

  it('la barre mobile reste au-dessus de la navigation et porte aussi Générer', () => {
    expect(monteur).toContain("previewMode ? 'bottom-0' : 'bottom-[var(--nav-basse-hauteur)]'");
    expect(monteur).toContain('data-testid="monteur-generer-mobile"');
    expect(monteur).toContain('fixed inset-x-0 z-30');
  });

  it('aucune mention « renseignez les champs dans la fiche » ni écran vide', () => {
    expect(monteur).not.toMatch(/renseignez les champs/i);
    expect(monteur).not.toMatch(/Renseignez les champs obligatoires dans la fiche/i);
    expect(monteur).toContain('Choisissez un modèle');
  });
});

describe('Studio — entrées média et réglages réels', () => {
  it('la zone média n’existe que pour un modèle qui déclare un fichier', () => {
    expect(monteur).toContain('data-testid="monteur-entree-media"');
    expect(monteur).toContain('{plan.mediaParams.length > 0 && (');
    expect(monteur).toContain('<FileField');
    expect(monteur).toContain("import { FileField } from './FileField'");
  });

  it('aucune URL demandée : les champs média sont des fichiers', () => {
    expect(monteur).not.toContain('type="url"');
    expect(fileField).toContain('type="file"');
    expect(fileField).not.toContain('type="url"');
    expect(fileField).not.toContain('placeholder="https');
    expect(fileField).toContain('Aucune URL à saisir');
    // L'import et le contrat runtime ne sont pas réécrits ici.
    expect(fileField).toContain('uploadUniversalInput');
    expect(monteur).toContain('buildModelParams');
    expect(monteur).toContain('initialDraft');
    expect(library).toContain('validateDraft(model, values)');
  });

  it('le formulaire n’expose que les champs déclarés par la fiche', () => {
    expect(library).toContain('export function formPlan');
    expect(library).toContain('export function durationControl');
    expect(library).toContain('if (!duration) return null;');
    expect(monteur).toContain('durationCtl && (');
    expect(monteur).toContain('plan.extraParams');
    expect(monteur).toContain('plan.promptParam.required');
    expect(parts).toContain('data-testid="monteur-duration"');
    expect(parts).toContain('data-testid={`monteur-param-${param.key}`}');
    // Ordre des réglages : durée, résolution, format d'image, puis options réelles du modèle.
    expect(monteur.indexOf('{durationCtl && (')).toBeLessThan(monteur.indexOf('testId="studio-resolution"'));
    expect(monteur.indexOf('testId="studio-resolution"')).toBeLessThan(monteur.indexOf('testId="studio-format"'));
    expect(monteur.indexOf('testId="studio-format"')).toBeLessThan(monteur.indexOf('primaryExtras.map'));
    // Aucun paramètre inventé : rien n'est ajouté hors des champs de la fiche.
    expect(library).not.toContain('duration_seconds: 5');
  });

  it('un fichier de référence peut être remplacé ou retiré avant l’envoi', () => {
    expect(fileField).toContain('title={`Remplacer le fichier ${param.label}`}');
    expect(fileField).toContain('aria-label={`Remplacer le fichier ${param.label}`}');
    expect(fileField).toContain('aria-label={`Retirer le fichier ${param.label}`}');
    expect(fileField).toContain('Ajouter un autre fichier');
  });

  it('affiche des crédits seulement, jamais un montant monétaire ni un prix', () => {
    expect(parts).toContain('formatCredits');
    expect(parts).toContain('Crédits confirmés au moment de générer');
    for (const source of [monteur, parts, fileField, library]) {
      expect(source).not.toMatch(/€|\$\s?\d/);
      expect(source).not.toMatch(/\b(?:FCFA|USD|EUR|USDT)\b/);
      expect(source).not.toMatch(/muapi|VITE_[A-Z_]*KEY|bearer/i);
    }
  });

  it('reste dans le thème (aucune teinte technique interdite)', () => {
    for (const source of [monteur, parts, fileField]) {
      expect(source).not.toMatch(/\b(?:cyan|sky|blue|slate)-\d{2,3}\b/);
    }
  });
});

describe('classement des champs média — la description ne décide jamais', () => {
  it('un prompt qui parle d’image reste un texte libre, pas un sélecteur de fichier', () => {
    const prompt = { key: 'prompt', label: 'Prompt', type: 'text' as const, required: true, description: 'Text prompt describing the image.' };
    expect(inputFileKind(prompt)).toBeNull();
  });

  it('un réglage de rendu qui parle de vidéo reste un réglage', () => {
    const resolution = { key: 'resolution', label: 'Resolution', type: 'enum' as const, required: false, description: 'Video output resolution.' };
    expect(inputFileKind(resolution)).toBeNull();
  });

  it('les vrais supports sont reconnus par leur clé', () => {
    expect(inputFileKind({ key: 'image_url', label: 'Image URL', type: 'text', required: true })).toBe('image');
    expect(inputFileKind({ key: 'videos_list', label: 'Videos', type: 'array', required: false })).toBe('video');
    expect(inputFileKind({ key: 'audio_url', label: 'Audio URL', type: 'text', required: true })).toBe('audio');
    expect(inputFileKind({ key: 'video_url', label: 'Reference Video', type: 'text', required: true })).toBe('video');
  });
});
