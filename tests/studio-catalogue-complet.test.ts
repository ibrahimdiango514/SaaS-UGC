import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const page = read('../src/studio/shop/StudioShop.tsx');
const app = read('../src/App.tsx');
const monteur = read('../src/studio/MonteurCreation.tsx');

describe('Studio — catalogue complet visible sans solde', () => {
  it('expose une route dédiée, atteignable depuis le Studio', () => {
    expect(app).toContain('path="studio/catalogue" element={<Navigate to="/app/studio/boutique" replace />}');
    expect(app).toContain("import('./studio/shop/StudioShop')");
    expect(app).toContain('path="studio/boutique" element={<StudioShop />}');
    // Bibliothèque unique : le monteur pointe directement sur la même
    // bibliothèque de catégories que la boutique (/app/studio/boutique).
    expect(monteur).toContain('to="/app/studio/boutique"');
  });

  it('lit le catalogue côté serveur, page par page, sans solde', () => {
    expect(page).toContain('studioShopModels({ category, tier, query, limit: 60 })');
    expect(page).toContain('page.items');
    expect(page).toContain('page.total');
    expect(page).not.toMatch(/provider_balance|reelora_admin_provider_balance/);
  });

  it('affiche le prix publié, « Tarif non disponible » sinon, et « Bientôt »', () => {
    expect(page).toContain('Dès {m.credits_from}');
    expect(page).toContain('Tarif non disponible');
    expect(page).toContain('Bientôt');
  });

  it('ne nomme aucun fournisseur ni détail technique dans l’écran', () => {
    const code = page.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(code).not.toMatch(/muapi|supabase\.co|postgres|rls/i);
  });
});
