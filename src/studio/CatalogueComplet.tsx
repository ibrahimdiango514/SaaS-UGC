import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Loader2, Search, Sparkles } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { StudioShell } from './components/StudioShell';
import {
  MENTION_BIENTOT,
  PRIX_NON_PUBLIE,
  filtrerModeles,
  libelleDisponibilite,
  libellePrix,
  type ModeleCatalogue,
} from './catalogue/prix';

/**
 * Catalogue complet du Studio (dérogation écrite du 2026-12-01 : l'affichage
 * est autorisé, la dépense ne l'est pas). Lecture seule, aucun état modifiable,
 * aucun lancement de génération depuis cette page.
 */
const PAGE = 300;
const MAX_PAGES = 12;

export default function CatalogueComplet() {
  const [modeles, setModeles] = useState<ModeleCatalogue[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [categories, setCategories] = useState<{ categorie: string; total: number }[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [recherche, setRecherche] = useState('');
  const [categorie, setCategorie] = useState('');

  useEffect(() => {
    let vivant = true;
    void (async () => {
      const cumul: ModeleCatalogue[] = [];
      let curseur = '';
      try {
        for (let page = 0; page < MAX_PAGES; page += 1) {
          const { data, error } = await supabase.rpc('studio_catalogue_page', {
            p_query: '', p_category: '', p_after: curseur, p_limit: PAGE,
          });
          if (error) throw error;
          const charge = data as { total?: number; items?: ModeleCatalogue[]; next_cursor?: string | null; categories?: { categorie: string; total: number }[] } | null;
          cumul.push(...(charge?.items ?? []));
          if (page === 0) {
            if (!vivant) return;
            setTotal(charge?.total ?? null);
            setCategories(charge?.categories ?? []);
          }
          curseur = charge?.next_cursor ?? '';
          if (!curseur) break;
        }
        if (!vivant) return;
        setModeles(cumul);
      } catch {
        if (!vivant) return;
        setErreur('Le catalogue complet ne peut pas être chargé pour le moment.');
      } finally {
        if (vivant) setChargement(false);
      }
    })();
    return () => { vivant = false; };
  }, []);

  const filtres = useMemo(
    () => filtrerModeles(categorie ? modeles.filter((m) => m.categorie === categorie) : modeles, recherche),
    [modeles, recherche, categorie],
  );

  const prixPublies = useMemo(() => modeles.filter((m) => libellePrix(m) !== PRIX_NON_PUBLIE).length, [modeles]);

  return (
    <StudioShell
      title="Catalogue"
      actions={<Link to="/app/studio" className="btn btn-outline btn-sm"><ArrowLeft size={13} /> Retour au Studio</Link>}
    >
      <div className="space-y-4">
        <div className="rounded-2xl border border-brand-200/[0.14] bg-[#080411] p-4 sm:p-5">
          <h2 className="text-sm font-semibold text-white">Tout ce que Studio sait produire</h2>
          <p className="mt-1 text-xs leading-relaxed text-gris-400">
            Le catalogue est visible en entier, sans solde. Une entrée marquée « {MENTION_BIENTOT} » n'est pas encore
            connectée : elle ne peut pas être lancée. Un prix absent s'affiche « {PRIX_NON_PUBLIE} » et ne donne lieu à aucun crédit.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[11.5px]">
            <span className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-white/70">
              {chargement ? 'Chargement…' : `${total ?? modeles.length} modèles`}
            </span>
            <span className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-white/70">
              {prixPublies} prix publiés
            </span>
            <span className="rounded-lg border border-[#FF8A3D]/25 bg-[#FF8A3D]/[0.07] px-2.5 py-1 text-[#FFC49B]">
              {Math.max(modeles.length - modeles.filter((m) => !m.bientot).length, 0)} en préparation
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <label className="relative flex-1">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/35" />
            <input
              type="search"
              value={recherche}
              onChange={(event) => setRecherche(event.target.value)}
              placeholder="Rechercher un modèle ou un usage"
              aria-label="Rechercher un modèle"
              className="input w-full pl-9"
            />
          </label>
          <select
            value={categorie}
            onChange={(event) => setCategorie(event.target.value)}
            aria-label="Filtrer par catégorie"
            className="input sm:w-64"
          >
            <option value="">Toutes les catégories</option>
            {categories.map((entry) => (
              <option key={entry.categorie} value={entry.categorie}>{entry.categorie} ({entry.total})</option>
            ))}
          </select>
        </div>

        {chargement ? (
          <div className="flex items-center gap-2 text-xs text-gris-400"><Loader2 size={14} className="animate-spin" /> Chargement du catalogue…</div>
        ) : erreur ? (
          <div role="alert" className="rounded-xl border border-[#FB7185]/30 bg-[#FB7185]/[0.06] p-3 text-xs text-[#FFC2CE]">{erreur}</div>
        ) : (
          <ul data-testid="catalogue-complet" className="grid gap-1.5 sm:grid-cols-2 xl:grid-cols-3">
            {filtres.map((modele) => {
              const prix = libellePrix(modele);
              return (
                <li key={modele.id} className="flex min-w-0 items-center gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] text-white/85">{modele.nom}</span>
                    <span className="block truncate text-[10.5px] text-white/35">{modele.categorie}</span>
                  </span>
                  <span className={`shrink-0 text-[10.5px] ${prix === PRIX_NON_PUBLIE ? 'text-white/35' : 'text-white/70'}`}>{prix}</span>
                  <span className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[9.5px] ${
                    modele.bientot
                      ? 'border-[#FF8A3D]/30 bg-[#FF8A3D]/[0.08] text-[#FFC49B]'
                      : 'border-emerald-400/25 bg-emerald-400/[0.07] text-emerald-200'
                  }`}>{libelleDisponibilite(modele)}</span>
                </li>
              );
            })}
          </ul>
        )}

        {!chargement && !erreur && filtres.length === 0 && (
          <p className="flex items-center gap-2 text-xs text-gris-400"><Sparkles size={13} /> Aucun modèle ne correspond à cette recherche.</p>
        )}
      </div>
    </StudioShell>
  );
}
