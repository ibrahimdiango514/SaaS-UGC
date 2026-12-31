import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  REELORA_DOMAIN_BOUNDARIES,
  UGC_HANDOFF_BRIEF_VERSION,
  buildBusinessGrowLocationState,
  buildStudioLocationStateFromBrief,
  extractUgcHandoffBriefFromLocationState,
  formatUgcPromptFromBrief,
  normalizeUgcHandoffBrief,
  parseBusinessGrowEntryIntent,
} from '../src/contracts/business-grow';

const apiMocks = vi.hoisted(() => ({
  getStatus: vi.fn(),
  getQuota: vi.fn(),
  createConversation: vi.fn(),
  sendMessage: vi.fn(),
  listMessages: vi.fn(),
}));

vi.mock('../src/business/api', () => ({
  businessGrowApi: {
    getStatus: apiMocks.getStatus,
    getQuota: apiMocks.getQuota,
    createConversation: apiMocks.createConversation,
    sendMessage: apiMocks.sendMessage,
    listMessages: apiMocks.listMessages,
  },
}));


describe('SORAHNEX Studio AI ↔ Platform contracts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('normalizes SORAHNEX Grow -> Studio UGC handoff briefs with consumesStudioCredits = false', () => {
    const normalized = normalizeUgcHandoffBrief({
      productName: 'Sérum Karité Éclat',
      campaignAngle: 'Routine 7 jours anti-teint terne',
      hook: 'Tu fais encore cette erreur le matin ?',
      audience: 'Femmes actives 25-40 ans',
      callToAction: 'Découvre le sérum maintenant',
      ratio: '9:16',
      sector: 'cosmetique',
    }, {
      executionId: 'exec-123',
      conversationId: 'conv-456',
    });

    expect(normalized).toEqual({
      version: UGC_HANDOFF_BRIEF_VERSION,
      source: 'business_grow',
      sourceExecutionId: 'exec-123',
      sourceConversationId: 'conv-456',
      brandName: null,
      product: 'Sérum Karité Éclat',
      angle: 'Routine 7 jours anti-teint terne',
      hook: 'Tu fais encore cette erreur le matin ?',
      targetAudience: 'Femmes actives 25-40 ans',
      summary: '',
      cta: 'Découvre le sérum maintenant',
      preferredRatio: '9:16',
      suggestedSector: 'cosmetique',
      productId: null,
      projectId: null,
      projectTitle: null,
      platform: null,
      consumesStudioCredits: false,
    });

    expect(REELORA_DOMAIN_BOUNDARIES.studioCreditsNeverDebitedByBusinessGrow).toBe(true);
    expect(REELORA_DOMAIN_BOUNDARIES.businessGrowSchema).toBe('saas_business');
    expect(REELORA_DOMAIN_BOUNDARIES.studioUgcSchema).toBe('saas_ugc');

    const state = buildStudioLocationStateFromBrief(normalized);
    expect(extractUgcHandoffBriefFromLocationState(state)).toEqual(normalized);
    expect(formatUgcPromptFromBrief(normalized!)).toContain('Sérum Karité Éclat');
    expect(formatUgcPromptFromBrief(normalized!)).toContain('Tu fais encore cette erreur le matin ?');
    expect(normalizeUgcHandoffBrief({ unrelated: true })).toBeNull();
    expect(extractUgcHandoffBriefFromLocationState(null)).toBeNull();
  });

  it('builds and validates BusinessGrowEntryIntent from platform routes', () => {
    const state = buildBusinessGrowLocationState({
      section: 'chat',
      projectId: 'proj-1',
      projectTitle: 'Lancement Été',
      brandName: 'Atelier Bamako',
      initialDraft: 'Prépare 3 hooks TikTok pour Lancement Été.',
      sourceRoute: '/app/projets/proj-1',
    });

    const parsed = parseBusinessGrowEntryIntent(state);
    expect(parsed).toMatchObject({
      version: 'reelora-bg-entry-v1',
      section: 'chat',
      projectId: 'proj-1',
      projectTitle: 'Lancement Été',
      brandName: 'Atelier Bamako',
      initialDraft: 'Prépare 3 hooks TikTok pour Lancement Été.',
      sourceRoute: '/app/projets/proj-1',
    });

    const invalidParsed = parseBusinessGrowEntryIntent({
      businessGrowIntent: { section: 'unknown', projectTitle: 'OK' },
    });
    expect(invalidParsed?.section).toBeUndefined();
    expect(invalidParsed?.projectTitle).toBe('OK');
    expect(parseBusinessGrowEntryIntent({})).toBeNull();
  });
});
