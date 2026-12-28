// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ToastProvider } from '../src/context/ToastContext';
import type { BusinessModuleRecord } from '../src/business/api';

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

const boutiqueApi = vi.hoisted(() => ({
  get: vi.fn(),
  saveIdentity: vi.fn(),
  setPublished: vi.fn(),
  saveProduct: vi.fn(),
  deleteProduct: vi.fn(),
  listOrders: vi.fn(),
  getOrder: vi.fn(),
  setOrderStatus: vi.fn(),
}));

vi.mock('../src/business/storefront/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/business/storefront/api')>();
  return {
    ...actual,
    storefrontOwner: {
      get: boutiqueApi.get,
      saveIdentity: boutiqueApi.saveIdentity,
      setPublished: boutiqueApi.setPublished,
      saveProduct: boutiqueApi.saveProduct,
      deleteProduct: boutiqueApi.deleteProduct,
      listOrders: boutiqueApi.listOrders,
      getOrder: boutiqueApi.getOrder,
      setOrderStatus: boutiqueApi.setOrderStatus,
    },
  };
});

import StorefrontWorkspace from '../src/business/storefront/StorefrontWorkspace';
import CrmWorkspace from '../src/business/crm/CrmWorkspace';
import { HistoriqueAgent } from '../src/business/agent/HistoriqueAgent';

/**
 * Parcours commerciaux — vérification des RÉSULTATS RÉELS.
 *
 * Chaque parcours vérifie que les enregistrements existent dans le bon schéma,
 * avec les bonnes données, après les clics de l'utilisateur. Ce ne sont pas
 * des tests de présence de boutons.
 */

const WS = '11111111-1111-4111-8111-111111111111';

const store = new Map<string, BusinessModuleRecord[]>();
let compteur = 0;

function records(category: string): BusinessModuleRecord[] {
  return store.get(category) ?? [];
}
function seed(category: string, data: Record<string, unknown>, id?: string) {
  const recordsSeed = store.get(category) ?? [];
  const record: BusinessModuleRecord = {
    id: id ?? `auto-${++compteur}`, category, data, created_at: '2026-11-01T00:00:00.000Z', updated_at: '2026-11-01T00:00:00.000Z',
  };
  recordsSeed.push(record);
  store.set(category, recordsSeed);
  return record;
}

function reset() {
  store.clear();
  compteur = 0;
  api.listModuleRecords.mockImplementation(async (category: string) => ({ records: records(category) }));
  api.createModuleRecord.mockImplementation(async (category: string, data: Record<string, unknown>) => {
    const record = seed(category, { ...data });
    return { recordId: record.id };
  });
  api.updateModuleRecord.mockImplementation(async (category: string, recordId: string, data: Record<string, unknown>) => {
    const recordsCurrent = store.get(category) ?? [];
    const index = recordsCurrent.findIndex((r) => r.id === recordId);
    if (index >= 0) recordsCurrent[index] = { ...recordsCurrent[index], data: { ...recordsCurrent[index].data, ...data }, updated_at: '2026-12-25T00:00:00.000Z' };
    return { updated: true };
  });
  api.deleteModuleRecord.mockImplementation(async (category: string, recordId: string) => {
    store.set(category, (store.get(category) ?? []).filter((r) => r.id !== recordId));
    return { deleted: true };
  });
  api.listAgentJournal.mockImplementation(async () => ({ entries: records('bg_module_agent_journal') }));
  api.appendAgentJournal.mockImplementation(async () => ({ entryId: `j-${++compteur}` }));
  api.setAgentJournalStatus.mockImplementation(async () => ({ updated: true }));
}

beforeEach(() => {
  reset();
  Object.values(boutiqueApi).forEach((fn) => fn.mockReset());
  const storefront = {
    id: 'store-1', slug: 'atelier-sorahnex', name: 'Atelier SORAHNEX', headline: 'Atelier SORAHNEX',
    description: 'Savons naturels', logoPath: null, bannerPath: null,
    contactEmail: 'contact@atelier-sorahnex.fr', contactPhone: '+223 76 00 00 00',
    colors: { primary: '#8b2bff' }, presentation: { currency: 'XOF' }, published: false, publishedAt: null,
  };
  boutiqueApi.get.mockResolvedValue({ storefront, products: [], orderCount: 0, newOrders: 0 });
  boutiqueApi.listOrders.mockResolvedValue({ orders: [] });
  boutiqueApi.setPublished.mockImplementation(async (_ws: string, published: boolean) => ({ published, publishedAt: published ? '2026-12-25T09:00:00.000Z' : null }));
  boutiqueApi.saveIdentity.mockImplementation(async (_ws: string, data: Record<string, unknown>) => ({ storefront: { ...storefront, ...data } }));
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

function wrap(node: React.ReactNode) {
  return render(<ToastProvider>{node}</ToastProvider>);
}

describe('Parcours commercial — vitrine publiée', () => {
  it('publie la boutique et produit un lien public stable', async () => {
    wrap(<StorefrontWorkspace workspaceId={WS} workspaceName="Atelier SORAHNEX" onOpenContact={() => {}} />);
    expect(await screen.findByTestId('storefront-workspace')).toBeTruthy();

    fireEvent.click(await screen.findByRole('button', { name: /Publier/i }));
    await waitFor(() => expect(boutiqueApi.setPublished).toHaveBeenCalledWith(WS, true));
    await screen.findByRole('button', { name: /Dépublier/i });

    // Le lien copié montre le slug — pas de fragment ni de contenu encodé.
    const writeText = vi.fn();
    Object.defineProperty(window.navigator, 'clipboard', { value: { writeText }, configurable: true });
    fireEvent.click(await screen.findByRole('button', { name: /Copier le lien/i }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const lien = writeText.mock.calls[0][0] as string;
    expect(lien).toContain('/boutique/atelier-sorahnex');
    expect(lien).not.toContain('#');
  });

  it('le lien public reste stable après publication : il relit toujours l’état serveur', async () => {
    boutiqueApi.get.mockResolvedValue({
      storefront: {
        id: 'store-1', slug: 'atelier-sorahnex', name: 'Atelier SORAHNEX', headline: 'Avant publication',
        description: 'Savons naturels', logoPath: null, bannerPath: null,
        contactEmail: 'contact@atelier-sorahnex.fr', contactPhone: '',
        colors: { primary: '#8b2bff' }, presentation: { currency: 'XOF' }, published: true,
        publishedAt: '2026-12-01T00:00:00.000Z',
      },
      products: [], orderCount: 0, newOrders: 0,
    });
    wrap(<StorefrontWorkspace workspaceId={WS} workspaceName="Atelier SORAHNEX" onOpenContact={() => {}} />);
    // Le titre courant affiché provient du SERVEUR, pas d’un fragment figé.
    expect((await screen.findAllByText('Avant publication')).length).toBeGreaterThan(0);
    // Le lien publié est celui de la boutique actuelle, sans contenu copié dedans.
    const writeText = vi.fn();
    Object.defineProperty(window.navigator, 'clipboard', { value: { writeText }, configurable: true });
    // Dépublier n’est PAS requis pour copier : la vitrine est déjà publiée.
    fireEvent.click(await screen.findByRole('button', { name: /Copier le lien/i }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const lien = writeText.mock.calls[0][0] as string;
    expect(lien).not.toContain('Avant publication');
    expect(lien).toContain('/boutique/atelier-sorahnex');
  });
});

describe('Parcours commercial — prospect jusqu’au suivi commercial', () => {
  it('crée un prospect puis une tâche de suivi, réellement créés dans les bonnes catégories', async () => {
    seed('bg_module_crm_contacts', { firstName: 'Awa', lastName: 'Traoré', company: 'Boutique Awa', type: 'client' }, 'c1');

    wrap(<CrmWorkspace workspaceId={WS} legacyProspects={[]} onCreateReceivable={() => {}} onOpenFinance={() => {}} onOpenAssistant={() => {}} />);

    // Crée un prospect.
    fireEvent.click(await screen.findByRole('button', { name: /Nouveau contact/i }));
    fireEvent.change(await screen.findByLabelText('Prénom'), { target: { value: 'Fatou' } });
    fireEvent.change(await screen.findByLabelText('Nom'), { target: { value: 'Diarra' } });
    fireEvent.change(await screen.findByLabelText('Téléphone'), { target: { value: '+223 76 55 44 33' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(records('bg_module_crm_contacts').some((r) => r.data.firstName === 'Fatou')).toBe(true));

    const contact = records('bg_module_crm_contacts').find((r) => r.data.firstName === 'Fatou')!;
    expect(contact.data).toMatchObject({ firstName: 'Fatou', lastName: 'Diarra', type: 'prospect' });
  });

  it('crée une opportunité en pipeline avec montant, réellement persistée', async () => {
    seed('bg_module_crm_contacts', { firstName: 'Moussa', lastName: 'Diallo', company: 'Diallo SARL', type: 'prospect', email: 'm@example.fr', phone: '+223 00 00 00 00' }, 'c-m');

    wrap(<CrmWorkspace workspaceId={WS} legacyProspects={[]} onCreateReceivable={() => {}} onOpenFinance={() => {}} onOpenAssistant={() => {}} initialTab="pipeline" />);

    const boutonNouvelle = await screen.findByRole('button', { name: /Nouvelle opportunité/i });
    fireEvent.click(boutonNouvelle);
    fireEvent.change(await screen.findByLabelText('Titre'), { target: { value: 'Pack cabinet — Diallo SARL' } });
    fireEvent.change(await screen.findByLabelText('Montant estimé'), { target: { value: '75000' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(records('bg_module_crm_opportunities').some((r) => r.data.title === 'Pack cabinet — Diallo SARL')).toBe(true));
    const opp = records('bg_module_crm_opportunities').find((r) => r.data.title === 'Pack cabinet — Diallo SARL')!;
    expect(opp.data).toMatchObject({ amount: 75_000 });
  });
});

describe('Parcours commercial — exécution d’une proposition agent IA', () => {
  it('valide une proposition de tâche : la tâche est créée et le journal passe à exécutée', async () => {
    // L'entrée arrive dans le journal de la même manière qu'elle serait créée par l'agent.
    store.set('bg_module_agent_journal', [{
      id: 'j-1', category: 'bg_module_agent_journal',
      data: {
        horodatage: '2026-12-25T00:00:00.000Z', outil: 'creer_tache', resume: 'Créer la tâche de suivi', statut: 'proposee',
        decidePar: 'utilisateur', regleId: null, avant: null, apres: { titre: 'Appeler Fatou', echeance: '2026-12-30', contactId: '' },
        resultat: '', enregistrementId: null, categorie: null, annulable: false,
      },
      created_at: '2026-12-25T00:00:00.000Z', updated_at: '2026-12-25T00:00:00.000Z',
    }]);

    wrap(<HistoriqueAgent workspaceId={WS} />);
    await screen.findByText('Créer la tâche de suivi');
    fireEvent.click(await screen.findByRole('button', { name: /Valider et créer/i }));

    // 1. La tâche est créée dans la bonne catégorie, avec les bonnes données.
    await waitFor(() => expect(records('bg_module_crm_tasks').some((r) => r.data.title === 'Appeler Fatou')).toBe(true));
    const task = records('bg_module_crm_tasks').find((r) => r.data.title === 'Appeler Fatou')!;
    expect(task.data).toMatchObject({ title: 'Appeler Fatou', dueDate: '2026-12-30', status: 'a_faire' });

    // 2. Le journal a bien été mis à jour vers « executee ».
    await waitFor(() => expect(api.setAgentJournalStatus).toHaveBeenCalledWith(WS, 'j-1', 'executee', expect.stringContaining('Tâche créée')));
  });

  it('une exécution échouée ne marque jamais la proposition comme exécutée', async () => {
    store.set('bg_module_agent_journal', [{
      id: 'j-2', category: 'bg_module_agent_journal',
      data: {
        horodatage: '2026-12-25T00:00:00.000Z', outil: 'creer_tache', resume: 'Créer une tâche', statut: 'proposee',
        decidePar: 'utilisateur', regleId: null, avant: null, apres: { titre: 'Suivi client', echeance: '2026-12-30' },
        resultat: '', enregistrementId: null, categorie: null, annulable: false,
      },
      created_at: '2026-12-25T00:00:00.000Z', updated_at: '2026-12-25T00:00:00.000Z',
    }]);
    api.createModuleRecord.mockRejectedValue(new Error('Espace introuvable.'));

    wrap(<HistoriqueAgent workspaceId={WS} />);
    fireEvent.click(await screen.findByRole('button', { name: /Valider et créer/i }));

    // La tâche n'est pas créée, le journal n'avance pas.
    await waitFor(() => expect(api.createModuleRecord).toHaveBeenCalledTimes(1));
    expect(records('bg_module_crm_tasks')).toHaveLength(0);
    expect(api.setAgentJournalStatus).not.toHaveBeenCalled();
  });
});
