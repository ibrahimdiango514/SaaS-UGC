/**
 * Route publique d'aperçu visuel du Studio (`/apercu-studio`).
 *
 * Elle rend le MÊME composant que `/app/studio`, en mode aperçu : données
 * d'exemple, aucun appel backend, aucune génération, aucun débit. Elle sert
 * uniquement à examiner la refonte UX/UI avant validation.
 */
import MonteurCreation from './MonteurCreation';

export default function PreviewStudio() {
  return <MonteurCreation preview />;
}
