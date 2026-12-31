import { useEffect, useState } from 'react';
import { Check, History, ImagePlus, Palette, RotateCcw, Trash2 } from 'lucide-react';
import { Badge, Button, Card, CardHeader, Input } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { asAppError } from '../../lib/errors';
import { uploadBrandAsset } from '../../lib/api';
import {
  DEFAULT_BRAND, hexToRgbTriple, isHexColor, type BrandHistoryEntry, type BrandIdentity,
} from '../../lib/brand';
import { AideFonction } from '../../components/HelpHint';

/**
 * Réglage complet de l'identité de marque : couleurs, logo, favicon.
 *
 * Les couleurs sont prévisualisées en direct ; le logo et le favicon sont
 * téléversés dans le bucket public `brand-assets` (écriture réservée aux
 * administrateurs par policies RLS). L'enregistrement passe par la RPC admin
 * auditée (clé `brand_identity`, historique des 5 dernières identités
 * inclus pour restauration) et la configuration est relue publiquement par
 * toute l'application au chargement.
 */
const PRESETS: Array<{ label: string; primary: string; secondary: string }> = [
  { label: 'Cyan SORAHNEX', primary: '#22d3ee', secondary: '#2dd4bf' },
  { label: 'Violet Grow', primary: '#a78bfa', secondary: '#8b5cf6' },
  { label: 'Turquoise profond', primary: '#14b8a6', secondary: '#0ea5e9' },
  { label: 'Bleu nuit', primary: '#38bdf8', secondary: '#818cf8' },
];

const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const FAVICON_TYPES = ['image/png', 'image/webp', 'image/x-icon', 'image/vnd.microsoft.icon'];

function extensionOf(file: File): string {
  const byName = file.name.split('.').pop()?.toLowerCase();
  if (byName && /^[a-z0-9]{2,5}$/.test(byName)) return byName === 'jpeg' ? 'jpg' : byName;
  if (file.type.includes('png')) return 'png';
  if (file.type.includes('webp')) return 'webp';
  if (file.type.includes('icon')) return 'ico';
  return 'jpg';
}

function ColorField({
  label, hint, value, onChange,
}: {
  label: string;
  hint: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const valid = isHexColor(value);
  return (
    <div>
      <label className="field-label" htmlFor={`brand-${label}`}>{label}</label>
      <div className="mt-1.5 flex items-center gap-2">
        <input
          id={`brand-${label}`}
          type="color"
          value={valid ? value : '#22d3ee'}
          onChange={(e) => onChange(e.target.value)}
          className="h-11 w-14 shrink-0 cursor-pointer rounded-xl border border-white/10 bg-transparent p-1"
          aria-label={`${label} — sélecteur de couleur`}
        />
        <Input
          value={value}
          onChange={(e) => onChange(e.target.value.trim())}
          placeholder="#22d3ee"
          aria-label={`${label} — code hexadécimal`}
          className="font-mono"
        />
        {valid && <Badge tone="success"><Check size={11} aria-hidden="true" /> Valide</Badge>}
      </div>
      <p className="mt-1.5 text-[11px] leading-relaxed text-gris-500">{hint}</p>
    </div>
  );
}

export function BrandSettingsPanel({
  initial, history, busy, onSave,
}: {
  initial: BrandIdentity | null;
  history: BrandHistoryEntry[];
  busy: boolean;
  onSave: (brand: BrandIdentity) => void;
}) {
  const toast = useToast();
  const [primary, setPrimary] = useState(initial?.primary ?? DEFAULT_BRAND.primary);
  const [secondary, setSecondary] = useState(initial?.secondary ?? DEFAULT_BRAND.secondary);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [faviconFile, setFaviconFile] = useState<File | null>(null);
  const [logoRemoved, setLogoRemoved] = useState(false);
  const [faviconRemoved, setFaviconRemoved] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [faviconPreview, setFaviconPreview] = useState<string | null>(null);

  useEffect(() => () => {
    if (logoPreview?.startsWith('blob:')) URL.revokeObjectURL(logoPreview);
    if (faviconPreview?.startsWith('blob:')) URL.revokeObjectURL(faviconPreview);
  }, [logoPreview, faviconPreview]);

  const colorsValid = isHexColor(primary) && isHexColor(secondary);
  const assetsTouched = Boolean(logoFile || faviconFile || logoRemoved || faviconRemoved);
  const dirty = !initial
    || primary.toLowerCase() !== initial.primary
    || secondary.toLowerCase() !== initial.secondary
    || assetsTouched;

  const pickLogo = (file: File | null) => {
    if (!file) return;
    if (!LOGO_TYPES.includes(file.type)) { toast.warning('Logo : formats acceptés PNG, JPG ou WebP.'); return; }
    if (file.size > 2 * 1024 * 1024) { toast.warning('Logo : 2 Mo maximum.'); return; }
    setLogoFile(file); setLogoRemoved(false);
    setLogoPreview(URL.createObjectURL(file));
  };

  const pickFavicon = (file: File | null) => {
    if (!file) return;
    if (!FAVICON_TYPES.includes(file.type)) { toast.warning('Favicon : formats acceptés PNG, WebP ou ICO.'); return; }
    if (file.size > 256 * 1024) { toast.warning('Favicon : 256 Ko maximum.'); return; }
    setFaviconFile(file); setFaviconRemoved(false);
    setFaviconPreview(URL.createObjectURL(file));
  };

  const submit = async () => {
    if (!colorsValid || uploading) return;
    const brand: BrandIdentity = {
      primary: primary.toLowerCase(),
      secondary: secondary.toLowerCase(),
      logoUrl: logoRemoved ? null : (initial?.logoUrl ?? null),
      faviconUrl: faviconRemoved ? null : (initial?.faviconUrl ?? null),
    };
    const changes: string[] = [];
    if (!initial || brand.primary !== initial.primary || brand.secondary !== initial.secondary) {
      changes.push(`Couleurs : ${brand.primary} / ${brand.secondary}`);
    }
    if (logoFile) changes.push(`Nouveau logo (${logoFile.name})`);
    if (logoRemoved && initial?.logoUrl) changes.push('Retrait du logo téléversé (retour au monogramme intégré)');
    if (faviconFile) changes.push(`Nouveau favicon (${faviconFile.name})`);
    if (faviconRemoved && initial?.faviconUrl) changes.push('Retrait du favicon téléversé (retour au favicon du dépôt)');
    if (!window.confirm(`Enregistrer la nouvelle identité de marque ?\n\n${changes.join('\n') || 'Aucun changement détecté.'}\n\nL’enregistrement est journalisé et appliqué à l’ensemble du SaaS au prochain chargement des pages. L’identité actuelle sera conservée dans l’historique restaurable.`)) return;

    setUploading(true);
    try {
      if (logoFile) brand.logoUrl = await uploadBrandAsset(logoFile, `logo-${Date.now()}.${extensionOf(logoFile)}`);
      if (faviconFile) brand.faviconUrl = await uploadBrandAsset(faviconFile, `favicon-${Date.now()}.${extensionOf(faviconFile)}`);
    } catch (error) {
      toast.error(`Téléversement refusé : ${asAppError(error).message}`);
      setUploading(false);
      return;
    }
    setUploading(false);
    onSave(brand);
    setLogoFile(null); setFaviconFile(null); setLogoRemoved(false); setFaviconRemoved(false);
    setLogoPreview(null); setFaviconPreview(null);
  };

  const restore = (entry: BrandHistoryEntry) => {
    if (!window.confirm(`Restaurer l’identité précédente du ${entry.at ? new Date(entry.at).toLocaleString('fr-FR') : '(date inconnue)'} ?\n\nCouleurs ${entry.primary} / ${entry.secondary}${entry.logoUrl ? ' · avec son logo' : ''}${entry.faviconUrl ? ' · avec son favicon' : ''}.\n\nL’identité actuelle sera à son tour conservée dans l’historique.`)) return;
    onSave({ primary: entry.primary, secondary: entry.secondary, logoUrl: entry.logoUrl ?? null, faviconUrl: entry.faviconUrl ?? null });
  };

  const currentLogo = logoPreview ?? (logoRemoved ? null : initial?.logoUrl ?? null);
  const currentFavicon = faviconPreview ?? (faviconRemoved ? null : initial?.faviconUrl ?? null);

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title="Identité de marque — couleurs, logo, favicon"
          description="Appliquée par le design system centralisé sur la vitrine et les espaces. Studio et Business Grow gardent leurs accents d’espace dédiés."
          action={initial ? <Badge tone="success">Configuration active</Badge> : <Badge tone="neutral">Palette par défaut</Badge>}
        />
        <div className="grid gap-6 p-5 lg:grid-cols-[1fr_1.1fr]">
          <div className="space-y-5">
            <div>
              <p className="field-label">Préréglages cohérents</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => { setPrimary(preset.primary); setSecondary(preset.secondary); }}
                    className="inline-flex min-h-9 items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 text-[11px] font-semibold text-gris-200 transition hover:border-white/30 hover:text-white"
                  >
                    <span className="flex -space-x-1" aria-hidden="true">
                      <span className="h-3.5 w-3.5 rounded-full border border-black/40" style={{ background: preset.primary }} />
                      <span className="h-3.5 w-3.5 rounded-full border border-black/40" style={{ background: preset.secondary }} />
                    </span>
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
            <ColorField
              label="Couleur principale"
              hint="Boutons primaires, accents Studio, éléments interactifs. Format hexadécimal #RRGGBB."
              value={primary}
              onChange={setPrimary}
            />
            <ColorField
              label="Couleur secondaire"
              hint="Dégradés et accents complémentaires (variables --vy-accent-2 du design system)."
              value={secondary}
              onChange={setSecondary}
            />

            <div>
              <p className="field-label">Logo</p>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <span className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-2xl border border-white/12 bg-[#111b27]">
                  {currentLogo
                    ? <img src={currentLogo} alt="Logo actuel" className="h-full w-full object-contain p-1" />
                    : <span className="font-display text-lg font-bold text-brand-100" aria-hidden="true">S</span>}
                </span>
                <div className="space-y-1.5">
                  <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-white/12 bg-white/[0.04] px-3.5 text-xs font-semibold text-white transition hover:bg-white/[0.08]">
                    <ImagePlus size={14} aria-hidden="true" /> {logoFile ? 'Changer le fichier choisi' : initial?.logoUrl ? 'Remplacer le logo' : 'Importer un logo'}
                    <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => pickLogo(e.target.files?.[0] ?? null)} aria-label="Importer un logo (PNG, JPG ou WebP, 2 Mo maximum)" />
                  </label>
                  {(initial?.logoUrl || logoFile) && (
                    <button type="button" onClick={() => { setLogoFile(null); setLogoPreview(null); setLogoRemoved(true); }} className="inline-flex min-h-8 items-center gap-1.5 text-[11px] font-semibold text-rose-200 hover:text-rose-100">
                      <Trash2 size={12} aria-hidden="true" /> Retirer le logo (monogramme intégré)
                    </button>
                  )}
                  <p className="text-[11px] text-gris-500">PNG, JPG ou WebP, 2 Mo maximum. Stockage bucket privé « brand-assets », écriture réservée aux administrateurs.</p>
                </div>
              </div>
            </div>

            <div>
              <p className="field-label">Favicon</p>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-xl border border-white/12 bg-[#111b27]">
                  {currentFavicon
                    ? <img src={currentFavicon} alt="Favicon actuel" className="h-7 w-7 object-contain" />
                    : <span className="text-[10px] font-semibold text-gris-400" aria-hidden="true">.ico</span>}
                </span>
                <div className="space-y-1.5">
                  <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-white/12 bg-white/[0.04] px-3.5 text-xs font-semibold text-white transition hover:bg-white/[0.08]">
                    <ImagePlus size={14} aria-hidden="true" /> {faviconFile ? 'Changer le fichier choisi' : initial?.faviconUrl ? 'Remplacer le favicon' : 'Importer un favicon'}
                    <input type="file" accept="image/png,image/webp,image/x-icon,.ico" className="sr-only" onChange={(e) => pickFavicon(e.target.files?.[0] ?? null)} aria-label="Importer un favicon (PNG, WebP ou ICO, 256 Ko maximum)" />
                  </label>
                  {(initial?.faviconUrl || faviconFile) && (
                    <button type="button" onClick={() => { setFaviconFile(null); setFaviconPreview(null); setFaviconRemoved(true); }} className="inline-flex min-h-8 items-center gap-1.5 text-[11px] font-semibold text-rose-200 hover:text-rose-100">
                      <Trash2 size={12} aria-hidden="true" /> Retirer le favicon téléversé
                    </button>
                  )}
                  <p className="text-[11px] text-gris-500">PNG, WebP ou ICO, 256 Ko maximum. Appliqué à l’onglet du navigateur au prochain chargement.</p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button type="button" onClick={() => void submit()} disabled={!colorsValid || !dirty || busy || uploading} loading={busy || uploading} icon={<Palette size={15} />}>
                Enregistrer et appliquer
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busy || uploading}
                onClick={() => { setPrimary(DEFAULT_BRAND.primary); setSecondary(DEFAULT_BRAND.secondary); }}
                icon={<RotateCcw size={14} />}
              >
                Aperçu palette par défaut
              </Button>
            </div>
            {!colorsValid && <p className="text-xs text-rose-300" role="alert">Les deux couleurs doivent être des codes hexadécimaux valides (#RRGGBB, 6 chiffres).</p>}
          </div>

          <div>
            <p className="field-label">Aperçu en direct</p>
            <div
              className="mt-2 overflow-hidden rounded-2xl border border-white/10"
              style={{ ['--vy-accent' as string]: colorsValid ? hexToRgbTriple(primary) : hexToRgbTriple(DEFAULT_BRAND.primary), ['--vy-accent-2' as string]: colorsValid ? hexToRgbTriple(secondary) : hexToRgbTriple(DEFAULT_BRAND.secondary) }}
              aria-label="Aperçu de la marque avec les couleurs choisies"
            >
              <div className="bg-[#04070b] p-4">
                <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                  <span className="flex items-center gap-2">
                    {currentLogo
                      ? <img src={currentLogo} alt="" className="h-7 w-7 rounded-md object-contain" />
                      : <span className="grid h-7 w-7 place-items-center rounded-md border border-white/15 bg-[#111b27] font-display text-[11px] font-bold text-brand-100">S</span>}
                    <span className="font-display text-sm font-bold tracking-[0.14em] text-white">SORAHNEX</span>
                  </span>
                  <span className="rounded-full px-3 py-1.5 text-[11px] font-semibold text-[#03202b]" style={{ background: `linear-gradient(120deg, ${colorsValid ? primary : DEFAULT_BRAND.primary}, ${colorsValid ? secondary : DEFAULT_BRAND.secondary})` }}>
                    Commencer
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 pt-4">
                  <div className="rounded-xl border border-white/[0.09] bg-white/[0.03] p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.16em]" style={{ color: colorsValid ? primary : DEFAULT_BRAND.primary }}>Studio</p>
                    <p className="mt-1 text-[12px] leading-relaxed text-gris-300">Boutons, liens actifs et survols utilisent la couleur principale.</p>
                  </div>
                  <div className="rounded-xl border border-white/[0.09] bg-white/[0.03] p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.16em]" style={{ color: colorsValid ? secondary : DEFAULT_BRAND.secondary }}>Accents</p>
                    <p className="mt-1 text-[12px] leading-relaxed text-gris-300">Dégradés et halos utilisent le couple principal/secondaire.</p>
                  </div>
                </div>
                <div className="mt-3 h-2 rounded-full" style={{ background: `linear-gradient(90deg, ${colorsValid ? primary : DEFAULT_BRAND.primary}, ${colorsValid ? secondary : DEFAULT_BRAND.secondary})` }} aria-hidden="true" />
              </div>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-gris-500">
              Valeurs enregistrées : {initial ? `${initial.primary} · ${initial.secondary}${initial.logoUrl ? ' · logo téléversé' : ' · monogramme intégré'}${initial.faviconUrl ? ' · favicon téléversé' : ''}` : 'aucune — palette par défaut du design system (#22d3ee · #2dd4bf)'}
            </p>

            {history.length > 0 && (
              <div className="mt-5">
                <p className="field-label flex items-center gap-1.5"><History size={12} aria-hidden="true" /> Identités précédentes (restaurables)</p>
                <ul className="mt-2 space-y-1.5">
                  {history.map((entry, index) => (
                    <li key={`${entry.at}-${index}`} className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2">
                      <span className="flex -space-x-1" aria-hidden="true">
                        <span className="h-4 w-4 rounded-full border border-black/40" style={{ background: entry.primary }} />
                        <span className="h-4 w-4 rounded-full border border-black/40" style={{ background: entry.secondary }} />
                      </span>
                      {entry.logoUrl && <img src={entry.logoUrl} alt="" className="h-6 w-6 rounded object-contain" />}
                      <span className="min-w-0 flex-1 truncate text-[11px] text-gris-400">
                        {entry.at ? new Date(entry.at).toLocaleString('fr-FR') : 'Date inconnue'} · {entry.primary} / {entry.secondary}
                      </span>
                      <Button size="sm" variant="outline" disabled={busy || uploading} onClick={() => restore(entry)}>Restaurer</Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
        <div className="border-t border-white/[0.06] p-5">
          <AideFonction
            utilite="Changer les couleurs, le logo et le favicon de SORAHNEX partout (vitrine, Studio, Grow, administration) sans toucher au code ni déployer."
            probleme="Sans ce réglage central, chaque page avait sa propre couleur et l’identité visuelle dérivait au fil des écrans."
            usage="Choisissez couleurs et fichiers, vérifiez l’aperçu, puis enregistrez : la confirmation résume chaque changement avant écriture. L’application est effective au prochain chargement de chaque page ; l’identité précédente est conservée et restaurable ci-dessus."
            limites="Le SVG n’est pas accepté pour le logo (sécurité) : PNG, JPG ou WebP jusqu’à 2 Mo. Les accents propres à Grow (violet) demeurent distincts de la couleur principale."
          />
        </div>
      </Card>
    </div>
  );
}
