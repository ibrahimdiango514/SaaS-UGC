/**
 * Zone d'édition du Studio — montage manuel uniquement.
 *
 * Objectif : créer une vidéo, la retrouver dans Projets, la modifier à la main.
 * L'onglet « Scripts vidéo » a été retiré : il sortait de cet objectif, et la
 * route /app/studio/scripts redirige désormais vers le montage.
 *
 * Aucun texte d'aide long : un titre court, un écran.
 */
import { FileText, Scissors } from 'lucide-react';
import MontageSimple from './MontageSimple';

export default function ZoneEdition() {
  return (
    <div data-testid="zone-edition" className="min-w-0">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-[#FF8A3D]">
            <Scissors size={12} /> Studio · édition
          </p>
          <h1 className="mt-1 font-display text-xl font-semibold tracking-[-0.03em] text-white sm:text-2xl">Édition</h1>
        </div>
        <span className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-3 text-[12px] font-medium text-white">
          <FileText size={13} className="hidden" aria-hidden="true" /> Montage manuel
        </span>
      </div>

      <div role="tabpanel" data-testid="edition-panneau-montage">
        <MontageSimple />
      </div>
    </div>
  );
}
