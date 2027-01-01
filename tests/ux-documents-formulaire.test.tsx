// @vitest-environment jsdom
/**
 * Refonte UX du formulaire Devis & factures — parcours guidé.
 *
 * Verrouille la mission « refonte UX/UI » sur l'écran signalé par l'utilisateur :
 *  - sections nommées et expliquées (Informations générales, Lignes, Totaux,
 *    Conditions) au lieu d'une rangée de champs comprimés ;
 *  - chaque ligne du document est une carte indépendante (désignation,
 *    quantité, prix unitaire avec devise, remise %, TVA %, montant calculé,
 *    suppression de la ligne) ;
 *  - totaux calculés en direct avec les règles métier existantes
 *    (`computeTotals`) : sous-total, remises, taxes, total ;
 *  - l'envoi produit les mêmes données qu'avant (mêmes conversions).
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { FormulaireCreation } from '../src/businessgrow/Documents';
import type { BGCharge } from '../src/businessgrow/data';

vi.mock('../src/lib/supabase', () => ({
  supabase: {
    from: () => ({ select: () => ({ eq: () => ({ in: async () => ({ data: [], error: null }) }) }) }),
    functions: { invoke: async () => ({ data: null, error: null }) },
    storage: { from: () => ({}) },
    channel: () => ({ on: () => ({ subscribe: () => undefined }) }),
    removeChannel: async () => undefined,
  },
}));

beforeAll(() => {
  Object.defineProperty(HTMLTextAreaElement.prototype, 'scrollHeight', {
    configurable: true,
    get(this: HTMLTextAreaElement) {
      return Math.max(20, this.value.split('\n').length * 20);
    },
  });
});

afterEach(cleanup);

const bg = {
  contacts: [
    { id: 'c1', firstName: 'Awa', lastName: 'Diop', company: '', email: '', phone: '', status: 'client' },
  ],
  products: [],
} as unknown as BGCharge;

function rendre(onCreer = vi.fn()) {
  const vue = render(<FormulaireCreation bg={bg} kind="devis" occuper={false} onCreer={onCreer} />);
  return { ...vue, onCreer };
}

const champ = (nom: RegExp | string) => screen.getByLabelText(nom as never);

describe('Formulaire Devis — parcours guidé', () => {
  it('présente des sections nommées et expliquées, pas une rangée comprimée', () => {
    rendre();
    for (const titre of ['Informations générales', 'Lignes du document', 'Totaux calculés automatiquement', 'Conditions commerciales']) {
      expect(screen.getByText(titre)).toBeTruthy();
    }
    expect(screen.getByText(/Une carte par produit ou prestation/)).toBeTruthy();
    // La ligne est une carte indépendante avec ses intitulés au-dessus des champs.
    expect(screen.getByText('Ligne 1')).toBeTruthy();
    expect(champ(/Désignation/)).toBeTruthy();
    expect(champ(/Quantité/)).toBeTruthy();
    expect(champ(/Prix unitaire/)).toBeTruthy();
    expect(screen.getByText(/Montant de la ligne/)).toBeTruthy();
  });

  it('calcule montant de ligne et totaux en direct (sous-total, remise, taxe, total)', () => {
    rendre();
    fireEvent.change(champ(/Quantité/), { target: { value: '2' } });
    fireEvent.change(champ(/Prix unitaire/), { target: { value: '150000' } });
    const totaux = screen.getByTestId('totaux-document');
    expect(totaux.textContent).toContain('300');
    expect(screen.getByText(/Montant de la ligne/).textContent).toContain('300');

    fireEvent.change(champ(/Remise %/), { target: { value: '10' } });
    fireEvent.change(champ(/Taxe %/), { target: { value: '18' } });
    // 2 × 150000 = 300000 ; −10 % = 270000 ; +18 % = 318600.
    expect(totaux.textContent).toContain('318');
    expect(within(totaux).getByText(/Total XOF/)).toBeTruthy();
  });

  it('ajoute et supprime des cartes de lignes indépendantes', () => {
    rendre();
    fireEvent.click(screen.getByRole('button', { name: /Ajouter une ligne/ }));
    expect(screen.getByText('Ligne 2')).toBeTruthy();
    expect(screen.getAllByLabelText(/Désignation/).length).toBe(2);

    fireEvent.click(screen.getByRole('button', { name: 'Supprimer la ligne 2' }));
    expect(screen.queryByText('Ligne 2')).toBeNull();
    expect(screen.getAllByLabelText(/Désignation/).length).toBe(1);
  });

  it('signale l’absence de client au lieu d’enregistrer un document incomplet', () => {
    const { onCreer, container } = rendre();
    const form = container.querySelector('form');
    expect(form).toBeTruthy();
    fireEvent.submit(form as HTMLFormElement);
    expect(screen.getByRole('alert').textContent).toContain('Choisissez un client du CRM.');
    expect(onCreer).not.toHaveBeenCalled();
  });

  it('envoie les mêmes données métier qu’avant (mêmes conversions numériques)', () => {
    const { onCreer, container } = rendre();
    fireEvent.change(champ(/Client \(CRM\)/), { target: { value: 'c1' } });
    fireEvent.change(champ(/Désignation/), { target: { value: 'Prestation de conseil' } });
    fireEvent.change(champ(/Quantité/), { target: { value: '2' } });
    fireEvent.change(champ(/Prix unitaire/), { target: { value: '150000' } });
    fireEvent.change(champ(/Remise %/), { target: { value: '10' } });
    fireEvent.change(champ(/Taxe %/), { target: { value: '18' } });

    fireEvent.submit(container.querySelector('form') as HTMLFormElement);

    expect(onCreer).toHaveBeenCalledTimes(1);
    const recu = (onCreer.mock.calls[0] as unknown as [{ lignes: unknown[]; kind: string; devise: string }])[0];
    expect(recu.kind).toBe('devis');
    expect(recu.devise).toBe('XOF');
    expect(recu.lignes).toEqual([
      expect.objectContaining({
        description: 'Prestation de conseil', quantity: 2, unitPrice: 150000,
        discountPct: 10, taxPct: 18,
      }),
    ]);
  });
});
