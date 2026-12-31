import type { ReactNode } from 'react';
import { CircleHelp } from 'lucide-react';

/**
 * Aide contextuelle réutilisable (refonte 2026).
 *
 * `HelpHint` : infobulle discrète « ? » qui déplie une explication courte,
 * accessible au clavier (élément <details> natif, aucun état JavaScript).
 * `AideFonction` : bloc structuré « À quoi ça sert / Problème résolu /
 * Comment l'utiliser / Limites » pour les pages et modules importants.
 *
 * Présentationnels uniquement : aucun texte inventé côté composant — le
 * contenu explicatif vient de la page qui les emploie.
 */
export function HelpHint({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="sx-help-panel group">
      <summary aria-label={`Aide : ${title}`}>
        <CircleHelp size={15} className="shrink-0 text-brand-300" aria-hidden="true" />
        <span>{title}</span>
      </summary>
      <div className="mt-2 text-[13px] leading-relaxed text-gris-300">{children}</div>
    </details>
  );
}

export function AideFonction({
  utilite,
  probleme,
  usage,
  limites,
}: {
  utilite: string;
  probleme: string;
  usage: string;
  limites?: string;
}) {
  const lignes: Array<[string, string]> = [
    ['À quoi ça sert', utilite],
    ['Problème résolu', probleme],
    ['Comment l’utiliser', usage],
    ...(limites ? [['Limites à connaître', limites] as [string, string]] : []),
  ];
  return (
    <dl className="sx-help-grid">
      {lignes.map(([terme, definition]) => (
        <div key={terme}>
          <dt>{terme}</dt>
          <dd>{definition}</dd>
        </div>
      ))}
    </dl>
  );
}
