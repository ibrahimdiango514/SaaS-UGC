/**
 * Zone d'édition du Studio — montage manuel et scripts vidéo, au même endroit.
 *
 * Elle s'ouvre depuis le Studio et reste séparée du monteur de création : ici
 * on travaille des vidéos déjà tournées ou générées, on écrit les scripts, on
 * n'appelle aucun modèle. Les deux outils existants (§ montage, § scripts) sont
 * simplement réunis derrière une seule entrée, plutôt que dupliqués.
 *
 * Aucun texte d'aide long : un titre court, deux onglets.
 */
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { FileText, Scissors } from 'lucide-react';
import MontageSimple from './MontageSimple';
import Scripts from '../pages/Scripts';

type Onglet = 'montage' | 'scripts';

/** L'onglet suit la route : /app/studio/scripts ouvre les scripts. */
function ongletDeLaRoute(pathname: string): Onglet {
  return pathname.endsWith('/scripts') ? 'scripts' : 'montage';
}

export default function ZoneEdition() {
  const { pathname } = useLocation();
  const [onglet, setOnglet] = useState<Onglet>(() => ongletDeLaRoute(pathname));

  useEffect(() => { setOnglet(ongletDeLaRoute(pathname)); }, [pathname]);

  return (
    <div data-testid="zone-edition" className="min-w-0">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-[#FF8A3D]">
            <Scissors size={12} /> Studio · édition
          </p>
          <h1 className="mt-1 font-display text-xl font-semibold tracking-[-0.03em] text-white sm:text-2xl">Édition</h1>
        </div>
        {/* Un seul niveau de navigation : ces onglets. La barre du haut ne
            propose pas les outils, seulement le périmètre du Studio. */}
        <div role="tablist" aria-label="Outil d’édition" className="flex items-center gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1">
          {([
            { id: 'montage', label: 'Montage manuel', icon: Scissors },
            { id: 'scripts', label: 'Scripts vidéo', icon: FileText },
          ] as const).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              data-testid={`edition-onglet-${id}`}
              aria-selected={onglet === id}
              onClick={() => setOnglet(id)}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-[12px] font-medium transition ${
                onglet === id ? 'bg-[#F0389E]/[0.16] text-white' : 'text-white/55 hover:text-white'
              }`}
            >
              <Icon size={13} /> {label}
            </button>
          ))}
        </div>
      </div>

      <div role="tabpanel" data-testid={`edition-panneau-${onglet}`}>
        {onglet === 'montage' ? <MontageSimple /> : <Scripts />}
      </div>
    </div>
  );
}
