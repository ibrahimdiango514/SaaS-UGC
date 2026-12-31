import { describe, it, expect } from 'vitest';
import { declaredCapabilities } from '../supabase/functions/studio-runtime/audit';

/**
 * Aperçu administratif des capacités déclarées : chaque valeur provient de la
 * fiche officielle du modèle. Aucun nom de champ ne « devine » une capacité.
 */
const schema = (properties: Record<string, unknown>, required: string[] = []) => ({
  schemas: { input_data: { type: 'object', required, properties } },
});

describe('declaredCapabilities (aperçu admin fondé sur les déclarations)', () => {
  it('lit les emplacements, durées et résolutions déclarés', () => {
    const caps = declaredCapabilities({ input_schema: schema({
      prompt: { type: 'string', minLength: 1 },
      image: { type: 'string', field: 'image' },
      duration: { type: 'number', enum: [5, 10] },
      resolution: { type: 'string', enum: ['480p', '720p', '1080p'] },
      seed: { type: 'integer', minimum: 0 },
    }, ['prompt']) });
    expect(caps).toMatchObject({
      image_input: true, video_input: false, audio_input: false, text_input: true,
      durations: [5, 10], resolutions: ['480p', '720p', '1080p'],
      parameters: 5, required_parameters: ['prompt'],
    });
  });

  it('développe une plage de durées déclarée bornée et lit la résolution par défaut déclarée', () => {
    const caps = declaredCapabilities({ input_schema: schema({
      duration: { type: 'number', minimum: 2, maximum: 6, step: 2 },
      resolution: { type: 'string', default: '720p' },
    }) });
    expect(caps?.durations).toEqual([2, 4, 6]);
    expect(caps?.resolutions).toEqual(['720p']);
  });

  it('n’invente rien depuis les noms de champs', () => {
    const caps = declaredCapabilities({ input_schema: schema({
      video: { type: 'string' },
      duration_seconds: { type: 'number', enum: [3, 7] },
      reference_audio_url: { type: 'string', format: 'uri' },
    }) });
    // Une chaîne nommée « video » sans emplacement déclaré n’est pas une entrée vidéo ;
    // « duration_seconds » n’est pas la propriété `duration` déclarée lue par l’audit ;
    // un champ URL n’est pas un téléversement déclaré ni un texte libre.
    expect(caps).toMatchObject({
      image_input: false, video_input: false, audio_input: false, text_input: true,
      durations: null, resolutions: null, parameters: 3, required_parameters: [],
    });
  });

  it('retourne null sans schéma exploitable', () => {
    expect(declaredCapabilities({})).toBeNull();
    expect(declaredCapabilities({ input_schema: null })).toBeNull();
    expect(declaredCapabilities({ input_schema: { schemas: {} } })).toBeNull();
  });
});
