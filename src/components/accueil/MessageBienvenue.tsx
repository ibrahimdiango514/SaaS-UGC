/**
 * Message de bienvenue — une fois par session, sans popup.
 *
 * ## Comportement
 *  - Il s'affiche DANS la page (bandeau en haut de l'espace concerné), jamais
 *    en fenêtre modale, jamais au-dessus du contenu, sans bouton à cliquer.
 *  - Il apparaît une seule fois par session : la session est mémorisée dans
 *    `sessionStorage` (`sorahn.a.bienvenue`), pas dans le stockage persistant.
 *    Un nouvel onglet ou une nouvelle session peut donc le revoir, jamais deux
 *    fois dans la même session.
 *  - Le texte vient de `messages-bienvenue.ts` (bibliothèque PROVISOIRE). Le
 *    choix évite la répétition immédiate du dernier message vu.
 *  - Le contexte disponible (prénom, espace) adapte la phrase ; quand une
 *    donnée manque, la variante sans cette donnée est utilisée. Rien n'est
 *    inventé pour compléter une phrase.
 */
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  appliquerContexte, choisirMessage, momentDeLaJournee,
  type EspaceContexte, type MessageBienvenue as Message,
} from './messages-bienvenue';

const CLE_SESSION = 'sorahn.a.bienvenue';
const CLE_DERNIER = 'sorahn.a.bienvenue.dernier';

function lire(cle: string): string | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage.getItem(cle);
  } catch {
    return null;
  }
}

function ecrire(cle: string, valeur: string): void {
  try {
    if (typeof window !== 'undefined') window.sessionStorage.setItem(cle, valeur);
  } catch {
    /* stockage refusé : le message s'affiche une fois puis disparaît au rechargement. */
  }
}

function prenomDuProfil(nom: string | null | undefined): string | null {
  const premier = (nom ?? '').trim().split(/\s+/)[0] ?? '';
  // Un prénom plausible seulement : pas d'adresse e-mail, pas de chiffre.
  if (!premier || premier.length > 40 || /[@\d]/.test(premier)) return null;
  return premier;
}

export function MessageBienvenue({
  espace = 'hub',
  className = '',
}: {
  /** Espace où le message s'affiche : le texte s'adapte, sans invention. */
  espace?: EspaceContexte;
  className?: string;
}) {
  const { profile } = useAuth();
  const [message, setMessage] = useState<Message | null>(null);
  const dejaAffiche = useRef(false);

  useEffect(() => {
    if (dejaAffiche.current) return;
    dejaAffiche.current = true;
    if (lire(CLE_SESSION)) return;

    const contexte = {
      prenom: prenomDuProfil(profile?.display_name),
      espace,
      moment: momentDeLaJournee(new Date()),
    };
    const choisi = choisirMessage(contexte, lire(CLE_DERNIER));
    if (!choisi) return;
    ecrire(CLE_SESSION, '1');
    ecrire(CLE_DERNIER, choisi.id);
    setMessage(choisi);
  }, [espace, profile?.display_name]);

  if (!message) return null;

  const texte = appliquerContexte(message.texte, {
    prenom: prenomDuProfil(profile?.display_name),
    espace,
    moment: momentDeLaJournee(new Date()),
  });

  return (
    <p
      data-testid="message-bienvenue"
      data-message-id={message.id}
      role="status"
      aria-live="polite"
      className={`flex items-start gap-2.5 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-[13px] leading-6 text-[#E9E0F1] ${className}`}
    >
      <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#FF8A3D]" />
      <span>{texte}</span>
    </p>
  );
}

export default MessageBienvenue;
