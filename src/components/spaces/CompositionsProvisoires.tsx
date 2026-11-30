/**
 * Compositions CSS provisoires des deux espaces.
 *
 * Elles ne sont PAS des illustrations : ce sont des compositions de lignes et de
 * halos, isolées ici, qui tiennent la place des visuels validés par le
 * propriétaire (`landing-hero-ugc`, `espace-studio`, etc.). Chacune est
 * volontairement `aria-hidden` et sans texte : rien n'y est inventé — ni chiffre,
 * ni donnée, ni prophétie de résultat. Le jour où le visuel validé arrive, seul
 * ce fichier change.
 *
 * Aucune bibliothèque d'images, aucun fichier lourd, aucune animation coûteuse :
 * uniquement des dégradés et des lignes, pour ne pas concurrencer le contenu.
 */

/** Studio : halo de plateau, lignes de prise de vue, cadre de tournage. */
export function StudioComposition() {
  return (
    <div aria-hidden="true" data-testid="composition-studio" className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute -left-16 top-6 h-56 w-56 rounded-full bg-[#F0389E]/25 blur-[80px]" />
      <div className="absolute right-0 top-24 h-48 w-48 rounded-full bg-[#FF8A3D]/18 blur-[70px]" />
      <div className="absolute inset-x-0 top-0 h-48 bg-[conic-gradient(from_210deg_at_50%_-10%,transparent_0deg,rgba(240,56,158,.22)_35deg,transparent_70deg,rgba(255,138,61,.16)_118deg,transparent_156deg)]" />
      {/* Sur téléphone, la place est au texte : le cadre de tournage ne
          s'affiche qu'à partir du grand écran. */}
      <div className="absolute inset-x-8 top-1/3 hidden aspect-[4/3] rounded-2xl border border-white/12 sm:block">
        <span className="absolute left-1/2 top-2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-[#F0389E]/70" />
        <span className="absolute bottom-3 left-3 h-px w-10 bg-white/25" />
        <span className="absolute bottom-3 right-3 h-px w-6 bg-[#FF8A3D]/60" />
      </div>
      <div className="absolute inset-x-10 bottom-10 hidden space-y-1.5 sm:block">
        <span className="block h-px w-full bg-gradient-to-r from-transparent via-[#F0389E]/55 to-transparent" />
        <span className="block h-px w-4/5 bg-gradient-to-r from-transparent via-[#FB7185]/40 to-transparent" />
      </div>
    </div>
  );
}

/** Grow : grille de lecture, colonnes alignées, lignes de suivi. */
export function GrowComposition() {
  return (
    <div aria-hidden="true" data-testid="composition-grow" className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,.045)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,.045)_1px,transparent_1px)] bg-[size:36px_36px] [mask-image:radial-gradient(ellipse_75%_65%_at_50%_45%,black_35%,transparent_100%)]" />
      <div className="absolute inset-x-10 top-1/3 hidden items-end gap-3 sm:flex">
        {[26, 41, 33, 52, 45, 61, 55, 70].map((height, index) => (
          <span
            key={index}
            className="flex-1 rounded-t-sm"
            style={{
              height: `${height * 3}px`,
              background: index % 2 === 0
                ? 'linear-gradient(180deg, rgba(139,43,255,.45), rgba(139,43,255,.04))'
                : 'linear-gradient(180deg, rgba(255,138,61,.4), rgba(255,138,61,.04))',
            }}
          />
        ))}
      </div>
      <div className="absolute inset-x-10 bottom-12 hidden space-y-3 sm:block">
        {[0, 1, 2, 3].map((row) => (
          <span key={row} className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-[#8b2bff]/70" />
            <span className="h-px flex-1 bg-white/12" />
            <span className="h-px w-8 bg-[#FF8A3D]/50" />
          </span>
        ))}
      </div>
    </div>
  );
}
