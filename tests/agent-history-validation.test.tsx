// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BusinessGrowApiError } from '../src/business/api';

const api = vi.hoisted(() => ({
  listModuleRecords: vi.fn(),
  createModuleRecord: vi.fn(),
  updateModuleRecord: vi.fn(),
  deleteModuleRecord: vi.fn(),
  listAgentJournal: vi.fn(),
  appendAgentJournal: vi.fn(),
  setAgentJournalStatus: vi.fn(),
}));

vi.mock('../src/business/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/business/api')>();
  return { ...actual, businessGrowApi: { ...actual.businessGrowApi, ...api } };
});

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ToastProvider } from '../src/context/ToastContext';
import { HistoriqueAgent } from '../src/business/agent/HistoriqueAgent';

/**
 * Historique de l'agent — valider une proposition.
 *
 * Une proposition n'écrit rien au rendu. Le bouton « Valider » enregistre la
 * fiche métier RÉELLE (tâche, contact, relance, litige, paiement) puis marque
 * l'entrée exécutée. « Refuser » borne le statut sans rien écrire.
 */

const WS = '11111111-1111-4111-8111-111111111111';

const record = (id: string, category: string, data: Record<string, unknown>) => ({
  id, category, data, created_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-01T00:00:00Z',
});

const JournalDedieOff = () => {
  api.listAgentJournal.mockRejectedValue(new BusinessGrowApiError('Opération Grow inconnue.', 'UNKNOWN_ACTION', 400));
  api.appendAgentJournal.mockRejectedValue(new BusinessGrowApiError('Opération Grow inconnue.', 'UNKNOWN_ACTION', 400));
  api.setAgentJournalStatus.mockRejectedValue(new BusinessGrowApiError('Opération Grow inconnue.', 'UNKNOWN_ACTION', 400));
};

function mockStore(entrees: Record<string, unknown>[], receivables = 0) {
  api.listModuleRecords.mockImplementation(async (category: string) => {
    if (category === 'bg_module_agent_journal') return { records: entrees.map((data, index) => record(`j${index}`, category, { ...data, statut: data.statut ?? 'proposee' })) };
    if (category === 'bg_module_receivables') return {
      records: Array.from({ length: receivables }, (_, index) => record(`r${index}`, category, {
        reference: `FAC-${index}`, contactId: 'k1', initialAmount: 1000, issuedAt: '2026-11-01', dueDate: '2026-12-01', status: 'en_attente',
      })),
    };
    return { records: [] };
  });
}

function renderDash() {
  return render(<ToastProvider><HistoriqueAgent workspaceId={WS} /></ToastProvider>);
}

beforeEach(() => {
  JournalDedieOff();
  api.createModuleRecord.mockResolvedValue({ recordId: 'fiche-1' });
  api.updateModuleRecord.mockResolvedValue({ updated: true });
  api.deleteModuleRecord.mockResolvedValue({ deleted: true });
});

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('Historique de l’agent — valider une proposition', () => {
  it('enregistre la tâche pour creer_tache', async () => {
    mockStore([{
      outil: 'creer_tache', apres: { titre: 'Appeler Awa', echeance: '2026-12-01', contactId: 'k1' },
    }]);
    renderDash();
    fireEvent.click(await screen.findByRole('button', { name: /Valider et créer/ }));
    await waitFor(() => expect(api.createModuleRecord).toHaveBeenCalledTimes(1));
    const [categorie, data, dedupe, workspace] = api.createModuleRecord.mock.calls[0];
    expect(categorie).toBe('bg_module_crm_tasks');
    expect(data).toMatchObject({ title: 'Appeler Awa', dueDate: '2026-12-01', status: 'a_faire', contactId: 'k1' });
    expect(dedupe).toBe('agent:journal:j0');
    expect(workspace).toBe(WS);
    expect(await screen.findByText(/Tâche créée/)).toBeTruthy();
  });

  it('enregistre la relance pour planifier_relance si la créance existe', async () => {
    mockStore([{
      outil: 'planifier_relance', apres: { creanceId: 'r0', date: '2026-12-05', ton: 'neutre' },
    }], 1);
    renderDash();
    fireEvent.click(await screen.findByRole('button', { name: /Valider et créer/ }));
    await waitFor(() => expect(api.createModuleRecord).toHaveBeenCalledWith(
      'bg_module_receivable_reminders', expect.objectContaining({ receivableId: 'r0', dueDate: '2026-12-05' }), 'agent:journal:j0', WS,
    ));
    await waitFor(() => expect(api.updateModuleRecord).toHaveBeenCalledWith(
      'bg_module_agent_journal', 'j0', expect.objectContaining({ statut: 'executee' }), WS,
    ));
  });

  it('refuse une relance pointant vers une créance inconnue', async () => {
    mockStore([{
      outil: 'planifier_relance', apres: { creanceId: 'r-inconnu', date: '2026-12-05', ton: 'neutre' },
    }], 1);
    renderDash();
    fireEvent.click(await screen.findByRole('button', { name: /Valider et créer/ }));
    await screen.findByText(/Créance introuvable/);
    expect(api.createModuleRecord).not.toHaveBeenCalled();
    // L'entrée reste proposée : jamais de fausse exécution.
    expect(api.updateModuleRecord).not.toHaveBeenCalledWith(
      'bg_module_agent_journal', 'j0', expect.objectContaining({ statut: 'executee' }), WS,
    );
  });

  it('accepte une proposition sans fiche (message) sans écrire aucune fiche', async () => {
    mockStore([{ outil: 'preparer_message', apres: { objet: 'Bonjour Awa', corps: 'Bonjour, merci de votre patience.' } }]);
    renderDash();
    fireEvent.click(await screen.findByRole('button', { name: /Accepter/ }));
    await waitFor(() => expect(api.updateModuleRecord).toHaveBeenCalledWith(
      'bg_module_agent_journal', 'j0', expect.objectContaining({ statut: 'validee' }), WS,
    ));
    expect(api.createModuleRecord).not.toHaveBeenCalled();
    expect(await screen.findByText(/Proposition acceptée. Vérifiez/)).toBeTruthy();
  });

  it('refuse une proposition sans rien écrire', async () => {
    mockStore([{ outil: 'preparer_message', apres: { objet: 'Bonjour', corps: 'Message' } }]);
    renderDash();
    fireEvent.click(await screen.findByRole('button', { name: /Refuser/ }));
    await waitFor(() => expect(api.updateModuleRecord).toHaveBeenCalledWith(
      'bg_module_agent_journal', 'j0', expect.objectContaining({ statut: 'refusee' }), WS,
    ));
    expect(await screen.findByText(/Proposition refusée/)).toBeTruthy();
    expect(api.createModuleRecord).not.toHaveBeenCalled();
  });

  it('affiche l’annulation possible après exécution — en repli uniquement', async () => {
    mockStore([{
      outil: 'creer_tache', apres: { titre: 'Appeler Awa', echeance: '2026-12-01', contactId: '' },
    }]);
    renderDash();
    fireEvent.click(await screen.findByRole('button', { name: /Valider et créer/ }));
    // En repli (Edge non déployé) : l'entrée est réenregistrée complète,
    // annulable avec identifiant de fiche.
    await waitFor(() => expect(api.updateModuleRecord).toHaveBeenCalledWith(
      'bg_module_agent_journal', 'j0',
      expect.objectContaining({ statut: 'executee', annulable: true, enregistrementId: 'fiche-1', categorie: 'bg_module_crm_tasks' }),
      WS,
    ));
    expect(await screen.findByRole('button', { name: /Annuler cette action/ })).toBeTruthy();
  });
});

describe('Historique de l’agent — sécurisation', () => {
  it('refuse deux exécutions sur une même proposition sans dupliquer la fiche', async () => {
    mockStore([{
      outil: 'creer_tache', apres: { titre: 'Appeler Awa', echeance: '2026-12-01', contactId: '' },
    }]);
    renderDash();
    const bouton = await screen.findByRole('button', { name: /Valider et créer/ });
    fireEvent.click(bouton);
    await waitFor(() => expect(api.createModuleRecord).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole('button', { name: /Valider et créer/ })).toBeNull());
    // Un second clic sur le bouton retiré ne peut rien créer : le statut a
    // changé. Le dedupe key fait qu'aucune seconde fiche n'est écrite.
    expect(api.createModuleRecord).toHaveBeenCalledTimes(1);
  });

  it('refuse un paiement supérieur au solde — l’agent ne contourne pas validatePayment (Lot 7)', async () => {
    // La créance r0 vaut 1000 ; le paiement proposé (1200) dépasse le solde.
    // L'exécution réelle applique la même validation que l'écran Finance :
    // refus lisible, aucune fiche écrite, entrée jamais marquée exécutée.
    mockStore([{
      outil: 'enregistrer_paiement',
      apres: { creanceId: 'r0', montant: 1_200, date: '2026-12-10', moyen: 'mobile_money' },
    }], 1);
    renderDash();
    fireEvent.click(await screen.findByRole('button', { name: /Valider et créer/ }));
    await screen.findByText(/Paiement refusé/);
    expect(api.createModuleRecord).not.toHaveBeenCalled();
    expect(api.updateModuleRecord).not.toHaveBeenCalledWith(
      'bg_module_agent_journal', 'j0', expect.objectContaining({ statut: 'executee' }), WS,
    );
  });

  it('affiche l’annulation en deux étapes : clic puis confirmation avant suppression', async () => {
    mockStore([{
      outil: 'creer_tache', apres: { titre: 'Appeler Awa', echeance: '2026-12-01', contactId: '' },
    }]);
    renderDash();
    fireEvent.click(await screen.findByRole('button', { name: /Valider et créer/ }));
    await waitFor(() => expect(api.createModuleRecord).toHaveBeenCalledTimes(1));
    const boutonAnnuler = await screen.findByRole('button', { name: /Annuler cette action/ });
    fireEvent.click(boutonAnnuler);
    // Le premier clic ne supprime rien : il demande la confirmation.
    expect(api.deleteModuleRecord).not.toHaveBeenCalled();
    const confirmer = await screen.findByRole('button', { name: /Confirmer l’annulation/ });
    fireEvent.click(confirmer);
    await waitFor(() => expect(api.deleteModuleRecord).toHaveBeenCalledWith('bg_module_crm_tasks', 'fiche-1', WS));
  });

  it('ne marque JAMAIS l’entrée exécutée si l’écriture métier échoue', async () => {
    mockStore([{
      outil: 'creer_tache', apres: { titre: 'Appeler Awa', echeance: '2026-12-01', contactId: '' },
    }]);
    api.createModuleRecord.mockRejectedValue(new BusinessGrowApiError('Espace introuvable.', 'WORKSPACE_ACCESS_DENIED', 403));
    renderDash();
    fireEvent.click(await screen.findByRole('button', { name: /Valider et créer/ }));
    await waitFor(() => expect(api.createModuleRecord).toHaveBeenCalledTimes(1));
    // La transition ne doit pas passer à « exécutée ».
    expect(api.updateModuleRecord).not.toHaveBeenCalledWith(
      'bg_module_agent_journal', 'j0', expect.objectContaining({ statut: 'executee' }), WS,
    );
  });

  it('refuse le bouton annulation quand le journal ne connaît pas l’enregistrement', async () => {
    // Entrée exécutée sans enregistrement (mode dédié : pas d'annulabilité persistée).
    mockStore([{
      outil: 'creer_tache', resume: 'Tâche exécutée', apres: { titre: 'Appeler Awa', echeance: '2026-12-01', contactId: '' }, statut: 'executee', enregistrementId: '', categorie: null, annulable: false,
    }]);
    renderDash();
    await screen.findByText('Tâche exécutée');
    // Aucune annulation tant que le serveur n'expose pas l'enregistrement.
    expect(screen.queryByRole('button', { name: /Annuler cette action/ })).toBeNull();
  });
});
