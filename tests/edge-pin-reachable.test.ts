import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

/**
 * Épinglage des artefacts Edge : le contrôle qui empêche un 503 en production.
 *
 * ## L'incident que ce fichier rend impossible
 * `business-grow/loader.ts` épinglait `4b584d9`, un commit qui n'existait QUE sur
 * une branche de travail. Après la fusion en squash de la PR, ce commit n'était
 * plus atteignable depuis `main` : le chargeur déployé aurait demandé
 * `raw.githubusercontent.com/.../<commit>/...`, reçu une erreur, et renvoyé
 * `503 BUSINESS_GROW_ARTIFACT_UNAVAILABLE`. Aucune fonctionnalité n'aurait
 * démarré, alors que tout était vert en local.
 *
 * ## Pourquoi les tests existants ne l'ont pas vu
 * `tests/store-import-artifact.test.ts` vérifie déjà l'empreinte réelle au
 * commit épinglé, mais il passe en `ctx.skip()` quand le commit est absent du
 * clone. Un contrôle qui s'ignore quand il ne peut pas conclure ne protège
 * rien : il donne l'illusion d'un contrôle. Ici, l'absence du commit est un
 * ÉCHEC explicite, et le contenu est lu par `git show` (le contenu réellement
 * présent au commit épinglé), jamais dans le fichier de travail.
 *
 * ## Ce que ces tests prouvent, et ce qu'ils ne prouvent PAS
 * Ils prouvent que le couple (commit épinglé, empreinte, taille) décrit le
 * contenu RÉEL de `main` une fois l'épingle ancrée sur `main`. Ils ne prouvent
 * pas que GitHub répondra au moment du déploiement : cela dépend du réseau,
 * pas du dépôt.
 *
 * ## Deux états, une même exigence (revue du 31/12/2026)
 * Aligner ce fichier sur `tests/store-import-artifact.test.ts` : la
 * procédure en deux temps (committer l'artefact, puis réépingler) vit
 * nécessairement, entre les deux commits, dans un état où l'épingle désigne
 * un commit de branche pas encore fusionné. Compter cet état comme un échec
 * le rend « rouge attendu » — et un rouge attendu masque les vraies dérives.
 * Les contrôles 2 et 4 connaissent donc deux régimes :
 * - ANCRÉ (`main` contient le commit épinglé) : régime strict d'origine, inchangé ;
 * - EN ATTENTE (branche poussée, pas encore fusionnée) : toléré UNIQUEMENT si
 *   l'artefact committé est bit pour bit celui de l'épingle ET si le commit
 *   épinglé est contenu dans une branche distante publiée (donc servable par
 *   `raw.githubusercontent.com`). Toute dérive de contenu reste un échec
 *   (contrôles 1 et 3, inchangés, + parité code↔artefact dans l'autre fichier).
 * La fusion en merge commit (stratégie A de docs/deployment-artefacts-edge.md)
 * fait basculer chaque épingle en régime strict sans toucher aux chargeurs.
 *
 * `sorahnex-connect` est suivi depuis cette revue. `vyora-ai` ne l'est pas :
 * son épingle historique (360b1ee) est fonctionnelle mais hors ancrage `main`
 * (héritage d'un squash) — la reprendre est un chantier séparé, pas un oubli.
 */

interface ArtefactSuivi {
  nom: string;
  /** Chargeur réellement déployé. */
  loader: string;
  /** Chemin de l'artefact publié, tel que le chargeur le demande. */
  chemin: string;
}

const ARTEFACTS: readonly ArtefactSuivi[] = [
  {
    nom: 'business-grow',
    loader: 'supabase/functions/business-grow/loader.ts',
    chemin: 'supabase/functions/business-grow.edge.js',
  },
  {
    nom: 'store-import',
    loader: 'supabase/functions/store-import/loader.ts',
    chemin: 'supabase/functions/_artifacts/store-import.js',
  },
  {
    nom: 'store-connect',
    loader: 'supabase/functions/store-connect/loader.ts',
    chemin: 'supabase/functions/_artifacts/store-connect.js',
  },
  {
    nom: 'mcp-client',
    loader: 'supabase/functions/mcp-client/loader.ts',
    chemin: 'supabase/functions/_artifacts/mcp-client.js',
  },
  {
    nom: 'storefront',
    loader: 'supabase/functions/storefront/loader.ts',
    chemin: 'supabase/functions/_artifacts/storefront.js',
  },
  {
    nom: 'sorahnex-connect',
    loader: 'supabase/functions/sorahnex-connect/loader.ts',
    chemin: 'supabase/functions/sorahnex-connect.edge.js',
  },
];

function git(args: readonly string[]): string {
  return execFileSync('git', [...args], {
    cwd: process.cwd(),
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

/** Le commit existe-t-il dans CE clone ? */
function commitPresent(commit: string): boolean {
  try {
    git(['cat-file', '-e', `${commit}^{commit}`]);
    return true;
  } catch {
    return false;
  }
}

/** Un clone tronqué rend l'ascendance invérifiable : la cause doit être dite. */
function avertissementCloneTronque(): string {
  try {
    return git(['rev-parse', '--is-shallow-repository']).trim() === 'true'
      ? ' (ce clone est tronqué : exécutez `git fetch --unshallow origin` pour rendre le contrôle concluant)'
      : '';
  } catch {
    return '';
  }
}

/**
 * Référence de `main` dans ce clone.
 *
 * `origin/main` d'abord (clone de travail), `main` ensuite (CI sur la branche
 * par défaut). Si AUCUNE n'existe, ce n'est pas « invérifiable » : c'est un
 * échec, car un épinglage qu'on ne peut rattacher à aucune branche publiée est
 * exactement ce qui a cassé le déploiement.
 */
function referenceMain(): string {
  for (const ref of ['origin/main', 'main']) {
    try {
      return git(['rev-parse', '--verify', `${ref}^{commit}`]).trim();
    } catch {
      // On essaie la référence suivante.
    }
  }
  throw new Error(
    'aucune référence `main` dans ce clone (ni origin/main ni main) : '
    + 'impossible de rattacher l’épinglage à une branche publiée, donc impossible de l’accepter',
  );
}

/** Valeurs épinglées, lues dans le chargeur réellement déployé. */
function epingles(fichier: string): { commit: string; sha256: string; chars: number } {
  const source = readFileSync(fichier, 'utf8');
  const commit = /const COMMIT = "([0-9a-f]{40})"/.exec(source)?.[1];
  const sha256 = /const ARTIFACT_SHA256 = "([0-9a-f]{64})"/.exec(source)?.[1];
  const chars = Number(/const ARTIFACT_CHARS = (\d+);/.exec(source)?.[1]);
  if (!commit || !sha256 || !Number.isFinite(chars)) {
    throw new Error(`chargeur ${fichier} : commit, empreinte ou taille introuvable`);
  }
  return { commit, sha256, chars };
}

/** Le commit épinglé fait-il partie de l'historique de `main` ? */
function estAncreSurMain(commit: string, main: string): boolean {
  try {
    git(['merge-base', '--is-ancestor', commit, main]);
    return true;
  } catch {
    return false;
  }
}

/** Empreinte de l'artefact committé (arbre de travail), ou null s'il est illisible. */
function empreinteCommitee(chemin: string): string | null {
  try {
    return createHash('sha256').update(readFileSync(chemin)).digest('hex');
  } catch {
    return null;
  }
}

/**
 * Le commit est-il contenu dans une branche DISTANTE publiée ?
 * C'est la condition qui rend l'épingle servable par GitHub avant fusion :
 * un commit seulement local ne serait jamais téléchargé par le chargeur.
 * Clone sans aucune référence distante : invérifiable ici — on retombe alors
 * sur la présence locale, sans prétendre davantage (les autres contrôles
 * restent stricts).
 */
function branchePublieeContient(commit: string): boolean {
  let refs = '';
  try { refs = git(['branch', '-r']); } catch { return commitPresent(commit); }
  if (!refs.trim()) return commitPresent(commit);
  try {
    return git(['branch', '-r', '--contains', commit]).trim().length > 0;
  } catch {
    return false;
  }
}

describe.each(ARTEFACTS)('épinglage de $nom — rattaché à main', ({ nom, loader, chemin }) => {
  const { commit, sha256, chars } = epingles(loader);

  /**
   * 1. Le commit épinglé existe dans ce clone.
   *
   * Échec, jamais `skip` : un chargeur qui pointe sur un commit introuvable ne
   * peut pas fonctionner en production, quelle qu'en soit la raison.
   */
  it('épingle un commit présent dans le dépôt', () => {
    expect(
      commitPresent(commit),
      `le commit épinglé ${commit} est absent de ce clone${avertissementCloneTronque()} : il a `
      + 'probablement été créé sur une branche puis perdu par une fusion en squash. '
      + 'Réépinglez sur un commit de main (§5 de docs/renommage-sorahnex.md).',
    ).toBe(true);
  });

  /**
   * 2. Ce commit fait partie de l'HISTORIQUE de `main`.
   *
   * C'est le cœur du défaut : un commit atteignable seulement depuis une branche
   * de travail peut disparaître à tout moment, et le contenu servi par
   * `raw.githubusercontent.com` dépend alors d'une référence qui s'évapore.
   */
  it('épingle un commit rattaché à main, ou à une branche publiée conforme', () => {
    expect(commitPresent(commit), `commit épinglé ${commit} absent de ce clone`).toBe(true);
    const main = referenceMain();
    const ancetre = estAncreSurMain(commit, main);
    // État « en attente » : toléré seulement si l'épingle décrit exactement
    // l'artefact committé ET si le commit est sur une branche distante
    // publiée (servable). Sinon — commit local, artefact divergent — échec.
    const enAttenteConforme = !ancetre
      && empreinteCommitee(chemin) === sha256
      && branchePublieeContient(commit);
    expect(
      ancetre || enAttenteConforme,
      `le commit épinglé ${commit} n’est pas un ancêtre de main (${main.slice(0, 8)})`
      + `${avertissementCloneTronque()} et l’état « en attente » n’est pas conforme : `
      + `artefact committé ${empreinteCommitee(chemin)?.slice(0, 8) ?? 'illisible'} (épinglé ${sha256.slice(0, 8)}), `
      + `branche publiée contenant le commit = ${branchePublieeContient(commit)}. `
      + 'Fusionnez en merge commit (stratégie A) ou réépinglez sur un commit '
      + 'publié contenant exactement cet artefact ; un commit seulement local '
      + 'rendrait le chargeur inopérant en production.',
    ).toBe(true);
  });

  /**
   * 3. L'artefact RÉELLEMENT présent à ce commit correspond à l'épingle.
   *
   * Lecture par `git show`, pas par le fichier local : c'est le contenu publié
   * que le chargeur téléchargera, et lui seul décide du démarrage.
   */
  it('publie exactement l’artefact de ce commit (empreinte et taille)', () => {
    expect(commitPresent(commit), `commit épinglé ${commit} absent de ce clone`).toBe(true);
    let contenu: string;
    try {
      contenu = git(['show', `${commit}:${chemin}`]);
    } catch {
      throw new Error(
        `l’artefact ${chemin} est ABSENT du commit épinglé ${commit} : le chargeur ne recevra rien `
        + 'et renverra 503. Committez l’artefact, puis réépinglez sur ce commit.',
      );
    }

    // L'empreinte porte sur les OCTETS, comme dans le chargeur.
    const empreinte = createHash('sha256').update(Buffer.from(contenu, 'utf8')).digest('hex');
    expect(empreinte, `l’artefact de ${commit.slice(0, 8)} ne correspond pas à l’empreinte épinglée`).toBe(sha256);

    /*
     * La taille est comparée en CARACTÈRES (`String.length` côté JavaScript),
     * pas en octets : un accent occupe deux octets en UTF-8 mais un seul
     * caractère. Confondre les deux ferait échouer à tort et pousserait à
     * « corriger » une épingle qui était juste.
     */
    expect(contenu.length, `taille réelle ${contenu.length} ≠ taille épinglée ${chars}`).toBe(chars);
  });

  /**
   * 4. `main` ne contient pas d'artefact plus récent que son épingle.
   *
   * ## Le défaut réel que ce contrôle a trouvé
   * `store-connect` épinglait le commit `0e49773` (81 320 caractères) alors que
   * la correction du 500 « column can_read does not exist » avait publié un
   * artefact plus récent (81 690 caractères) dans `main`. Le chargeur servait
   * donc l'ANCIEN code : le déploiement aurait reproduit le bug corrigé. Le
   * test historique ne le voyait pas, puisqu'il s'ignorait au titre d'un
   * « réépinglage en attente » — état qui, sur `main`, n'est pas une attente
   * mais une régression.
   *
   * ## Pourquoi ce n'est pas un piège pour le travail en cours
   * La comparaison se fait avec l'artefact de `main`, pas avec le fichier de
   * travail. Sur une branche qui prépare un nouvel artefact, `main` n'a pas
   * encore changé : le contrôle reste vert et la procédure en deux temps
   * (`docs/renommage-sorahnex.md` §5) se déroule normalement. Il ne rougit
   * qu'une fois l'artefact fusionné sans réépinglage — c'est-à-dire dans
   * l'unique état où la production sert du code périmé.
   */
  it('n’a pas, dans main, d’artefact plus récent que l’épingle', () => {
    const main = referenceMain();
    if (!estAncreSurMain(commit, main)) {
      // Branche pas encore fusionnée : `main` publie légitimement l'ANCIEN
      // artefact. L'exigence se déplace alors sur l'invariant qui protège la
      // production : l'artefact committé sur cette branche EST celui de
      // l'épingle (rien de plus récent ne peut être servi par inadvertance).
      expect(
        empreinteCommitee(chemin),
        `branche en attente de fusion : l’artefact committé ne correspond pas à l’épingle de ${nom} `
        + `(${empreinteCommitee(chemin)?.slice(0, 8) ?? 'illisible'} ≠ ${sha256.slice(0, 8)}) : `
        + 'un artefact a été committé sans réépinglage — la production servirait autre chose que le dépôt.',
      ).toBe(sha256);
      return;
    }
    let artefactDeMain: string;
    try {
      artefactDeMain = git(['show', `${main}:${chemin}`]);
    } catch {
      throw new Error(`l’artefact ${chemin} est absent de main : le chargeur ne peut rien servir`);
    }

    const empreinteMain = createHash('sha256').update(Buffer.from(artefactDeMain, 'utf8')).digest('hex');
    expect(
      empreinteMain,
      `main publie un ${nom} de ${artefactDeMain.length} caractères (${empreinteMain.slice(0, 8)}), `
      + `mais le chargeur épingle ${chars} caractères (${sha256.slice(0, 8)}) : la production `
      + 'exécuterait une version périmée. Réépinglez sur le commit de main qui contient cet artefact '
      + '(`EDGE_PIN_COMMIT=<sha> node scripts/build-edge-artifact.mjs ' + nom + '`).',
    ).toBe(sha256);
  });
});
