/**
 * Documents joints au chat Business Grow (Lot 2) : extraction de texte
 * RÉELLE dans le navigateur avant envoi à l'agent.
 *
 * Capacités par format, toutes vérifiables (aucun contenu inventé) :
 *   - PDF  : texte extrait par pdf.js (réutilise `extractPdfText`, celui de
 *            l'assistant Studio : un PDF scanné sans couche texte est
 *            signalé, jamais « lu ») ;
 *   - DOCX : texte brut extrait par mammoth ;
 *   - XLSX : première feuille convertie en tableau texte (parseur maison
 *            sans dépendance, `extractXlsxText`) ;
 *   - CSV/TSV/TXT/MD/JSON : lus directement comme texte.
 * Tout le reste — notamment l'ancien format binaire .doc — est refusé avec
 * une explication explicite plutôt que transmis vide.
 *
 * Le texte extrait est borné à 12 000 caractères par document (même plafond
 * que le serveur, qui revalide) ; le fichier binaire lui-même n'est jamais
 * envoyé ni conservé dans l'historique : seul le texte extrait part, comme
 * pièce jointe du message en cours.
 */
import { extractPdfText, extractXlsxText } from '../files/intoAssistant';

/** Document joint prêt pour l'agent : nom, type réel et texte extrait borné. */
export interface DocumentJoint {
  nom: string;
  mimeType: string;
  texte: string;
}

/** Taille maximale d'un fichier joint (8 Mo, alignée sur l'importeur). */
export const MAX_TAILLE_DOCUMENT_OCTETS = 8_000_000;
/** Plafond de texte transmis par document (le serveur applique le même). */
export const MAX_TEXTE_DOCUMENT_CHARS = 12_000;

export type FormatDocument = 'pdf' | 'docx' | 'xlsx' | 'texte' | 'ancien-doc' | 'inconnu';

/** Classe un fichier par son extension (fonction pure, testable). */
export function formatDocument(nom: string, mimeType = ''): FormatDocument {
  const extension = nom.toLowerCase().split('.').pop() ?? '';
  if (extension === 'pdf' || mimeType === 'application/pdf') return 'pdf';
  if (extension === 'doc') return 'ancien-doc';
  if (extension === 'docx' || mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') return 'docx';
  if (extension === 'xlsx' || mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') return 'xlsx';
  if (['csv', 'tsv', 'txt', 'md', 'json', 'log'].includes(extension) || mimeType.startsWith('text/') || mimeType === 'application/json') {
    return 'texte';
  }
  return 'inconnu';
}

/** Borne un texte extrait et le dit explicitement quand il est tronqué. */
export function bornerTexteDocument(texte: string): string {
  const propre = texte.trim();
  if (propre.length <= MAX_TEXTE_DOCUMENT_CHARS) return propre;
  return `${propre.slice(0, MAX_TEXTE_DOCUMENT_CHARS)}\n\n[… texte borné à ${MAX_TEXTE_DOCUMENT_CHARS} caractères pour l’agent.]`;
}

const MIME_PAR_EXTENSION: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv',
  tsv: 'text/tab-separated-values',
  txt: 'text/plain',
  md: 'text/markdown',
  json: 'application/json',
  log: 'text/plain',
};

/**
 * Extrait le texte lisible d'un document joint. En cas d'échec, `erreur`
 * explique exactement pourquoi (format, taille, texte absent) : l'appelant
 * l'affiche et n'envoie rien — jamais de document « transmis » vide.
 */
export async function extraireTexteDocument(
  fichier: File,
): Promise<{ document?: DocumentJoint; erreur?: string }> {
  const nom = fichier.name;
  if (fichier.size > MAX_TAILLE_DOCUMENT_OCTETS) {
    return { erreur: `« ${nom} » dépasse 8 Mo : joignez un fichier plus léger (ou une partie du document).` };
  }
  const format = formatDocument(nom, fichier.type);
  if (format === 'ancien-doc') {
    return { erreur: `« ${nom} » est un ancien format Word (.doc) non lisible ici : convertissez-le en .docx ou en PDF, puis joignez-le à nouveau.` };
  }
  if (format === 'inconnu') {
    return { erreur: `« ${nom} » : format non pris en charge en pièce jointe. Formats acceptés : PDF, Word (.docx), Excel (.xlsx), CSV, texte (.txt/.md), JSON.` };
  }
  const extension = nom.toLowerCase().split('.').pop() ?? '';
  const mimeType = fichier.type || MIME_PAR_EXTENSION[extension] || 'application/octet-stream';
  try {
    if (format === 'pdf') {
      const { text, reason } = await extractPdfText(fichier);
      if (!text) return { erreur: `« ${nom} » non analysé : ${reason ?? 'aucun texte extractible.'}` };
      return { document: { nom, mimeType, texte: bornerTexteDocument(text) } };
    }
    if (format === 'xlsx') {
      const { text, reason } = await extractXlsxText(fichier);
      if (!text) return { erreur: `« ${nom} » non analysé : ${reason ?? 'aucun contenu extractible.'}` };
      return { document: { nom, mimeType, texte: bornerTexteDocument(text) } };
    }
    if (format === 'docx') {
      const mammoth = await import('mammoth');
      const resultat = await mammoth.extractRawText({ arrayBuffer: await fichier.arrayBuffer() });
      if (!resultat.value.trim()) {
        return { erreur: `« ${nom} » : aucun texte extractible dans ce document Word (document peut-être constitué d’images). Joignez des photos de ses pages.` };
      }
      return { document: { nom, mimeType, texte: bornerTexteDocument(resultat.value) } };
    }
    const texte = await fichier.text();
    if (!texte.trim()) {
      return { erreur: `« ${nom} » est vide : rien à transmettre à l’agent.` };
    }
    return { document: { nom, mimeType, texte: bornerTexteDocument(texte) } };
  } catch (e) {
    return { erreur: `« ${nom} » n’a pas pu être lu : ${e instanceof Error ? e.message : 'erreur de lecture'}.` };
  }
}
