// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import BoutiquePublic from '../src/pages/BoutiquePublic';
import { chargeDeVitrine, lienPublique } from '../src/business/storefront/public';

/**
 * Page publique de la vitrine : elle ne lit RIEN en base et ne fait aucun appel
 * réseau — la vitrine vient entièrement du fragment d'URL.
 */

const payload = () => chargeDeVitrine({
  workspaceName: 'Maison Karité',
  headline: 'Savonnerie artisanale',
  description: 'Découvrez notre gamme de produits naturels.',
  contactEmail: 'contact@exemple.fr',
  contactPhone: '+223 76 12 34 56',
  products: [
    { name: 'Savon karité', description: 'Savon artisanal', price: 1_500, kind: 'produit' },
    { name: 'Consultation', description: 'Conseil en ligne', price: 25_000, kind: 'service' },
  ],
});

const lien = () => lienPublique(payload(), 'maison-karite', 'https://sorahnex.test');

function renderBoutique(hash: string) {
  const location = { pathname: '/boutique/maison-karite', hash };
  return render(
    <MemoryRouter initialEntries={[location]}>
      <BoutiquePublic />
    </MemoryRouter>,
  );
}

afterEach(() => cleanup());

describe('Page publique de la vitrine', () => {
  it('affiche la vitrine publiée : identité, coordonnées, produits', () => {
    renderBoutique(lien().slice(lien().indexOf('#')));
    expect(screen.getByTestId('boutique-public')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Savonnerie artisanale');
    expect(screen.getByText('Maison Karité')).toBeTruthy();
    const email = screen.getByRole('link', { name: /contact@exemple\.fr/ });
    expect(email.getAttribute('href')).toBe('mailto:contact@exemple.fr');
    const phone = screen.getByRole('link', { name: /\+223 76 12 34 56/ });
    expect(phone.getAttribute('href')).toMatch(/^tel:\+223/);
    expect(screen.getByText('Savon karité')).toBeTruthy();
    expect(screen.getByText('Consultation')).toBeTruthy();
    expect(screen.getByText('Service')).toBeTruthy();
  });

  it('définit le titre de la page', async () => {
    renderBoutique(lien().slice(lien().indexOf('#')));
    await waitFor(() => expect(document.title).toContain('Savonnerie artisanale'));
  });

  it('affiche un état d’attente propre quand le lien est invalide', () => {
    renderBoutique('#fragment-invalide');
    expect(screen.getByTestId('boutique-public-invalide')).toBeTruthy();
    expect(screen.getByText(/lien incomplet/i)).toBeTruthy();
  });

  it('affiche une vitrine vide proprement (aucun produit)', () => {
    const vide = chargeDeVitrine({
      workspaceName: 'Atelier', headline: 'Atelier', description: '',
      contactEmail: '', contactPhone: '', products: [],
    });
    const hash = `#${lienPublique(vide, 'atelier', 'https://sorahnex.test').split('#')[1]}`;
    renderBoutique(hash);
    expect(screen.getByTestId('boutique-public')).toBeTruthy();
    expect(screen.getByText(/aucun produit pour le moment/i)).toBeTruthy();
  });
});
