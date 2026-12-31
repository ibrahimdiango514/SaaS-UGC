import { describe, expect, it } from 'vitest';
import {
  hexToRgbTriple, isHexColor, parseBrandHistory, parseBrandIdentity,
} from '../src/lib/brand';

describe('identité de marque — parsing et validation', () => {
  it('valide les codes hexadécimaux à 6 chiffres uniquement', () => {
    expect(isHexColor('#22d3ee')).toBe(true);
    expect(isHexColor('#22D3EE')).toBe(true);
    expect(isHexColor('22d3ee')).toBe(false);
    expect(isHexColor('#22d3e')).toBe(false);
    expect(isHexColor('#22d3ee00')).toBe(false);
    expect(isHexColor(null)).toBe(false);
    expect(isHexColor(42)).toBe(false);
  });

  it('convertit un hex en triplet RVB pour les variables CSS', () => {
    expect(hexToRgbTriple('#22d3ee')).toBe('34 211 238');
    expect(hexToRgbTriple('#000000')).toBe('0 0 0');
    expect(hexToRgbTriple('#ffffff')).toBe('255 255 255');
  });

  it('accepte une configuration complète (couleurs, logo, favicon)', () => {
    expect(parseBrandIdentity({
      primary: '#A78BFA', secondary: '#8B5CF6',
      logo_url: 'https://x.supabase.co/storage/v1/object/public/brand-assets/logo-1.png',
      favicon_url: 'https://x.supabase.co/storage/v1/object/public/brand-assets/favicon-1.png',
    })).toEqual({
      primary: '#a78bfa', secondary: '#8b5cf6',
      logoUrl: 'https://x.supabase.co/storage/v1/object/public/brand-assets/logo-1.png',
      faviconUrl: 'https://x.supabase.co/storage/v1/object/public/brand-assets/favicon-1.png',
    });
  });

  it('rejette les couleurs invalides et les URLs non HTTPS', () => {
    expect(parseBrandIdentity({ primary: 'rouge', secondary: '#fff' })).toBeNull();
    expect(parseBrandIdentity(null)).toBeNull();
    expect(parseBrandIdentity('texte')).toBeNull();
    const parsed = parseBrandIdentity({
      primary: '#22d3ee', secondary: '#2dd4bf', logo_url: 'http://insecure.example/logo.png',
    });
    expect(parsed?.primary).toBe('#22d3ee');
    expect(parsed?.logoUrl).toBeNull();
  });

  it('filtre et plafonne l’historique restaurable', () => {
    const entries = Array.from({ length: 8 }, (_, i) => ({
      primary: '#111111', secondary: '#222222', at: `2026-01-0${i + 1}T00:00:00Z`,
    }));
    entries.push({ primary: 'invalide', secondary: '#222222', at: '2026-01-09T00:00:00Z' });
    const history = parseBrandHistory({ history: entries });
    expect(history).toHaveLength(5);
    expect(history[0].at).toBe('2026-01-01T00:00:00Z');
    expect(parseBrandHistory({})).toEqual([]);
    expect(parseBrandHistory(null)).toEqual([]);
  });
});
