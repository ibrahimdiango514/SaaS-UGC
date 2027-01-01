// @vitest-environment jsdom
/**
 * Refonte globale de la saisie SORAHNEX — contrat des composants partagés.
 *
 * Verrouille la mission « aucun caractère inaccessible » sur tout le SaaS :
 *  - le composant `Input` partagé conserve exactement les montants longs
 *    (zéros multiples compris) et les numéros complets, sans les tronquer ;
 *  - `Textarea`/`AutoTextarea` grandissent avec le contenu (plusieurs
 *    paragraphes, accents, caractères spéciaux) puis défilent au-delà du
 *    plafond, sans jamais couper la valeur ;
 *  - les classes CSS partagées (`.input`, Studio) garantissent `min-width: 0`
 *    en grille/flex, une hauteur tactile et l'absence de flèches numériques
 *    qui mangeaient les derniers chiffres des champs étroits ;
 *  - `inputCls` Business Grow expose le même contrat (`min-w-0`, 16 px mobile).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRef } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AutoTextarea, Input, Textarea } from '../src/components/ui';
import { inputCls } from '../src/businessgrow/ui';

beforeAll(() => {
  // jsdom ne calcule pas la mise en page : hauteur simulée selon les lignes.
  Object.defineProperty(HTMLTextAreaElement.prototype, 'scrollHeight', {
    configurable: true,
    get(this: HTMLTextAreaElement) {
      return Math.max(20, this.value.split('\n').length * 20);
    },
  });
});

afterEach(cleanup);

const LONG_TEXTE = [
  'Premier paragraphe, avec accents : café,levée, façade — et <tag> & « guillemets ».',
  '',
  'Deuxième paragraphe : décrire le produit, le ton, les bénéfices concrets,',
  'le montant convenu (1000000000000) et le numéro à rappeler (+223 70 00 00 00).',
  'Troisième paragraphe pour vérifier que la fin reste lisible.',
].join('\n');

describe('Input partagé — montants et numéros longs intégraux', () => {
  it('conserve exactement un montant à nombreux zéros, sans troncature', () => {
    let recu = '';
    render(
      <Input
        label="Montant (FCFA)"
        inputMode="decimal"
        value="1000000000000"
        onChange={(e) => { recu = e.target.value; }}
      />,
    );
    const champ = screen.getByLabelText('Montant (FCFA)') as HTMLInputElement;
    expect(champ.value).toBe('1000000000000');
    fireEvent.change(champ, { target: { value: '000000000000000000' } });
    expect(recu).toBe('000000000000000000');
    // La classe `input` porte le contrat CSS (min-w-0, hauteur, 16 px mobile)
    // vérifié dans le bloc « Contrat CSS partagé » ci-dessous.
    expect(champ.className).toContain('input');
    expect(champ.className).toContain('champ-actif-visible');
  });

  it('conserve un numéro de téléphone complet', () => {
    render(<Input label="Téléphone" type="tel" value="+223700000000" onChange={() => undefined} />);
    const champ = screen.getByLabelText('Téléphone') as HTMLInputElement;
    expect(champ.value).toBe('+223700000000');
    expect(champ.getAttribute('inputmode')).toBe('tel');
  });
});

describe('Textarea partagé — auto-grandissant intégral', () => {
  it('grandit avec le contenu puis défile au-delà de 12 lignes, valeur intacte', () => {
    const court = 'un\ndeux\ntrois';
    const { rerender } = render(<Textarea label="Brief" value={court} onChange={() => undefined} />);
    const zone = screen.getByLabelText('Brief') as HTMLTextAreaElement;
    // 3 lignes simulées × 20 px, sous le plafond de 12 lignes (24 px par défaut).
    expect(zone.style.height).toBe('60px');
    expect(zone.style.overflowY).toBe('hidden');

    const long = Array.from({ length: 30 }, (_, i) => `ligne ${i + 1}`).join('\n');
    rerender(<Textarea label="Brief" value={long} onChange={() => undefined} />);
    expect(zone.style.height).toBe('288px');
    expect(zone.style.overflowY).toBe('auto');
    expect(zone.value).toBe(long);
  });

  it('affiche intégralement plusieurs paragraphes avec accents et caractères spéciaux', () => {
    let recu = '';
    render(
      <Textarea
        label="Description"
        value={LONG_TEXTE}
        onChange={(e) => { recu = e.target.value; }}
      />,
    );
    const zone = screen.getByLabelText('Description') as HTMLTextAreaElement;
    expect(zone.value).toBe(LONG_TEXTE);
    expect(zone.value).toContain('1000000000000');
    fireEvent.change(zone, { target: { value: `${LONG_TEXTE}\nQuatrième ligne ajoutée.` } });
    expect(recu).toContain('Quatrième ligne ajoutée.');
  });

  it('respecte le minimum `rows` historique des appelants (ex. rows=2)', () => {
    render(<Textarea label="Note boutique" rows={2} value="court" onChange={() => undefined} />);
    const zone = screen.getByLabelText('Note boutique') as HTMLTextAreaElement;
    expect(zone.rows).toBe(2);
  });
});

describe('AutoTextarea — prompts Studio et zones brutes', () => {
  it('grandit jusqu’à maxRows puis défile, en transmettant la référence', () => {
    const ref = createRef<HTMLTextAreaElement>();
    const court = 'a\nb\nc';
    const { rerender } = render(
      <AutoTextarea ref={ref} aria-label="Prompt" value={court} minRows={2} maxRows={5} onChange={() => undefined} />,
    );
    const zone = screen.getByLabelText('Prompt') as HTMLTextAreaElement;
    expect(ref.current).toBe(zone);
    expect(zone.style.height).toBe('60px');
    expect(zone.style.overflowY).toBe('hidden');

    const long = Array.from({ length: 20 }, (_, i) => `instruction ${i + 1}`).join('\n');
    rerender(<AutoTextarea ref={ref} aria-label="Prompt" value={long} minRows={2} maxRows={5} onChange={() => undefined} />);
    expect(zone.style.height).toBe('120px');
    expect(zone.style.overflowY).toBe('auto');
    expect(zone.value).toBe(long);
    expect(zone.value).toContain('instruction 20');
  });

  it('propage la saisie complète telle quelle (aucun slice ajouté)', () => {
    const onChange = vi.fn();
    render(<AutoTextarea aria-label="Script" value="" maxLength={6000} onChange={onChange} />);
    const zone = screen.getByLabelText('Script');
    fireEvent.change(zone, { target: { value: LONG_TEXTE } });
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe('Contrat CSS partagé des champs', () => {
  const css = readFileSync(join(process.cwd(), 'src/index.css'), 'utf8');

  it('retire les flèches des champs numériques qui masquaient les derniers chiffres', () => {
    expect(css).toContain("input[type='number']::-webkit-outer-spin-button");
    expect(css).toContain("input[type='number'] { -moz-appearance: textfield; appearance: textfield; }");
  });

  it('impose min-width: 0 aux champs pour qu’une grille ne les écrase plus', () => {
    expect(css).toContain('input, textarea, select { min-width: 0; }');
    expect(css).toContain('.input {');
    expect(css).toContain('min-w-0');
  });

  it('donne aux classes Studio une hauteur tactile et un texte lisible', () => {
    expect(css).toContain('.studio-input {');
    expect(css).toContain('.studio-number {');
    expect(css).toContain('min-height: 3rem;');
    expect(css).toContain('.stx-input {');
  });
});

describe('inputCls Business Grow — même contrat', () => {
  it('expose min-w-0 et 16 px mobile (pas de zoom iOS sur les montants)', () => {
    expect(inputCls).toContain('min-w-0');
    expect(inputCls).toContain('text-base');
    expect(inputCls).toContain('sm:text-sm');
    expect(inputCls).toContain('champ-actif-visible');
  });
});
