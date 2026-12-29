import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  contexteDocuments,
  MAX_DOCUMENTS_JOINTS,
  MAX_TEXTE_DOCUMENT_CHARS,
  parseDocumentInputs,
} from '../supabase/functions/business-grow/intelligence';
import {
  isTranscriptionModelName,
  primeProviderRegistry,
  ProviderCallError,
  transcribeWithConfig,
  transcribeWithProviders,
} from '../supabase/functions/business-grow/providers';
import {
  bornerTexteDocument,
  formatDocument,
  MAX_TEXTE_DOCUMENT_CHARS as MAX_TEXTE_DOCUMENT_CHARS_INTERFACE,
} from '../src/businessgrow/documentsJointes';

describe('parseDocumentInputs (bornes serveur des documents joints)', () => {
  it('absent ou non-tableau ⇒ aucun document, aucune perte signalée', () => {
    expect(parseDocumentInputs(undefined)).toEqual({ documents: [], ignores: [] });
    expect(parseDocumentInputs('texte')).toEqual({ documents: [], ignores: [] });
    expect(parseDocumentInputs(null)).toEqual({ documents: [], ignores: [] });
  });

  it('accepte un document valide et nomme les documents vides ignorés', () => {
    const res = parseDocumentInputs([
      { nom: 'releve.csv', mimeType: 'text/csv', texte: 'a;b\n1;2' },
      { nom: 'vide.txt', mimeType: 'text/plain', texte: '   ' },
      { nom: 'sans-texte.pdf', mimeType: 'application/pdf' },
    ]);
    expect(res.documents).toHaveLength(1);
    expect(res.documents[0]).toMatchObject({ nom: 'releve.csv', mimeType: 'text/csv' });
    expect(res.documents[0].texte).toContain('a;b');
    expect(res.ignores).toEqual(['vide.txt', 'sans-texte.pdf']);
  });

  it('plafonne à 3 documents et borne chaque texte avec mention explicite', () => {
    const longs = 'x'.repeat(MAX_TEXTE_DOCUMENT_CHARS + 500);
    const res = parseDocumentInputs([
      { nom: 'a.txt', mimeType: 'text/plain', texte: longs },
      { nom: 'b.txt', mimeType: 'text/plain', texte: 'ok' },
      { nom: 'c.txt', mimeType: 'text/plain', texte: 'ok' },
      { nom: 'd.txt', mimeType: 'text/plain', texte: 'de trop' },
    ]);
    expect(res.documents).toHaveLength(MAX_DOCUMENTS_JOINTS);
    expect(res.ignores).toEqual(['d.txt']);
    expect(res.documents[0].texte.length).toBeLessThanOrEqual(MAX_TEXTE_DOCUMENT_CHARS + 120);
    expect(res.documents[0].texte).toContain('borné à');
  });

  it('contexteDocuments : vide sans document, section nommée avec document', () => {
    expect(contexteDocuments([])).toBe('');
    const section = contexteDocuments([{ nom: 'facture.pdf', mimeType: 'application/pdf', texte: 'TOTAL 42 500' }]);
    expect(section).toContain('facture.pdf');
    expect(section).toContain('TOTAL 42 500');
    expect(section).toContain('Documents joints transmis');
  });
});

describe('documentsJointes (interface) : formats et bornes', () => {
  it('classe les formats réellement pris en charge', () => {
    expect(formatDocument('releve.pdf')).toBe('pdf');
    expect(formatDocument('contrat.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')).toBe('docx');
    expect(formatDocument('stock.xlsx')).toBe('xlsx');
    expect(formatDocument('clients.csv')).toBe('texte');
    expect(formatDocument('notes.md')).toBe('texte');
    expect(formatDocument('ancien.doc')).toBe('ancien-doc');
    expect(formatDocument('archive.zip')).toBe('inconnu');
    expect(formatDocument('VIDEO.MP4', 'video/mp4')).toBe('inconnu');
  });

  it('borne le texte extrait avec mention, aligné sur le plafond serveur', () => {
    expect(MAX_TEXTE_DOCUMENT_CHARS_INTERFACE).toBe(MAX_TEXTE_DOCUMENT_CHARS);
    const borne = bornerTexteDocument('y'.repeat(MAX_TEXTE_DOCUMENT_CHARS + 10));
    expect(borne.length).toBeLessThanOrEqual(MAX_TEXTE_DOCUMENT_CHARS + 120);
    expect(borne).toContain('borné à');
    expect(bornerTexteDocument('court')).toBe('court');
  });
});

const registryRows = [
  { provider_key: 'groq', display_name: 'Groq', adapter_kind: 'openai', default_base_url: 'https://api.groq.com/openai/v1' },
];

beforeEach(() => {
  vi.unstubAllEnvs();
  primeProviderRegistry(registryRows);
});

describe('transcription fournisseurs (réelle, jamais simulée)', () => {
  it('reconnaît les familles de modèles de transcription par leur nom', () => {
    expect(isTranscriptionModelName('whisper-large-v3-turbo')).toBe(true);
    expect(isTranscriptionModelName('voxtral-mini-latest')).toBe(true);
    expect(isTranscriptionModelName('llama-3.3-70b-versatile')).toBe(false);
  });

  it('appelle /audio/transcriptions du fournisseur avec le modèle découvert dans son catalogue', async () => {
    const appels: Array<{ url: string; init: RequestInit }> = [];
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      appels.push({ url, init: init ?? {} });
      if (url.endsWith('/models')) {
        return new Response(JSON.stringify({
          data: [{ id: 'llama-3.3-70b-versatile' }, { id: 'whisper-large-v3-turbo' }],
        }), { headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify({ text: 'Bonjour, relance Moussa demain.' }), {
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const resultat = await transcribeWithConfig(
      'groq',
      { apiKey: 'cle-test-groq', model: 'modele-test', baseUrl: 'https://api.groq.com/openai/v1' },
      { audioBase64: Buffer.from('audio-factice').toString('base64'), mimeType: 'audio/webm', language: 'fr' },
      fetcher as never,
    );

    expect(resultat.text).toBe('Bonjour, relance Moussa demain.');
    expect(resultat.model).toBe('whisper-large-v3-turbo');
    const appelTranscription = appels.find((a) => a.url.endsWith('/audio/transcriptions'));
    expect(appelTranscription).toBeTruthy();
    const formulaire = appelTranscription?.init.body as FormData;
    expect(formulaire.get('model')).toBe('whisper-large-v3-turbo');
    expect(formulaire.get('language')).toBe('fr');
    const fichier = formulaire.get('file');
    expect(fichier).toBeInstanceOf(Blob);
    expect((fichier as Blob).size).toBeGreaterThan(0);
    expect((appelTranscription?.init.headers as Record<string, string>).Authorization).toBe('Bearer cle-test-groq');
  });

  it('aucun modèle de transcription dans le catalogue ⇒ erreur explicite, pas de texte inventé', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({
      data: [{ id: 'llama-3.3-70b-versatile' }],
    }), { headers: { 'Content-Type': 'application/json' } }));

    await expect(transcribeWithConfig(
      'groq',
      { apiKey: 'cle-test-groq', model: 'modele-test', baseUrl: 'https://api.groq.com/openai/v1' },
      { audioBase64: 'AAAA', mimeType: 'audio/webm' },
      fetcher as never,
    )).rejects.toMatchObject({ code: 'TRANSCRIPTION_MODEL_NOT_FOUND' });
  });

  it('aucun fournisseur configuré (aucune clé) ⇒ TRANSCRIPTION_NOT_CONFIGURED', async () => {
    vi.stubEnv('BUSINESS_GROW_GROQ_API_KEY', '');
    const fetcher = vi.fn(async () => new Response('{}', { headers: { 'Content-Type': 'application/json' } }));
    await expect(transcribeWithProviders(
      { audioBase64: 'AAAA', mimeType: 'audio/webm' },
      fetcher as never,
    )).rejects.toBeInstanceOf(ProviderCallError);
    await expect(transcribeWithProviders(
      { audioBase64: 'AAAA', mimeType: 'audio/webm' },
      fetcher as never,
    )).rejects.toMatchObject({ code: 'TRANSCRIPTION_NOT_CONFIGURED' });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
