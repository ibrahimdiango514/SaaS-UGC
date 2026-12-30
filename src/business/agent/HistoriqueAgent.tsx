/**
 * Historique de l'agent — journal persistant, consultable, excusable, annulable.
 *
 * Chaque entrée dit QUI a décidé, QUOI, sur quoi, avec quel résultat.
 *   - une proposition (`proposee`) reçoit « Valider et créer » (enregistre la
 *     fiche métier réelle, puis bascule l'entrée en `executee`) ou « Refuser »
 *     (borne le statut, n'écrit rien) ;
 *   - le bouton « Annuler » n'apparaît que lorsque c'est réellement possible :
 *     action exécutée, déclarée annulable, rattachée à un enregistrement, et
 *     pas déjà annulée. Proposer une annulation qui échoue serait pire que
 *     ne rien proposer.
 *   - l'annulation SUPPRIME l'enregistrement métier, donc elle requiert une
 *     CONFIRMATION EXPLICITE : un clic, puis une confirmation affichée avant
 *     toute suppression.
 *
 * L'annulation CONSERVE l'historique : on écrit une entrée `annulee`, on ne
 * supprime rien — mais elle supprime bien la fiche métier liée.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, History, RotateCcw, Trash2, XCircle } from 'lucide-react';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, LoadingState, cn } from '../../components/ui';
import { useOptionalToast } from '../../context/ToastContext';
import { asAppError } from '../../lib/errors';
import { businessGrowApi } from '../api';
import { FINANCE_CATEGORIES } from '../records/useRecords';
import {
  journalRecent, marquerAnnulee, peutAnnuler, type EntreeJournal, type StatutEntree,
} from './socle/journal';
import { changerStatutEntree, lireJournal, retirerEnregistrement, type ModeJournal } from './journalApi';
import { OUTILS_AVEC_CREANCE, OUTILS_FICHE } from './executer';
import { executerPropositionOutil } from './execution';
import { outil as definitionOutil } from './socle/outils';

const TON_STATUT: Record<StatutEntree, 'success' | 'warning' | 'danger' | 'neutral'> = {
  proposee: 'warning', validee: 'success', refusee: 'neutral',
  executee: 'success', echouee: 'danger', annulee: 'neutral',
};

const LIBELLE_STATUT: Record<StatutEntree, string> = {
  proposee: 'Proposée', validee: 'Validée', refusee: 'Refusée',
  executee: 'Exécutée', echouee: 'Échouée', annulee: 'Annulée',
};

export function HistoriqueAgent({ workspaceId }: { workspaceId: string | null }) {
  const toast = useOptionalToast();
  const [entrees, setEntrees] = useState<EntreeJournal[]>([]);
  const [mode, setMode] = useState<ModeJournal>('dedie');
  const [loading, setLoading] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState<string | null>(null);
  const [filtre, setFiltre] = useState<'tous' | 'proposee' | 'executee'>('tous');
  /** Entrée dont l'annulation est confirmée : le bouton d'annulation se transforme. */
  const [annulationConfirmee, setAnnulationConfirmee] = useState<string | null>(null);

  const charger = useCallback(async () => {
    if (!workspaceId) {
      setEntrees([]);
      setErreur('Aucune entreprise active.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setErreur(null);
    try {
      const page = await lireJournal(workspaceId, 100);
      setEntrees(page.entrees);
      setMode(page.mode);
    } catch (cause) {
      setErreur(asAppError(cause).message);
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => { void charger(); }, [charger]);
  const visibles = useMemo(() => {
    const recentes = journalRecent(entrees, 100);
    return filtre === 'tous' ? recentes : recentes.filter((entree) => entree.statut === filtre);
  }, [entrees, filtre]);

  /** Nombre d'actions réellement exécutées et encore annulables. */
  const annulables = entrees.filter(peutAnnuler).length;

  /**
   * Valide une proposition : enregistre la fiche métier réelle (ou accepte
   * sans écriture), puis conserve la transition du journal. L'écriture métier
   * n'a lieu QUE sur cet appui — ni à la proposition ni au rendu.
   */
  const valider = async (entree: EntreeJournal) => {
    if (!workspaceId || entree.statut !== 'proposee') return;
    if (!entree.outil) {
      toast?.error('Outil non reconnu : cette action ne peut pas être exécutée depuis ici.');
      return;
    }
    setEnCours(entree.id);
    try {
      const donnees = entree.apres ?? {};
      const fichePresente = (OUTILS_FICHE as readonly string[]).includes(entree.outil);
      // Outil lié à une créance : la créance DOIT exister. Lecture paresseuse,
      // à la validation seulement — jamais au montage.
      if (OUTILS_AVEC_CREANCE.includes(entree.outil)) {
        const creanceId = typeof donnees.creanceId === 'string' ? donnees.creanceId : '';
        if (!creanceId) {
          toast?.error('Cette proposition ne porte aucune créance : impossible de l’exécuter.');
          return;
        }
        const result = await businessGrowApi.listModuleRecords(FINANCE_CATEGORIES.receivables, workspaceId);
        const ids = new Set((result.records ?? []).map((r) => r.id));
        if (!ids.has(creanceId)) {
          toast?.error('Créance introuvable : cette proposition ne peut pas être exécutée. Rechargez avant de réessayer.');
          return;
        }
      }
      if (fichePresente) {
        let recordId: string;
        let fiche: { categorie: string; message: string };
        try {
          const resultatExecution = await executerPropositionOutil(
            entree.outil, donnees, workspaceId,
            { today: new Date().toISOString().slice(0, 10), dedupeKey: `agent:journal:${entree.id}` },
          );
          recordId = resultatExecution.recordId;
          fiche = { categorie: resultatExecution.categorie, message: resultatExecution.message };
        } catch (createCause) {
          // La fiche n'a RIEN été créée : l'entrée reste « proposée », honnêtement.
          toast?.error(asAppError(createCause).message);
          return;
        }
        const resultat = `${fiche.message} (fiche ${recordId})`;
        // La transition passe par la même voie que tout le journal. En repli,
        // le réenregistrement porte l'annulabilité + l'identifiant ; en dédié,
        // seul statut et résultat sont persistés (l'annulation sera absente
        // tant que le serveur ne expose pas les champs — honnêtement affiché).
        try {
          const enriched = { ...entree, statut: 'executee' as const, annulable: definitionOutil(entree.outil).annulable, enregistrementId: recordId, categorie: fiche.categorie };
          const journalMode = await changerStatutEntree(workspaceId, enriched, 'executee', resultat);
          setMode(journalMode);
          setEntrees((precedent) => precedent.map((ligne) => (ligne.id === entree.id ? (
            journalMode === 'repli'
              ? enriched
              : { ...ligne, statut: 'executee' as const, resultat }
          ) : ligne)));
          toast?.success(fiche.message);
        } catch (journalCause) {
          // La fiche EXISTE, l'entrée reste « proposée » : on le dit, on ne
          // simule pas une exécution. La clé de déduplication fait qu'une
          // nouvelle tentative récupère l'enregistrement existant au lieu d'en
          // créer un second.
          toast?.error(
            `La fiche a été créée (fiche ${recordId}) mais le journal n'a pas pu être mis à jour : ${asAppError(journalCause).message}. Rechargez l'historique avant de réessayer.`,
          );
        }
      } else {
        // Outil sans fiche (message, facture, devis) : acceptation explicite.
        const resultat = 'Proposition acceptée — l’action métier se fait dans l’écran dédié.';
        setMode(await changerStatutEntree(workspaceId, entree, 'validee', resultat));
        setEntrees((precedent) => precedent.map((ligne) => (ligne.id === entree.id ? {
          ...ligne, statut: 'validee', resultat,
        } : ligne)));
        toast?.success('Proposition acceptée. Vérifiez l’action dans l’écran dédié.');
      }
    } catch (cause) {
      // L'entrée reste `proposee` : on ne marque jamais une exécution sans un résultat réel.
      toast?.error(asAppError(cause).message);
    } finally {
      setEnCours(null);
    }
  };

  /** Refuse une proposition : le badge passe à « Refusée » sans rien écrire. */
  const refuser = async (entree: EntreeJournal) => {
    if (!workspaceId || entree.statut !== 'proposee') return;
    setEnCours(entree.id);
    try {
      const resultat = 'Refusée par vous depuis l’historique.';
      setMode(await changerStatutEntree(workspaceId, entree, 'refusee', resultat));
      setEntrees((precedent) => precedent.map((ligne) => (ligne.id === entree.id ? {
        ...ligne, statut: 'refusee', resultat,
      } : ligne)));
      toast?.info('Proposition refusée.');
    } catch (cause) {
      toast?.error(asAppError(cause).message);
    } finally {
      setEnCours(null);
    }
  };

  const annuler = async (entree: EntreeJournal) => {
    if (!workspaceId || !peutAnnuler(entree)) return;
    // Double garde : l'annulation SUPPRIME l'enregistrement métier. La
    // confirmation est explicite — sans elle, le bouton montre « Annuler »
    // et un second clic déclenche la suppression.
    if (annulationConfirmee !== entree.id) {
      setAnnulationConfirmee(entree.id);
      return;
    }
    setAnnulationConfirmee(null);
    setEnCours(entree.id);
    try {
      // 1. On retire d'abord la donnée métier écrite.
      await retirerEnregistrement(workspaceId, entree.categorie!, entree.enregistrementId!);
      // 2. Puis on marque l'entrée annulée : le serveur ne réécrit QUE le
      //    statut, le reste de l'entrée (montant, résumé, décision) est figé.
      const annulee = marquerAnnulee(entree, 'vous');
      setMode(await changerStatutEntree(workspaceId, entree, 'annulee', annulee.resultat));
      setEntrees((precedent) => precedent.map((ligne) => (ligne.id === entree.id ? annulee : ligne)));
      toast?.success('Action annulée. L’historique en garde la trace.');
    } catch (cause) {
      // L'entrée n'est PAS marquée annulée si la donnée n'a pas pu être
      // retirée : afficher « annulée » sans l'avoir fait serait un mensonge.
      setAnnulationConfirmee(null);
      toast?.error(asAppError(cause).message);
    } finally {
      setEnCours(null);
    }
  };

  if (loading) return <LoadingState label="Chargement de l’historique…" />;
  if (erreur) return <ErrorState message={erreur} onRetry={() => void charger()} />;

  return (
    <Card data-testid="historique-agent">
      <CardHeader
        title="Historique de l’agent"
        description="Chaque demande, décision et action, avec sa trace. Rien n’est effacé."
        action={<Badge tone="neutral">{entrees.length} entrée(s)</Badge>}
      />

      {mode === 'repli' && (
        <p className="mb-2 rounded-lg border border-amber-500/25 bg-amber-500/[0.06] px-2.5 py-1.5 text-[10.5px] text-amber-200/90">
          Journal en mode compatible : le serveur déployé ne connaît pas encore le journal dédié.
          Les entrées affichées sont réelles, mais la limite de volume est celle du stockage de module.
        </p>
      )}

      {entrees.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1" role="group" aria-label="Filtrer l’historique">
          {([['tous', 'Tout'], ['proposee', 'Proposées'], ['executee', 'Exécutées']] as const).map(([valeur, label]) => (
            <Button key={valeur} size="sm" variant={filtre === valeur ? 'primary' : 'ghost'} aria-pressed={filtre === valeur} onClick={() => setFiltre(valeur)}>
              {label}
            </Button>
          ))}
          {annulables > 0 && <span className="self-center text-[10px] text-gris-400">{annulables} annulable(s)</span>}
        </div>
      )}

      {visibles.length === 0 ? (
        <EmptyState
          icon={<History size={22} />}
          title={entrees.length === 0 ? 'Aucune action de l’agent' : 'Aucune entrée dans ce filtre'}
          description={entrees.length === 0
            ? 'Utilisez « L’agent s’en occupe » dans le briefing, ou demandez une action dans l’assistant : chaque proposition apparaîtra ici.'
            : 'Changez de filtre pour voir le reste de l’historique.'}
        />
      ) : (
        <ul className="liste-mobile overflow-hidden rounded-xl border border-white/[0.06]">
          {visibles.map((entree) => (
            <li key={entree.id} className="px-3 py-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-[12.5px] font-semibold text-white">{entree.resume || 'Action sans libellé'}</p>
                  <p className="mt-0.5 text-[10.5px] text-gris-500">
                    {formatDate(entree.horodatage)} · {entree.decidePar === 'regle' ? `règle ${entree.regleId ?? ''}` : 'vous'}
                  </p>
                </div>
                <Badge tone={TON_STATUT[entree.statut]}>{LIBELLE_STATUT[entree.statut]}</Badge>
              </div>
              {entree.resultat && <p className="mt-1 text-[10.5px] text-gris-400">{entree.resultat}</p>}
              {entree.statut === 'proposee' && entree.outil && (
                <div className="mt-1.5 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    icon={<Check size={12} />}
                    loading={enCours === entree.id}
                    onClick={() => void valider(entree)}
                  >
                    {(OUTILS_FICHE as readonly string[]).includes(entree.outil)
                      ? (entree.outil.startsWith('modifier_') ? 'Valider et mettre à jour' : 'Valider et créer')
                      : 'Accepter'}
                  </Button>
                  <Button size="sm" variant="ghost" icon={<XCircle size={12} />} onClick={() => void refuser(entree)}>
                    Refuser
                  </Button>
                </div>
              )}
              {peutAnnuler(entree) && (
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  {annulationConfirmee === entree.id ? (
                    <>
                      <span className="text-[10.5px] text-amber-200/90">
                        Cela supprime la fiche métier associée. Confirmer ?
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        icon={<Trash2 size={12} />}
                        loading={enCours === entree.id}
                        onClick={() => void annuler(entree)}
                      >
                        Confirmer l’annulation
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setAnnulationConfirmee(null)}
                      >
                        Garder
                      </Button>
                    </>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      icon={<RotateCcw size={12} />}
                      onClick={() => void annuler(entree)}
                    >
                      Annuler cette action
                    </Button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {entrees.length > 0 && (
        <p className={cn('mt-2 text-[10px] text-gris-500')}>
          L’annulation retire la donnée écrite mais conserve la ligne d’historique : vous pouvez toujours savoir ce qui a été fait, et quand.
        </p>
      )}
    </Card>
  );
}

function formatDate(iso: string): string {
  if (!iso) return 'date inconnue';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' }).format(date);
}
