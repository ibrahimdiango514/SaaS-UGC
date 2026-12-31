/**
 * Zernio — logique pure de l'Edge `sorahnex-connect` (supabase/functions/
 * sorahnex-connect/logic.ts) : vérification Standard Webhooks, construction
 * du corps de publication, validation des plateformes, erreurs sanitisées.
 *
 * Ces tests ne font AUCUN appel réseau : la signature de test est calculée
 * localement avec WebCrypto, comme Zernio la calcule en production.
 */
import { describe, expect, it } from 'vitest';
import {
  ZERNIO_PLATFORM_SLUGS, cleEvenementPsp, cleEvenementZernio, construireCorpsPost,
  isZernioPlatformConnectable, isZernioPlatformSlug, messageErreurZernio, texteClientSansNomFournisseur, typeMediaDepuisUrl, validerCleChariow,
  verifierSignatureZernio,
} from '../supabase/functions/sorahnex-connect/logic';

const b64 = (bytes: Uint8Array): string => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};

async function signer(secret: string, id: string, ts: string, body: string): Promise<string> {
  const keyBytes = secret.startsWith('whsec_')
    ? Uint8Array.from(atob(secret.slice(6)), (c) => c.charCodeAt(0))
    : new TextEncoder().encode(secret);
  const key = await crypto.subtle.importKey('raw', keyBytes as BufferSource, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${id}.${ts}.${body}`));
  return `v1,${b64(new Uint8Array(sig))}`;
}

describe('webhooks Zernio (Standard Webhooks)', () => {
  const secret = `whsec_${b64(new Uint8Array(Array.from({ length: 32 }, (_, i) => i + 7)))}`;
  const body = JSON.stringify({ id: 'evt_1', type: 'post.published', apiVersion: 2, data: { object: { id: 'p1' } } });
  const now = 1_700_000_000;

  it('accepte une signature valide et fraîche', async () => {
    const ts = String(now);
    const header = await signer(secret, 'evt_1', ts, body);
    await expect(verifierSignatureZernio({
      secret, webhookId: 'evt_1', webhookTimestamp: ts, signatureHeader: header, rawBody: body, nowSeconds: now,
    })).resolves.toBe(true);
  });

  it('refuse une signature forgée, un corps modifié et un événement expiré', async () => {
    const ts = String(now);
    const header = await signer(secret, 'evt_1', ts, body);
    await expect(verifierSignatureZernio({
      secret, webhookId: 'evt_1', webhookTimestamp: ts, signatureHeader: header, rawBody: `${body}x`, nowSeconds: now,
    })).resolves.toBe(false);
    await expect(verifierSignatureZernio({
      secret, webhookId: 'evt_1', webhookTimestamp: ts, signatureHeader: 'v1,AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=', rawBody: body, nowSeconds: now,
    })).resolves.toBe(false);
    await expect(verifierSignatureZernio({
      secret, webhookId: 'evt_1', webhookTimestamp: String(now - 3600), signatureHeader: header, rawBody: body, nowSeconds: now,
    })).resolves.toBe(false);
  });

  it('accepte un secret libre (clé = octets UTF-8 du secret)', async () => {
    const ts = String(now);
    const header = await signer('secret-maison', 'evt_9', ts, body);
    await expect(verifierSignatureZernio({
      secret: 'secret-maison', webhookId: 'evt_9', webhookTimestamp: ts, signatureHeader: header, rawBody: body, nowSeconds: now,
    })).resolves.toBe(true);
  });
});

describe('clés d’événement PSP entrants', () => {
  it('convertit un id numérique Paystack au lieu de le perdre', () => {
    expect(cleEvenementPsp('paystack', {
      event: 'charge.success',
      data: { id: 12345, reference: 'test-ref-14' },
    })).toBe('paystack:12345');
  });

  it('utilise la référence si l’id est absent ou invalide', () => {
    expect(cleEvenementPsp('paystack', { data: { reference: ' ref-14 ' } })).toBe('paystack:ref-14');
    expect(cleEvenementPsp('paystack', { data: { id: { brut: 1 }, reference: 'ref-15' } })).toBe('paystack:ref-15');
  });

  it('couvre Flutterwave : id numérique puis tx_ref', () => {
    expect(cleEvenementPsp('flutterwave', { data: { id: 987, tx_ref: 'tx-1' } })).toBe('flutterwave:987');
    expect(cleEvenementPsp('flutterwave', { data: { tx_ref: 'tx-2' } })).toBe('flutterwave:tx-2');
  });

  it('renvoie une chaîne vide sans scalar exploitable', () => {
    expect(cleEvenementPsp('paystack', { data: { id: '   ' } })).toBe('');
    expect(cleEvenementPsp('paystack', null)).toBe('');
    expect(cleEvenementPsp('autre', { data: { id: 1 } })).toBe('');
  });
});

describe('construction du corps de publication', () => {
  const dest = [{ platform: 'facebook', accountId: 'acc_facebook_1' }];

  it('publication immédiate', () => {
    const corps = construireCorpsPost({ content: 'Promo', destinations: dest, mode: 'now' });
    expect(corps.content).toBe('Promo');
    expect(corps.publishNow).toBe(true);
    expect(corps.platforms).toEqual([{ platform: 'facebook', accountId: 'acc_facebook_1' }]);
  });

  it('programmation avec fuseau, brouillon avec externalId', () => {
    const prog = construireCorpsPost({ content: 'X', destinations: dest, mode: 'scheduled', scheduledFor: '2027-01-01T09:00', timezone: 'Africa/Bamako' });
    expect(prog.scheduledFor).toBe('2027-01-01T09:00');
    expect(prog.timezone).toBe('Africa/Bamako');
    const brouillon = construireCorpsPost({ content: 'X', destinations: dest, mode: 'draft', externalId: 'uuid-123' });
    expect(brouillon.isDraft).toBe(true);
    expect(brouillon.externalId).toBe('uuid-123');
  });

  it('refuse Instagram/TikTok/YouTube sans média, avec un message clair', () => {
    expect(() => construireCorpsPost({
      content: 'X', destinations: [{ platform: 'instagram', accountId: 'a1' }], mode: 'now',
    })).toThrow(/instagram.*exige une image ou une vidéo/);
    expect(() => construireCorpsPost({
      content: 'X', destinations: [{ platform: 'instagram', accountId: 'a1' }],
      mediaItems: [{ type: 'image', url: 'https://cdn.example/x.jpg' }], mode: 'now',
    })).not.toThrow();
  });

  it('refuse une plateforme inconnue ou un compte manquant', () => {
    expect(() => construireCorpsPost({ content: 'X', destinations: [{ platform: 'myspace', accountId: 'a' }], mode: 'now' })).toThrow(/Plateforme inconnue/);
    expect(() => construireCorpsPost({ content: 'X', destinations: [{ platform: 'facebook', accountId: '' }], mode: 'now' })).toThrow(/Compte manquant/);
  });

  it('les slugs officiels couvrent sociaux + Google Business + messagerie (guide Connecting accounts, 29/12/2026)', () => {
    for (const slug of ['facebook', 'instagram', 'tiktok', 'linkedin', 'youtube', 'twitter', 'pinterest', 'threads', 'bluesky', 'googlebusiness', 'whatsapp', 'telegram', 'discord', 'slack', 'snapchat', 'reddit']) {
      expect(ZERNIO_PLATFORM_SLUGS).toContain(slug);
      expect(isZernioPlatformSlug(slug)).toBe(true);
    }
    expect(isZernioPlatformSlug('x')).toBe(false);
    expect(isZernioPlatformSlug('google-business')).toBe(false);
  });

  it('Reddit et Snapchat ne sont jamais connectables côté serveur', () => {
    expect(isZernioPlatformConnectable('reddit')).toBe(false);
    expect(isZernioPlatformConnectable('snapchat')).toBe(false);
    expect(isZernioPlatformConnectable('instagram')).toBe(true);
    expect(isZernioPlatformConnectable('googlebusiness')).toBe(true);
    expect(isZernioPlatformConnectable('whatsapp')).toBe(true);
    expect(isZernioPlatformConnectable('inconnu')).toBe(false);
  });

  it('Pinterest exige un média comme Instagram/TikTok/YouTube', () => {
    expect(() => construireCorpsPost({
      content: 'X', destinations: [{ platform: 'pinterest', accountId: 'a1' }], mode: 'now',
    })).toThrow(/pinterest.*exige une image ou une vidéo/);
    expect(() => construireCorpsPost({
      content: 'X', destinations: [{ platform: 'pinterest', accountId: 'a1' }],
      mediaItems: [{ type: 'image', url: 'https://cdn.example/pin.jpg' }], mode: 'now',
    })).not.toThrow();
  });

  it('customContent : le texte propre d’une destination est transmis, vide omis (Phase 4)', () => {
    const corps = construireCorpsPost({
      content: 'Commun',
      destinations: [
        { platform: 'facebook', accountId: 'a1' },
        { platform: 'instagram', accountId: 'a2', customContent: '  Lien en bio  ' },
        { platform: 'threads', accountId: 'a3', customContent: '   ' },
      ],
      mediaItems: [{ type: 'image', url: 'https://cdn.example/x.jpg' }],
      mode: 'now',
    });
    const plateformes = corps.platforms as Array<Record<string, unknown>>;
    expect(plateformes[0]).toEqual({ platform: 'facebook', accountId: 'a1' });
    expect(plateformes[1]).toEqual({ platform: 'instagram', accountId: 'a2', customContent: 'Lien en bio' });
    expect(plateformes[2]).toEqual({ platform: 'threads', accountId: 'a3' });
  });
});

describe('erreurs et utilitaires', () => {
  it('messageErreurZernio ne laisse jamais passer une clé ni un gros corps', () => {
    const msg = messageErreurZernio(402, { error: { code: 'insufficient_balance', message: 'Top up your prepaid X balance' } });
    expect(msg).toMatch(/402/);
    expect(msg).not.toContain('sk_');
    expect(messageErreurZernio(401, null)).toMatch(/401/);
    expect(messageErreurZernio(500, { error: { message: 'x'.repeat(5000) } }).length).toBeLessThan(400);
    // Aucun nom de fournisseur technique ne doit atteindre le navigateur.
    for (const statut of [401, 402, 404, 500]) {
      expect(messageErreurZernio(statut, { error: { code: 'x', message: 'Zernio a échoué' } }), String(statut)).not.toMatch(/Zernio/);
    }
    expect(texteClientSansNomFournisseur('Profil Zernio actif (Zernio)')).toBe('espace réseaux sociaux actif');
  });

  it('validerCleChariow refuse les formes impossibles avant tout appel réseau', () => {
    expect(validerCleChariow('')).toMatchObject({ ok: false });
    expect(validerCleChariow('pas une cle')).toMatchObject({ ok: false });
    expect(validerCleChariow('sk_live_trop-court')).toMatchObject({ ok: false });
    expect(validerCleChariow('autre_cle_0123456789abcdef')).toMatchObject({ ok: false });
    expect(validerCleChariow(' sk_live_0123456789abcdef ')).toEqual({ ok: true, value: 'sk_live_0123456789abcdef' });
  });

  it('clé de déduplication et type de média', () => {
    expect(cleEvenementZernio('evt_abc')).toBe('zernio:evt_abc');
    expect(typeMediaDepuisUrl('https://cdn.example/clip.MP4?x=1')).toBe('video');
    expect(typeMediaDepuisUrl('https://cdn.example/photo.jpg')).toBe('image');
  });
});
