/**
 * Lien de transfert d'un brief Business Grow vers Studio.
 *
 * Le clic enregistre d'abord la demande côté serveur via l'API sécurisée
 * (`studio_content_request_create`), puis ouvre Studio avec le brief comme
 * simple indication d'affichage. Aucun crédit n'est débité et aucune
 * génération n'est lancée. En cas d'échec API, Studio n'est pas ouvert et un
 * message clair est affiché.
 */
import { useState, type MouseEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useOptionalToast } from '../../context/ToastContext';
import { asAppError } from '../../lib/errors';
import { buildStudioLocationStateFromBrief } from '../../contracts/business-grow';
import { createStudioContentRequest } from '../../studio/runtime/contentRequests';

export function StudioHandoffLink({
  rawBrief,
  meta,
  className,
  testId,
  children,
}: {
  rawBrief: unknown;
  meta?: { executionId?: string | null; conversationId?: string | null };
  className?: string;
  testId?: string;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const toast = useOptionalToast();
  const [sending, setSending] = useState(false);
  const state = buildStudioLocationStateFromBrief(rawBrief, meta);

  const openStudio = async (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    if (sending) return;
    setSending(true);
    try {
      if (state?.ugcBrief) {
        await createStudioContentRequest('business_grow', state.ugcBrief as unknown as Record<string, unknown>);
      } else {
        await createStudioContentRequest('business_grow', { summary: String(rawBrief ?? '').slice(0, 600) });
      }
      navigate('/app/studio', { state: state ?? { ugcBrief: rawBrief } });
    } catch (error) {
      toast?.error(`Demande non enregistrée : ${asAppError(error).message}. Aucun crédit n’a été utilisé.`);
    } finally {
      setSending(false);
    }
  };

  return (
    <Link
      to="/app/studio"
      state={state ?? { ugcBrief: rawBrief }}
      onClick={(event) => void openStudio(event)}
      aria-disabled={sending}
      className={className}
      data-testid={testId}
    >
      {children}
    </Link>
  );
}
