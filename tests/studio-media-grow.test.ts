import { describe, expect, it } from 'vitest';
import {
  briefTitle, mediaKindOf, suggestedCampaignForMedia, studioMediaFromRequests,
  toStudioMediaAttachment, type StudioMediaItem,
} from '../src/business/growth/studioMedia';
import { campaignFromRecord, campaignToData, type Campaign } from '../src/business/marketing/model';
import type { StudioContentRequest } from '../src/studio/runtime/contentRequests';

const WS = '11111111-1111-4111-8111-111111111111';

const request = (surcharge: Partial<StudioContentRequest> = {}): StudioContentRequest => ({
  id: 'req-1',
  user_id: 'user-1',
  workspace_id: WS,
  source: 'business_grow',
  brief: { product: 'Savon', hook: 'Accroche', angle: 'Angle', summary: 'Résumé', source: 'business_grow' },
  status: 'completed',
  linked_job_id: 'job-1',
  linked_file_ids: [],
  note: null,
  created_at: '2026-12-24T10:00:00Z',
  updated_at: '2026-12-24T10:00:00Z',
  ...surcharge,
});

const media = (surcharge: Partial<StudioMediaItem> = {}): StudioMediaItem => ({
  requestId: 'req-1',
  createdAt: '2026-12-24T10:00:00Z',
  title: 'Savon',
  kind: 'video',
  mime: 'video/mp4',
  path: 'studio-outputs/job-1/video.mp4',
  linkedJobStatus: 'succeeded',
  note: null,
  ...surcharge,
});

describe('studioMedia — extraction honnête', () => {
  it('n’inclut que les demandes Grow terminées et leurs sorties fichier', () => {
    const items = studioMediaFromRequests([
      request({ id: 'ok-1', linked_outputs: [{ kind: 'file', mime: 'video/mp4', path: 'p/v.mp4' }, { kind: 'text', text: 'caption' }] }),
      request({ id: 'other-source', source: 'studio', linked_outputs: [{ kind: 'file', mime: 'video/mp4', path: 'p/v.mp4' }] }),
      request({ id: 'not-done', status: 'in_progress', linked_outputs: [] }),
      request({ id: 'blank', linked_outputs: [{ kind: 'file', mime: 'video/mp4' }] }),
    ]);
    expect(items).toHaveLength(1);
    expect(items[0].requestId).toBe('ok-1');
    expect(items[0].kind).toBe('video');
    expect(items[0].path).toBe('p/v.mp4');
  });

  it('classe les mime par type de média', () => {
    expect(mediaKindOf('video/mp4')).toBe('video');
    expect(mediaKindOf('image/png')).toBe('image');
    expect(mediaKindOf('audio/mpeg')).toBe('audio');
    expect(mediaKindOf('application/pdf')).toBe('file');
    expect(mediaKindOf('')).toBe('file');
  });

  it('utilise le produit du brief comme titre, sinon le résumé, sinon une valeur honnête', () => {
    expect(briefTitle(request())).toBe('Savon');
    expect(briefTitle(request({ brief: { summary: 'Résumé sans produit' } }))).toBe('Résumé sans produit');
    expect(briefTitle(request({ brief: {} }))).toBe('Création Studio');
    // Le brief du handoff normalisé ne doit pas être tronqué en moitié.
    expect(briefTitle(request({ brief: { product: 'Un très long produit répété '.repeat(10) } })).length).toBeLessThanOrEqual(120);
  });

  it('suggère une campagne SANS chiffre inventé ni promesse de résultat', () => {
    const suggested = suggestedCampaignForMedia(media());
    expect(suggested.name).toContain('Savon');
    expect(suggested.objective).toContain('vidéo');
    expect(suggested.objective).toContain('Savon');
    expect(suggested.message).toContain('{{contact}}');
    expect(suggested.message).toContain('{{entreprise}}');
    expect(suggested.message).not.toMatch(/\+\s?\d+\s?(%|pourcent|ventes)/i);
  });

  it('sépare métadonnées et contenu média (jamais la clé de stockage)', () => {
    const attachment = toStudioMediaAttachment(media());
    expect(attachment).toMatchObject({ source: 'studio', requestId: 'req-1', kind: 'video', label: 'Savon' });
    expect(attachment).not.toHaveProperty('path');
  });
});

describe('campaignToData / campaignFromRecord — rattachement Studio', () => {
  const base = {
    id: 'c1', name: 'Campagne', objective: 'Annoncer', segmentId: '', channel: 'whatsapp' as const,
    status: 'brouillon' as const, plannedAt: '', templateId: '', message: 'Bonjour {{contact}}', notes: '',
    createdAt: '2026-12-24T10:00:00Z',
  };

  it('sérialise et recharge l’attachment studioMedia', () => {
    const campaign: Campaign = { ...base, studioMedia: toStudioMediaAttachment(media()) };
    const data = campaignToData(campaign);
    expect(data.studioMedia).toMatchObject({ source: 'studio', requestId: 'req-1', kind: 'video', label: 'Savon' });
    const reloaded = campaignFromRecord({ id: 'c1', data, created_at: '2026-12-24T10:00:00Z' });
    expect(reloaded.studioMedia).toMatchObject({ requestId: 'req-1', kind: 'video', label: 'Savon' });
  });

  it('écrase proprement le rattachement quand il disparaît', () => {
    const data = campaignToData({ ...base });
    expect(data.studioMedia).toBeNull();
    const reloaded = campaignFromRecord({ id: 'c1', data, created_at: '' });
    expect(reloaded.studioMedia).toBeUndefined();
  });

  it('ignore un objet studioMedia malformé', () => {
    const reloaded = campaignFromRecord({ id: 'c1', data: { ...base, studioMedia: { source: 'studio', kind: 'hologram' } }, created_at: '' });
    expect(reloaded.studioMedia).toBeUndefined();
    const reloaded2 = campaignFromRecord({ id: 'c1', data: { ...base, studioMedia: 'not-an-object' }, created_at: '' });
    expect(reloaded2.studioMedia).toBeUndefined();
  });
});
