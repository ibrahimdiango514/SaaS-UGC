import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const page = read('../src/studio/CatalogueComplet.tsx');
const app = read('../src/App.tsx');
const monteur = read('../src/studio/MonteurCreation.tsx');

describe('Studio — catalogue complet visible sans solde', () => {
  it('expose une route dédiée, atteignable depuis le Studio', () => {
    expect(app).toContain('path="studio/catalogue"');
    expect(app).toContain("import('./studio/CatalogueComplet')");
    expect(monteur).toContain('to="/app/studio/catalogue"');
  });

  it('lit le catalogue côté serveur, page par page, sans solde', () => {
    expect(page).toContain("supabase.rpc('studio_catalogue_page'");
    expect(page).toContain('next_cursor');
    expect(page).not.toMatch(/provider_balance|reelora_admin_provider_balance/);
  });

  it('affiche le prix publié, « Prix non publié » sinon, et « Bientôt »', () => {
    expect(page).toContain('libellePrix');
    expect(page).toContain('libelleDisponibilite');
    expect(page).toContain('MENTION_BIENTOT');
    expect(page).toContain('PRIX_NON_PUBLIE');
  });

  it('ne nomme aucun fournisseur ni détail technique dans l’écran', () => {
    expect(page).not.toMatch(/muapi|supabase\.co|postgres|rls/i);
  });
});
