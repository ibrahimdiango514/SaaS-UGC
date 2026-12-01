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
import { useState } from 'react';
import { Clapperboard, FileText, Scissors } from 'lucide-react';
import VideoEditor from './VideoEditor';
import Scripts from '../pages/Scripts';

type Onglet = 'montage' | 'scripts';

export default function ZoneEdition() {
  const [onglet, setOnglet] = useState<Onglet>('montage');

  return (
    <div data-testid="zone-edition" className="min-w-0">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-[#FF8A3D]">
            <Scissors size={12} /> Studio · édition
          </p>
          <h1 className="mt-1 font-display text-xl font-semibold tracking-[-0.03em] text-white sm:text-2xl">Édition</h1>
        </div>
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
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-[12px] font-medium transition ${
                onglet === id ? 'bg-[#F0389E]/[0.16] text-white' : 'text-white/55 hover:text-white'
              }`}
            >
              <Icon size={13} /> {label}
            </button>
          ))}
        </div>
      </div>

      <p className="mb-4 flex items-center gap-1.5 text-[11px] text-white/40">
        <Clapperboard size={11} /> Reprendre une vidéo produite ou écrire son script.
      </p>

      <div role="tabpanel" data-testid={`edition-panneau-${onglet}`}>
        {onglet === 'montage' ? <VideoEditor /> : <Scripts />}
      </div>
    </div>
  );
}
