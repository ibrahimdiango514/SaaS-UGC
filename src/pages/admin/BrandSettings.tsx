import { useState } from 'react';
import { Check, Palette, RotateCcw } from 'lucide-react';
import { Badge, Button, Card, CardHeader, Input } from '../../components/ui';
import { DEFAULT_BRAND, hexToRgbTriple, isHexColor, type BrandIdentity } from '../../lib/brand';
import { AideFonction } from '../../components/HelpHint';

/**
 * Réglage de l'identité de marque (couleur principale + secondaire).
 *
 * La prévisualisation ci-dessous est calculée en direct depuis les couleurs
 * choisies. L'enregistrement passe par la RPC admin existante
 * (`reelora_admin_set_setting`, auditée) dans la clé `brand_identity`, puis
 * la configuration est relue publiquement par toute l'application au
 * chargement (fonction filtrée `sorahnex_public_brand_identity`) et
 * appliquée aux variables CSS du design system — un seul système centralisé,
 * aucune page ne code sa propre couleur de marque.
 */
const PRESETS: Array<{ label: string; primary: string; secondary: string }> = [
  { label: 'Cyan SORAHNEX', primary: '#22d3ee', secondary: '#2dd4bf' },
  { label: 'Violet Grow', primary: '#a78bfa', secondary: '#8b5cf6' },
  { label: 'Turquoise profond', primary: '#14b8a6', secondary: '#0ea5e9' },
  { label: 'Bleu nuit', primary: '#38bdf8', secondary: '#818cf8' },
];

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
  initial, busy, onSave,
}: {
  initial: BrandIdentity | null;
  busy: boolean;
  onSave: (brand: BrandIdentity) => void;
}) {
  const [primary, setPrimary] = useState(initial?.primary ?? DEFAULT_BRAND.primary);
  const [secondary, setSecondary] = useState(initial?.secondary ?? DEFAULT_BRAND.secondary);
  const valid = isHexColor(primary) && isHexColor(secondary);
  const dirty = !initial || primary.toLowerCase() !== initial.primary || secondary.toLowerCase() !== initial.secondary;

  const submit = () => {
    if (!valid) return;
    const brand = { primary: primary.toLowerCase(), secondary: secondary.toLowerCase() };
    if (!window.confirm(
      `Appliquer la nouvelle identité de marque ?\n\nCouleur principale : ${brand.primary}\nCouleur secondaire : ${brand.secondary}\n\nElle sera enregistrée dans la configuration de la plateforme (journalisée) et appliquée à l’ensemble du SaaS au prochain chargement de chaque page.`,
    )) return;
    onSave(brand);
  };

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title="Identité de marque — couleurs"
          description="Couleur principale et secondaire de SORAHNEX, appliquées par le design system centralisé (variables CSS) sur la vitrine et les espaces. Studio et Business Grow gardent leurs accents d’espace dédiés."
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
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button type="button" onClick={submit} disabled={!valid || !dirty || busy} loading={busy} icon={<Palette size={15} />}>
                Enregistrer et appliquer
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={!dirty || busy}
                onClick={() => { setPrimary(DEFAULT_BRAND.primary); setSecondary(DEFAULT_BRAND.secondary); }}
                icon={<RotateCcw size={14} />}
              >
                Revenir à la palette par défaut (aperçu)
              </Button>
            </div>
            {!valid && <p className="text-xs text-rose-300" role="alert">Les deux couleurs doivent être des codes hexadécimaux valides (#RRGGBB, 6 chiffres).</p>}
            <AideFonction
              utilite="Changer la couleur principale de SORAHNEX partout (vitrine, Studio, Grow, administration) sans toucher au code ni déployer."
              probleme="Sans ce réglage central, chaque page avait sa propre couleur et l’identité visuelle dérivait au fil des écrans."
              usage="Choisissez un préréglage ou deux couleurs sur mesure, vérifiez l’aperçu, puis enregistrez : la confirmation résume les valeurs avant écriture. L’application est effective au prochain chargement de chaque page ; l’enregistrement est journalisé."
              limites="Seules les couleurs sont configurables ici : le logo et le favicon restent les fichiers de marque du dépôt (aucune téléversée de logo n’est exposée). Les accents propres à Grow (violet) demeurent distincts de la couleur principale."
            />
          </div>

          {/* Prévisualisation en direct */}
          <div>
            <p className="field-label">Aperçu en direct</p>
            <div
              className="mt-2 overflow-hidden rounded-2xl border border-white/10"
              style={{ ['--vy-accent' as string]: valid ? hexToRgbTriple(primary) : hexToRgbTriple(DEFAULT_BRAND.primary), ['--vy-accent-2' as string]: valid ? hexToRgbTriple(secondary) : hexToRgbTriple(DEFAULT_BRAND.secondary) }}
              aria-label="Aperçu de la marque avec les couleurs choisies"
            >
              <div className="bg-[#04070b] p-4">
                <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                  <span className="font-display text-sm font-bold tracking-[0.14em] text-white">SORAHNEX</span>
                  <span className="rounded-full px-3 py-1.5 text-[11px] font-semibold text-[#03202b]" style={{ background: `linear-gradient(120deg, ${valid ? primary : DEFAULT_BRAND.primary}, ${valid ? secondary : DEFAULT_BRAND.secondary})` }}>
                    Commencer
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 pt-4">
                  <div className="rounded-xl border border-white/[0.09] bg-white/[0.03] p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.16em]" style={{ color: valid ? primary : DEFAULT_BRAND.primary }}>Studio</p>
                    <p className="mt-1 text-[12px] leading-relaxed text-gris-300">Boutons, liens actifs et survols utilisent la couleur principale.</p>
                  </div>
                  <div className="rounded-xl border border-white/[0.09] bg-white/[0.03] p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.16em]" style={{ color: valid ? secondary : DEFAULT_BRAND.secondary }}>Accents</p>
                    <p className="mt-1 text-[12px] leading-relaxed text-gris-300">Dégradés et halos utilisent le couple principal/secondaire.</p>
                  </div>
                </div>
                <div className="mt-3 h-2 rounded-full" style={{ background: `linear-gradient(90deg, ${valid ? primary : DEFAULT_BRAND.primary}, ${valid ? secondary : DEFAULT_BRAND.secondary})` }} aria-hidden="true" />
              </div>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-gris-500">
              Valeurs actuelles enregistrées : {initial ? `${initial.primary} · ${initial.secondary}` : 'aucune — palette par défaut du design system (#22d3ee · #2dd4bf)'}
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}
