import type { ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Clock3, Database, Layers3, ShieldCheck, Sparkles } from 'lucide-react';
import { Card } from '../components/ui';
import { HelpHint, AideFonction } from '../components/HelpHint';
import History from '../pages/History';
import Projects from '../pages/Projects';
import Library from '../pages/Library';
import { StudioShell } from './components/StudioShell';

function Intro({ icon, title, children, to, linkLabel }: {
  icon: ReactNode; title: string; children: ReactNode; to: string; linkLabel: string;
}) {
  return (
    <Card className="mb-4 flex flex-wrap items-center gap-4 p-4 sm:p-5">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-500/15 text-brand-200">{icon}</span>
      <div className="min-w-0 flex-1">
        <h2 className="text-sm font-semibold text-white">{title}</h2>
        <p className="mt-1 text-xs leading-relaxed text-gris-400">{children}</p>
      </div>
      <Link to={to} className="btn btn-outline btn-sm shrink-0">{linkLabel}</Link>
    </Card>
  );
}

export function StudioGenerations() {
  return (
    <StudioShell title="Mes générations" actions={<Link to="/app/studio" className="btn btn-primary btn-sm"><Sparkles size={13} /> Nouvelle création</Link>}>
      <Intro icon={<Clock3 size={18} />} title="Suivi serveur, sans résultat simulé" to="/app/studio" linkLabel="Ouvrir le Studio UGC">
        Chaque tâche expose son statut, ses paramètres, son coût en crédits et son historique. Le suivi continue même après fermeture de la page.
      </Intro>
      <History embedded />
    </StudioShell>
  );
}

/**
 * Projets — point d’entrée unique pour retrouver son travail.
 *
 * Les anciennes vues « Mes générations » et « Mes créations enregistrées »
 * sont désormais des onglets de cette même page : aucune vidéo n’est perdue,
 * et un seul endroit suffit pour retrouver, relire et modifier.
 */
export function StudioProjects() {
  const [params, setParams] = useSearchParams();
  const vue = params.get('vue') === 'generations' ? 'generations' : params.get('vue') === 'creations' ? 'creations' : 'projets';

  const onglets = [
    { id: 'projets', label: 'Projets', icon: <Database size={14} /> },
    { id: 'generations', label: 'Vidéos générées', icon: <Clock3 size={14} /> },
    { id: 'creations', label: 'Créations enregistrées', icon: <ShieldCheck size={14} /> },
  ];

  return (
    <StudioShell title="Projets" actions={<Link to="/app/studio" className="btn btn-primary btn-sm"><Sparkles size={13} /> Créer une vidéo</Link>}>
      <Intro icon={<Layers3 size={18} />} title="Tout votre travail, au même endroit" to="/app/studio" linkLabel="Modifier une vidéo">
        Vos projets, les vidéos réellement générées et les créations enregistrées sont réunis ici. Chaque vidéo s’ouvre sur « Modifier ».
      </Intro>
      <div className="mb-4"><HelpHint title="Comprendre vos projets, générations et créations">
        <AideFonction
          utilite="Retrouver tout votre travail Studio au même endroit : vos projets en cours, les vidéos réellement générées et vos créations enregistrées."
          probleme="Sans ce classement, on confond un brouillon, une génération terminée et un fichier final — et on relance ou on perd la mauvaise version."
          usage="Ouvrez l’onglet voulu, puis la fiche d’une création pour la lire, la télécharger ou la modifier. Un modèle n’apparaît jamais comme disponible tant qu’il n’est pas réellement opérationnel."
          limites="Seuls les fichiers vérifiés après génération sont conservés dans « Créations enregistrées » ; une génération en échec reste visible dans l’historique avec son motif, sans fichier fictif."
        />
      </HelpHint></div>
      <div role="tablist" aria-label="Vue Projets" className="mb-4 flex flex-wrap items-center gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1">
        {onglets.map(({ id, label, icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={vue === id}
            data-testid={`projets-onglet-${id}`}
            onClick={() => {
              const next = new URLSearchParams(params);
              if (id === 'projets') next.delete('vue'); else next.set('vue', id);
              setParams(next);
            }}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-[12px] font-medium transition ${vue === id ? 'bg-cyan-400/[0.14] text-white' : 'text-white/55 hover:text-white'}`}
          >
            {icon} {label}
          </button>
        ))}
      </div>
      {vue === 'projets' && <Projects embedded />}
      {vue === 'generations' && <History embedded />}
      {vue === 'creations' && <Library embedded />}
    </StudioShell>
  );
}

export function StudioSaved() {
  return (
    <StudioShell title="Mes créations enregistrées" actions={<Link to="/app/historique" className="btn btn-outline btn-sm"><Clock3 size={13} /> Historique</Link>}>
      <Intro icon={<ShieldCheck size={18} />} title="Fichiers privés, pas seulement des URL temporaires" to="/app/studio" linkLabel="Nouvelle génération">
        Les vidéos réellement produites sont conservées dans le bucket Supabase Storage privé. Chaque fiche montre le modèle, les paramètres, la date, le coût et permet lecture, téléchargement, rattachement à un projet ou relance avec des paramètres similaires.
      </Intro>
      <div className="mb-4"><HelpHint title="Comprendre vos créations enregistrées">
        <AideFonction
          utilite="Conserver durablement chaque fichier réellement produit, avec son modèle, ses paramètres, sa date et son coût en crédits."
          probleme="Les liens temporaires expirent et les fichiers se perdent entre appareils ; ici, la création reste accessible depuis votre espace privé."
          usage="Ouvrez une fiche pour lire la vidéo, la télécharger, la rattacher à un projet ou relancer une génération avec des paramètres similaires aux vôtres."
          limites="Une action n’est proposée que si elle est réellement disponible pour ce fichier (par exemple la continuation d’une vidéo uniquement avec un modèle compatible)."
        />
      </HelpHint></div>
      <Library embedded />
    </StudioShell>
  );
}
