/**
 * Page publique de consultation d'un document partagé. Deux modes :
 *
 * 1. **Lien sécurisé** (`#s=<jeton>`) : le jeton est résolu côté serveur
 *    (RPC `bg_document_share_open`, migration `bg_document_shares`). La
 *    consultation est enregistrée au moment de l'ouverture — le vendeur voit
 *    alors un statut « consulté » réel — et le client peut accepter/refuser
 *    un devis. Seul l'instantané du document est retourné, aucune autre
 *    donnée de l'entreprise n'est accessible.
 * 2. **Lien fragment** (historique, stateless) : le document vient du
 *    fragment d'URL, rien n'est lu ni écrit côté serveur. Ce mode ne prouve
 *    aucune consultation et l'écran le dit.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Badge, Button, Card } from '../components/ui';
import {
  LANGUES_DOCUMENT, documentDepuisPartage, documentImprimable, ouvrirImprimable,
  type DocumentPartageable, type LangueDocument,
} from '../business/sales/document';
import {
  jetonDepuisFragment, ouvrirPartagePublic, repondrePartagePublic,
} from '../business/sales/shareApi';

export default function PartageDocument() {
  const location = useLocation();
  const jeton = useMemo(() => jetonDepuisFragment(location.hash), [location.hash]);
  const documentFragment: DocumentPartageable | null = useMemo(
    () => (jeton ? null : documentDepuisPartage(location.hash)),
    [location.hash, jeton],
  );
  const [documentSecurise, setDocumentSecurise] = useState<DocumentPartageable | null>(null);
  const [reponseServeur, setReponseServeur] = useState<'accepte' | 'refuse' | ''>('');
  const [chargementSecurise, setChargementSecurise] = useState(Boolean(jeton));
  const [erreurSecurise, setErreurSecurise] = useState('');
  const [reponseLocale, setReponseLocale] = useState<'accepte' | 'refuse' | ''>('');
  const [langue, setLangue] = useState<LangueDocument>('fr');

  useEffect(() => {
    if (!jeton) return;
    let annule = false;
    setChargementSecurise(true);
    ouvrirPartagePublic(jeton)
      .then((ouverture) => {
        if (annule) return;
        if (!ouverture) {
          setErreurSecurise('Ce lien est invalide, expiré ou révoqué. Demandez à votre interlocuteur de vous renvoyer un lien valide.');
          return;
        }
        setDocumentSecurise(ouverture.snapshot);
        setReponseServeur(ouverture.reponse);
      })
      .catch(() => {
        if (!annule) setErreurSecurise('Impossible de joindre le serveur de partage pour le moment. Réessayez dans un instant.');
      })
      .finally(() => { if (!annule) setChargementSecurise(false); });
    return () => { annule = true; };
  }, [jeton]);

  const repondre = useCallback(async (reponse: 'accepte' | 'refuse') => {
    if (!jeton) return;
    setErreurSecurise('');
    try {
      const ok = await repondrePartagePublic(jeton, reponse);
      if (ok) setReponseLocale(reponse);
      else setErreurSecurise('Votre réponse n’a pas pu être enregistrée — le lien a peut-être déjà reçu une réponse. Contactez directement l’émetteur si besoin.');
    } catch {
      setErreurSecurise('Réponse non enregistrée (connexion). Réessayez dans un instant.');
    }
  }, [jeton]);

  useEffect(() => {
    const doc = documentSecurise ?? documentFragment;
    if (doc) window.document.title = `${doc.kind} ${doc.number}`;
  }, [documentSecurise, documentFragment]);

  if (jeton) {
    if (chargementSecurise) {
      return (
        <div className="mx-auto max-w-xl p-6" data-testid="partage-document">
          <Card><p className="text-sm text-gris-400">Ouverture du document sécurisé…</p></Card>
        </div>
      );
    }
    if (!documentSecurise) {
      return (
        <div className="mx-auto max-w-xl p-6" data-testid="partage-document">
          <Card>
            <h1 className="text-lg font-semibold text-white">Lien de partage invalide</h1>
            <p className="mt-2 text-sm text-gris-400">{erreurSecurise || 'Ce lien ne correspond à aucun document partageable.'}</p>
          </Card>
        </div>
      );
    }
    const html = documentImprimable(documentSecurise, langue);
    const reponseAffichee = reponseLocale || reponseServeur;
    return (
      <div className="mx-auto max-w-3xl p-4 sm:p-6" data-testid="partage-document">
        <Card>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-lg font-semibold text-white">
                {documentSecurise.kind === 'facture' ? 'Facture' : documentSecurise.kind === 'devis' ? 'Devis' : 'Commande'} {documentSecurise.number}
              </h1>
              <p className="text-[11px] text-gris-400">{documentSecurise.entreprise}</p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone="info">Lien sécurisé · consultation enregistrée</Badge>
              <select
                value={langue}
                onChange={(event) => setLangue(event.target.value as LangueDocument)}
                aria-label="Langue du document"
                className="rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-[11px] text-white"
              >
                {LANGUES_DOCUMENT.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
              <Button
                size="sm" variant="outline"
                onClick={() => ouvrirImprimable(html)}
              >
                Version imprimable / PDF
              </Button>
            </div>
          </div>

          <div
            className="overflow-hidden rounded-xl border border-white/[0.06] bg-white p-4 text-[#111]"
            dangerouslySetInnerHTML={{ __html: html }}
          />

          {documentSecurise.kind === 'devis' && (
            <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-4">
              {reponseAffichee ? (
                <p className="text-sm text-emerald-200">
                  Votre réponse est enregistrée : devis <strong>{reponseAffichee}</strong>. L’émetteur en est informé dans son espace.
                </p>
              ) : (
                <>
                  <p className="text-sm text-slate-200">Ce devis vous convient ? Votre réponse est transmise directement à l’émetteur.</p>
                  <div className="mt-2 flex gap-2">
                    <Button size="sm" onClick={() => void repondre('accepte')}>Accepter le devis</Button>
                    <Button size="sm" variant="outline" onClick={() => void repondre('refuse')}>Refuser</Button>
                  </div>
                </>
              )}
              {erreurSecurise && <p className="mt-2 text-xs text-rose-300">{erreurSecurise}</p>}
            </div>
          )}
          <p className="mt-2 text-[10px] text-gris-500">
            Lien sécurisé : seule la copie de ce document est consultable via ce lien, aucune autre information de l’entreprise.
          </p>
        </Card>
      </div>
    );
  }

  const document = documentFragment;
  if (!document) {
    return (
      <div className="mx-auto max-w-xl p-6">
        <Card>
          <h1 className="text-lg font-semibold text-white">Lien incomplet</h1>
          <p className="mt-2 text-sm text-gris-400">
            Ce lien ne contient aucun document lisible. Il a peut-être été tronqué par
            la messagerie qui l’a transmis : demandez à votre interlocuteur de le renvoyer
            en entier, ou de vous envoyer le document en PDF.
          </p>
        </Card>
      </div>
    );
  }

  const html = documentImprimable(document, langue);

  return (
    <div className="mx-auto max-w-3xl p-4 sm:p-6" data-testid="partage-document">
      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-semibold text-white">
              {document.kind === 'facture' ? 'Facture' : document.kind === 'devis' ? 'Devis' : 'Commande'} {document.number}
            </h1>
            <p className="text-[11px] text-gris-400">{document.entreprise}</p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="neutral">Document partagé</Badge>
            <select
              value={langue}
              onChange={(event) => setLangue(event.target.value as LangueDocument)}
              aria-label="Langue du document"
              className="rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-[11px] text-white"
            >
              {LANGUES_DOCUMENT.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
            <Button
              size="sm"
              variant="outline"
              onClick={() => ouvrirImprimable(html)}
            >
              Version imprimable
            </Button>
          </div>
        </div>

        <div
          className="overflow-hidden rounded-xl border border-white/[0.06] bg-white p-4 text-[#111]"
          dangerouslySetInnerHTML={{ __html: html }}
        />

        <p className="mt-2 text-[10px] text-gris-500">
          Ce document est contenu dans le lien lui-même : il n’est pas stocké sur un serveur
          de partage et l’émetteur ne peut pas savoir quand il est consulté.
        </p>
      </Card>
    </div>
  );
}
