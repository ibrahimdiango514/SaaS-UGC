/**
 * Logos des réseaux sociaux affichés dans SORAHNEX Connect.
 *
 * Les glyphes sont dessinés localement (aucun appel réseau, aucun secret) aux
 * couleurs officielles de chaque réseau. Ils servent à identifier le réseau
 * du compte connecté — jamais le fournisseur technique de publication.
 */

function Glyphe({ slug }: { slug: string }) {
  const commun = 'h-full w-full';
  switch (slug) {
    case 'facebook':
      return (
        <svg viewBox="0 0 24 24" className={commun} fill="currentColor" aria-hidden="true">
          <path d="M13.6 21v-7.1h2.4l.4-2.9h-2.8V9.1c0-.8.3-1.4 1.5-1.4h1.7V5.1c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.4-4 4v2H8v2.9h2.4V21h3.2z" />
        </svg>
      );
    case 'instagram':
      return (
        <svg viewBox="0 0 24 24" className={commun} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'tiktok':
      return (
        <svg viewBox="0 0 24 24" className={commun} fill="currentColor" aria-hidden="true">
          <path d="M16.6 3c.4 2.2 1.8 3.6 4 3.9v3c-1.6 0-3-.5-4-1.3v6.6c0 3.4-2.4 5.8-5.6 5.8A5.6 5.6 0 0 1 5.4 15c0-3.2 2.6-5.7 6.1-5.6v3.1c-1.8-.3-3.1.9-3.1 2.5 0 1.5 1.1 2.7 2.6 2.7 1.7 0 2.8-1.2 2.8-3.2V3h2.8z" />
        </svg>
      );
    case 'linkedin':
      return (
        <svg viewBox="0 0 24 24" className={commun} fill="currentColor" aria-hidden="true">
          <path d="M6.9 8.6H3.8V21h3.1V8.6zM5.3 3a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.8zM12.5 21v-6.3c0-1.6.8-2.7 2.3-2.7 1.4 0 2 .9 2 2.7V21h3.1v-6.9c0-3.3-1.8-4.9-4.1-4.9-1.9 0-2.8 1.1-3.3 1.9V8.6H9.4c0 .8 0 12.4 0 12.4h3.1z" />
        </svg>
      );
    case 'youtube':
      return (
        <svg viewBox="0 0 24 24" className={commun} aria-hidden="true">
          <rect x="2.5" y="5" width="19" height="14" rx="4" fill="currentColor" />
          <path d="M10.2 9.3v5.4l4.8-2.7-4.8-2.7z" fill="#FF0000" />
        </svg>
      );
    case 'twitter':
      return (
        <svg viewBox="0 0 24 24" className={commun} fill="currentColor" aria-hidden="true">
          <path d="M4 3l6.9 9.3L4.3 21h2.6l5.1-6.8 4.7 6.8H20l-7.2-9.7L19.4 3h-2.6l-4.6 6.1L8 3H4z" />
        </svg>
      );
    case 'pinterest':
      return <span className="font-serif text-[1.15em] font-bold italic leading-none">P</span>;
    case 'threads':
      return <span className="text-[1.05em] font-bold leading-none">@</span>;
    case 'bluesky':
      return (
        <svg viewBox="0 0 24 24" className={commun} fill="currentColor" aria-hidden="true">
          <path d="M12 12.2C9.8 8.9 6.9 5.3 3.9 4.2 2.2 3.6 1 4.6 1.3 6.8c.2 1.9 1.7 4.3 3.8 5.1-1.8.6-2.8 1.9-2 3.2.8 1.4 3.9 1.6 6.4.4l2.5-1.3 2.5 1.3c2.5 1.2 5.6 1 6.4-.4.8-1.3-.2-2.6-2-3.2 2.1-.8 3.6-3.2 3.8-5.1.3-2.2-.9-3.2-2.6-2.6-3 1.1-5.9 4.7-8.1 8z" />
        </svg>
      );
    case 'googlebusiness':
      return <span className="text-[1.05em] font-bold leading-none">G</span>;
    case 'snapchat':
      return (
        <svg viewBox="0 0 24 24" className={commun} fill="currentColor" aria-hidden="true">
          <path d="M12 3c3 0 5 2.2 5 5.2 0 2 .3 3.2 1.2 4.3.6.8 1.5 1.4 2.4 1.8.4.2.4.7 0 1-.8.7-2 .9-3.1.8-.3 0-.5.1-.6.4-.3.7-1 1.4-1.9 1.7-.4.1-.8 0-1-.3-.4-.5-1-.8-2-.8s-1.6.3-2 .8c-.2.3-.6.4-1 .3-.9-.3-1.6-1-1.9-1.7-.1-.3-.3-.4-.6-.4-1.1.1-2.3-.1-3.1-.8-.4-.3-.4-.8 0-1 .9-.4 1.8-1 2.4-1.8.9-1.1 1.2-2.3 1.2-4.3C7 5.2 9 3 12 3z" />
        </svg>
      );
    case 'reddit':
      return (
        <svg viewBox="0 0 24 24" className={commun} aria-hidden="true">
          <ellipse cx="12" cy="14" rx="7.5" ry="5.5" fill="currentColor" />
          <path d="M13.5 8.8l1.8-4 3.2.7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="18.6" cy="5.3" r="1.4" fill="currentColor" />
          <circle cx="9.5" cy="13.7" r="1.1" fill="#FF4500" />
          <circle cx="14.5" cy="13.7" r="1.1" fill="#FF4500" />
          <path d="M9.5 16.3c1.6 1 3.4 1 5 0" fill="none" stroke="#FF4500" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      );
    case 'whatsapp':
      return (
        <svg viewBox="0 0 24 24" className={commun} aria-hidden="true">
          <path d="M12 3a9 9 0 0 0-7.7 13.6L3 21l4.5-1.3A9 9 0 1 0 12 3z" fill="currentColor" />
          <path d="M9.2 8.4c.2-.5.4-.5.6-.5h.5c.2 0 .4 0 .5.4l.6 1.6c.1.2 0 .4-.1.6l-.4.5c.7 1.2 1.5 2 2.7 2.6l.5-.4c.2-.1.4-.2.6-.1l1.5.7c.4.2.4.5.1.8-.6.8-1.5 1-2.4.7-2.6-.7-4.9-3-5.7-5.6-.2-.8-.1-1.6.4-2.2l.6-.1z" fill="#25D366" />
        </svg>
      );
    case 'telegram':
      return (
        <svg viewBox="0 0 24 24" className={commun} fill="currentColor" aria-hidden="true">
          <path d="M21.3 3.2L2.9 10.3c-.9.3-.9 1.6.1 1.9l4.6 1.5 1.8 5.6c.2.7 1.1.9 1.6.3l2.6-2.6 4.9 3.6c.7.5 1.7.1 1.9-.7l2.5-15c.2-1-1-1.8-1.6-1.7zM8.6 13.2l9.7-6.1c.2-.1.4.2.2.3l-8.2 7.4-.3 3-1.4-4.6z" />
        </svg>
      );
    case 'discord':
      return (
        <svg viewBox="0 0 24 24" className={commun} aria-hidden="true">
          <path d="M5.2 5.6C7.3 4.3 9.6 3.7 12 3.7s4.7.6 6.8 1.9c1.4 2.1 2.1 4.6 2.2 7.2 0 2.4-.7 4.8-1.9 6.9-1.5-.6-2.9-1.4-4.1-2.5-.4-.3-.9-.3-1.3 0-.5.4-1.1.6-1.7.6s-1.2-.2-1.7-.6c-.4-.3-.9-.3-1.3 0-1.2 1.1-2.6 1.9-4.1 2.5C3.7 17.6 3 15.2 3 12.8c.1-2.6.8-5.1 2.2-7.2z" fill="currentColor" />
          <circle cx="8.6" cy="13.2" r="1.7" fill="#5865F2" />
          <circle cx="15.4" cy="13.2" r="1.7" fill="#5865F2" />
        </svg>
      );
    case 'slack':
      return (
        <svg viewBox="0 0 24 24" className={commun} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
          <path d="M9 3L7 21M17 3l-2 18M4 8.5h17M3 15.5h17" />
        </svg>
      );
    default:
      return <span className="text-[1.05em] font-bold uppercase leading-none">{slug.charAt(0) || '•'}</span>;
  }
}

export function LogoReseau({
  slug,
  couleur,
  taille = 40,
}: {
  slug: string;
  couleur: string;
  taille?: number;
}) {
  const glyphe = Math.round(taille * 0.62);
  return (
    <span
      aria-hidden="true"
      title={slug}
      className="flex shrink-0 items-center justify-center rounded-[28%] text-white shadow-inner"
      style={{
        width: taille,
        height: taille,
        backgroundColor: couleur,
        fontSize: glyphe,
      }}
    >
      <span style={{ width: glyphe, height: glyphe }} className="flex items-center justify-center">
        <Glyphe slug={slug} />
      </span>
    </span>
  );
}
