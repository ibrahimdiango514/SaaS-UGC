/**
 * Cartes des deux espaces SORAHNEX — source unique.
 *
 * Même bloc sur la page d'après-connexion et dans la landing : un titre, une
 * phrase d'une ligne, un visuel, un bouton. Aucune liste de puces, aucun chiffre,
 * aucun résultat promis.
 *
 * Chaque espace se distingue par son ambiance visuelle (lumière de plateau
 * magenta pour Studio, lumière naturelle et chaleur de boutique pour Grow), pas
 * par un catalogue de fonctionnalités.
 *
 * PROVISOIRE : aucune référence de mise en page du propriétaire n'est présente
 * dans le dépôt pour ces deux blocs. La composition ci-dessous est une
 * proposition, à valider ou remplacer. Les visuels sont des illustrations
 * générées, jamais des photos de clients.
 */
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { cn } from '../ui';

export interface EspacePresentation {
  id: 'studio' | 'grow';
  titre: string;
  phrase: string;
  image: { src: string; alt: string };
  entree: { to: string; label: string };
  /** Ambiance : teinte d'accent et dégradé de fond propres à l'espace. */
  accent: string;
  halo: string;
  bouton: string;
}

export const ESPACES: EspacePresentation[] = [
  {
    id: 'studio',
    titre: 'Studio',
    phrase: 'Vos vidéos publicitaires, du modèle choisi au fichier reçu.',
    image: {
      src: '/landing/visuels/espace-studio.webp',
      alt: 'Panneaux de montage translucides, miniatures de plans produit et ligne de temps magenta dans une scène sombre.',
    },
    entree: { to: '/app/studio', label: 'Entrer dans Studio' },
    accent: 'text-cyan-200',
    halo: 'bg-[radial-gradient(ellipse_at_30%_0%,rgba(34,211,238,.16),transparent_60%),#050b11]',
    bouton: 'bg-gradient-to-r from-cyan-300 via-cyan-400 to-teal-300 text-[#03202b] shadow-[0_14px_40px_rgba(34,211,238,.25)]',
  },
  {
    id: 'grow',
    titre: 'Grow',
    phrase: 'Votre activité, lue d’un seul regard, sans disperser vos données.',
    image: {
      src: '/landing/visuels/grow-commercant.webp',
      alt: 'Comptoir de boutique en bois laqué, carnet fermé et balance de laiton sous une lumière violette et ambrée.',
    },
    entree: { to: '/app/business', label: 'Entrer dans Grow' },
    accent: 'text-[#CDB6FF]',
    halo: 'bg-[radial-gradient(ellipse_at_70%_0%,rgba(167,139,250,.16),transparent_60%),#0a0812]',
    bouton: 'border border-[#8b2bff]/45 bg-[#8b2bff]/15 text-white',
  },
];

/**
 * Une carte d'espace : visuel, titre, une ligne, une entrée. Rien d'autre.
 *
 * La hauteur du visuel est fixe pour que les deux cartes s'alignent quel que
 * soit le texte ; sur mobile elles s'empilent sans chevauchement de titre.
 */
export function CarteEspace({ espace, niveau = 2, className, image }: {
  espace: EspacePresentation;
  niveau?: 2 | 3;
  className?: string;
  /** Autre visuel du même espace (la landing montre une créatrice au travail). */
  image?: { src: string; alt: string };
}) {
  const Titre = niveau === 2 ? 'h2' : 'h3';
  return (
    <section
      data-testid={`espace-${espace.id}`}
      aria-labelledby={`titre-espace-${espace.id}`}
      className={cn('relative isolate overflow-hidden rounded-3xl border border-white/10', espace.halo, className)}
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden sm:aspect-[16/9]">
        <img
          src={(image ?? espace.image).src}
          alt={(image ?? espace.image).alt}
          width={1280}
          height={720}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover"
        />
        {/* Fondu discret : le texte reste SOUS le visuel, jamais dessus. */}
        <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
      </div>
      <div className="relative px-5 pb-5 pt-4 sm:px-6 sm:pb-6">
        <Titre id={`titre-espace-${espace.id}`} className="font-display text-3xl font-semibold tracking-[-0.04em] text-white sm:text-4xl">
          {espace.titre}
        </Titre>
        <p className="mt-2 max-w-md text-[13.5px] leading-6 text-[#D9CFE4]">{espace.phrase}</p>
        <Link
          to={espace.entree.to}
          className={cn(
            'mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 text-[13.5px] font-semibold transition hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A3D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#050106]',
            espace.bouton,
          )}
        >
          {espace.entree.label}
          <ArrowRight size={15} />
        </Link>
      </div>
    </section>
  );
}
