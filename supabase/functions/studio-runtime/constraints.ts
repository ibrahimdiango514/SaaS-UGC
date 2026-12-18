import type { Json } from './core.ts';

export type ParamRule = {
  when: string;
  match: (v: string) => boolean;
  target: string;
  allowed?: string[];
  forbidden?: string[];
  reason: string;
};

/** Règles déclarées par les descriptions MuAPI, jamais un tarif ni un coût. */
export function paramRules(provider: string): ParamRule[] {
  const rules: ParamRule[] = [];
  const add = (
    when: string,
    match: (v: string) => boolean,
    target: string,
    constraint: { allowed?: string[]; forbidden?: string[] },
    reason: string,
  ) => rules.push({ when, match, target, ...constraint, reason });
  const eq = (...values: string[]) => (v: string) => values.includes(v);

  if (provider === 'pixverse-v4.5-i2v' || provider === 'pixverse-v4.5-t2v') {
    add('duration', eq('8'), 'resolution', { forbidden: ['1080p'] },
      'La durée de 8 s n’est pas prise en charge en 1080p.');
  }
  if (provider === 'minimax-h3-max-reference-to-video' || provider === 'minimax-h3-max-turbo-text-to-video') {
    add('prompt_expansion_mode', eq('disabled', 'quality'), 'resolution', { allowed: ['1080p'] },
      'Ce mode d’extension de prompt n’est disponible qu’en 1080p.');
  }
  if (provider === 'happywan-prime-extend' || provider === 'happywan-prime-reference-to-video') {
    add('dynamic_range', eq('hdr'), 'resolution', { allowed: ['4K'] },
      'La plage HDR n’est disponible qu’en 4K.');
  }
  if (provider === 'seedance-2.5-omni-reference' || provider === 'seedance-2.5-text-to-video') {
    add('draft', eq('true'), 'resolution', { allowed: ['480p'] },
      'Un brouillon doit être généré en 480p.');
    add('draft_request_id', v => v.length > 0, 'resolution', { allowed: ['1080p', '4k'] },
      'La finalisation d’un brouillon se fait en 1080p ou 4K.');
    add('draft_request_id', v => v.length > 0, 'draft', { forbidden: ['true'] },
      'Un brouillon et sa finalisation ne peuvent pas être demandés ensemble.');
  }
  if (provider === 'suno-create-music' || provider === 'suno-extend-music' || provider === 'suno-remix-music') {
    add('max_mode', eq('true'), 'custom_mode', { allowed: ['true'] },
      'Le mode max n’est disponible qu’en mode personnalisé.');
    add('max_mode', eq('true'), 'model', { allowed: ['V6', 'V6_MINI', 'V6_WILD', 'V6_1', 'V6_1_WILD'] },
      'Le mode max n’est disponible que sur les modèles Suno V6.');
    add('persona_model', eq('voice_persona'), 'model', { allowed: ['V5', 'V5_5', 'V6', 'V6_MINI', 'V6_WILD'] },
      'Une persona vocale exige un modèle Suno V5 ou V6 compatible.');
  }
  if (provider === 'qwen2-1-image-to-image' || provider === 'qwen2-1-text-to-image') {
    add('background', eq('transparent'), 'output_format', { forbidden: ['jpeg'] },
      'Le format JPEG ne prend pas en charge la transparence.');
  }
  if (/^gpt-image-2/.test(provider)) {
    add('aspect_ratio', eq('auto'), 'resolution', { allowed: ['1K'] },
      'Le ratio automatique n’est convertible qu’en 1K.');
    add('aspect_ratio', eq('1:1'), 'resolution', { forbidden: ['4K'] },
      'Le ratio 1:1 n’est pas convertible en 4K.');
  }
  return rules;
}

export function checkParamRules(
  provider: string,
  params: Json,
): { ok: true } | { ok: false; field: string; reason: string } {
  const text = (v: unknown): string | null => v === undefined || v === null || v === ''
    ? null
    : (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? String(v) : null);
  for (const rule of paramRules(provider)) {
    const when = text(params[rule.when]);
    if (when === null || !rule.match(when)) continue;
    const target = text(params[rule.target]);
    if (target === null) continue;
    if (rule.allowed && !rule.allowed.includes(target)) return { ok: false, field: rule.target, reason: rule.reason };
    if (rule.forbidden && rule.forbidden.includes(target)) return { ok: false, field: rule.target, reason: rule.reason };
  }
  return { ok: true };
}
