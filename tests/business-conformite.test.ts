/**
 * Conformité — logique pure : occurrences calculées depuis les seules
 * déclarations de l'utilisateur, statuts déterministes, aucune règle
 * inventée (les tests ne connaissent que les cadences saisies en fixture).
 */
import { describe, expect, it } from 'vitest';
import {
  construireAgenda, dateOccurrenceIso, decritCadence, occurrencesEntre,
  prochaineOccurrence, resumeConformite, statutOccurrence,
  type ActionConformite, type ObligationReglementaire,
} from '../src/business/finance/conformite';

const mensuelle: ObligationReglementaire = {
  id: 'o1', libelle: 'Déclaration mensuelle', organisme: 'Impôts', pays: 'ML',
  cadence: 'mensuelle', jourDuMois: 15, moisDepart: null, moisAnnuel: null,
  dateUnique: '', source: 'Portail officiel', verifieLe: '2026-12-01',
  suspendue: false, notes: '', updatedAt: '',
};

describe('Conformité — occurrences', () => {
  it('mensuelle : une occurrence par mois au jour déclaré', () => {
    expect(occurrencesEntre(mensuelle, '2026-01-01', '2026-03-31'))
      .toEqual(['2026-01-15', '2026-02-15', '2026-03-15']);
  });

  it('jour 31 borné au dernier jour des mois courts', () => {
    expect(dateOccurrenceIso(2026, 2, 31)).toBe('2026-02-28');
    expect(occurrencesEntre({ ...mensuelle, jourDuMois: 31 }, '2026-01-01', '2026-04-30'))
      .toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
  });

  it('trimestrielle : cycle ancré au mois de départ', () => {
    const tr = { ...mensuelle, cadence: 'trimestrielle' as const, jourDuMois: 10, moisDepart: 2 };
    expect(occurrencesEntre(tr, '2026-01-01', '2026-12-31'))
      .toEqual(['2026-02-10', '2026-05-10', '2026-08-10', '2026-11-10']);
  });

  it('annuelle : un seul mois par an', () => {
    const ann = { ...mensuelle, cadence: 'annuelle' as const, jourDuMois: 5, moisAnnuel: 3 };
    expect(occurrencesEntre(ann, '2026-01-01', '2027-12-31'))
      .toEqual(['2026-03-05', '2027-03-05']);
  });

  it('ponctuelle : uniquement sa date, dans la fenêtre', () => {
    const ponc = { ...mensuelle, cadence: 'ponctuelle' as const, dateUnique: '2026-06-12' };
    expect(occurrencesEntre(ponc, '2026-01-01', '2026-12-31')).toEqual(['2026-06-12']);
    expect(occurrencesEntre(ponc, '2027-01-01', '2027-12-31')).toEqual([]);
  });

  it('suspendue : aucune occurrence (l’historique effectué reste lu via les actions)', () => {
    expect(occurrencesEntre({ ...mensuelle, suspendue: true }, '2026-01-01', '2026-12-31')).toEqual([]);
    expect(occurrencesEntre(
      { ...mensuelle, cadence: 'ponctuelle' as const, dateUnique: '2026-06-12', suspendue: true },
      '2026-01-01', '2026-12-31',
    )).toEqual([]);
  });

  it('prochaine occurrence : à partir de la date donnée, incluse', () => {
    expect(prochaineOccurrence(mensuelle, '2026-01-10')).toBe('2026-01-15');
    expect(prochaineOccurrence(mensuelle, '2026-01-15')).toBe('2026-01-15');
    expect(prochaineOccurrence(mensuelle, '2026-01-16')).toBe('2026-02-15');
    const poncPassee = { ...mensuelle, cadence: 'ponctuelle' as const, dateUnique: '2026-01-05' };
    expect(prochaineOccurrence(poncPassee, '2026-02-01')).toBeNull();
  });
});

describe('Conformité — statuts et agenda', () => {
  const aujourdHui = '2026-12-01';

  it('statuts déterministes : effectué prime, passé = retard, ≤ 30 j = à traiter', () => {
    expect(statutOccurrence('2026-11-01', true, aujourdHui)).toBe('effectue');
    expect(statutOccurrence('2026-11-30', false, aujourdHui)).toBe('en_retard');
    expect(statutOccurrence('2026-12-01', false, aujourdHui)).toBe('a_traiter');
    expect(statutOccurrence('2026-12-31', false, aujourdHui)).toBe('a_traiter');
    expect(statutOccurrence('2027-01-15', false, aujourdHui)).toBe('a_venir');
  });

  it('agenda + résumé : les effectués sont rattachés par obligation et date', () => {
    const actions: ActionConformite[] = [{
      id: 'a1', obligationId: 'o1', datePrevue: '2026-11-15', statut: 'effectue',
      dateRealisation: '2026-11-14', reference: 'DEC-001', notes: '', piecesJointes: [], updatedAt: '',
    }];
    const agenda = construireAgenda([mensuelle], actions, aujourdHui);
    const resume = resumeConformite(agenda);
    expect(resume.effectues).toBe(1);
    expect(resume.enRetard).toBe(2); // 15 sept. et 15 oct. non effectués
    expect(resume.aTraiter).toBe(1); // 15 déc.
    const novembre = agenda.find((o) => o.datePrevue === '2026-11-15');
    expect(novembre?.statut).toBe('effectue');
    // tri chronologique
    const dates = agenda.map((o) => o.datePrevue);
    expect(dates).toEqual([...dates].sort());
  });

  it('libellé de cadence relu depuis les champs saisis', () => {
    expect(decritCadence(mensuelle)).toBe('Chaque mois, le 15');
    expect(decritCadence({ ...mensuelle, cadence: 'annuelle' as const, jourDuMois: 5, moisAnnuel: 3 }))
      .toBe('Chaque année en mars, le 5');
  });
});
