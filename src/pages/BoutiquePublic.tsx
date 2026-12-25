/**
 * Page publique d'une vitrine publiée.
 *
 * Elle ne lit RIEN en base et n'appelle aucune API : la vitrine vient
 * entièrement du fragment d'URL, que le navigateur ne transmet pas au serveur.
 * Un lien partagé ne peut donc exposer ni les données d'une autre entreprise
 * ni les produits décochés — il n'y a pas de requête à détourner.
 */
import { useEffect, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { Badge, Card } from '../components/ui';
import { vitrineDepuisPartage } from '../business/storefront/public';
import { Globe, Mail, Phone } from 'lucide-react';

const money = (value: number | null) => value === null
  ? 'Sur demande'
  : new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'XOF', maximumFractionDigits: 0 }).format(value);

const KIND_LABEL: Record<string, string> = {
  produit: 'Produit',
  service: 'Service',
  numerique: 'Numérique',
};

export default function BoutiquePublic() {
  const location = useLocation();
  const vitrine = useMemo(() => vitrineDepuisPartage(location.hash), [location.hash]);

  useEffect(() => {
    if (vitrine) document.title = `${vitrine.workspaceName} — ${vitrine.headline}`;
  }, [vitrine]);

  if (!vitrine) {
    return (
      <div className="mx-auto max-w-xl p-6" data-testid="boutique-public-invalide">
        <Card>
          <h1 className="text-lg font-semibold text-white">Lien incomplet</h1>
          <p className="mt-2 text-sm text-gris-400">
            Ce lien ne contient aucune vitrine lisible. Il a peut-être été tronqué par
            la messagerie qui l’a transmis : demandez à votre interlocuteur de le renvoyer
            en entier. La vitrine n’est jamais chargée depuis le serveur.
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl p-4 sm:p-8" data-testid="boutique-public">
      <header className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-6 text-center">
        {vitrine.workspaceName && <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-violet-300">{vitrine.workspaceName}</p>}
        <h1 className="mt-2 font-display text-2xl font-semibold text-white sm:text-3xl">{vitrine.headline}</h1>
        {vitrine.description && <p className="mx-auto mt-3 max-w-2xl text-sm text-gris-400">{vitrine.description}</p>}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-xs">
          {vitrine.contactPhone && (
            <a href={`tel:${vitrine.contactPhone.replace(/[^+\d]/g, '')}`} className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-gris-200 transition hover:border-violet-300/40 hover:text-white">
              <Phone size={12} /> {vitrine.contactPhone}
            </a>
          )}
          {vitrine.contactEmail && (
            <a href={`mailto:${vitrine.contactEmail}`} className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-gris-200 transition hover:border-violet-300/40 hover:text-white">
              <Mail size={12} /> {vitrine.contactEmail}
            </a>
          )}
          {vitrine.publishedAt && <Badge tone="neutral">Publié le {vitrine.publishedAt.slice(0, 10)}</Badge>}
        </div>
      </header>

      {vitrine.products.length === 0 ? (
        <Card className="mt-4 p-6 text-center">
          <p className="text-sm text-gris-400">Cette vitrine n’affiche aucun produit pour le moment.</p>
        </Card>
      ) : (
        <section aria-label="Produits et services" className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {vitrine.products.map((product, index) => (
            <article key={`${product.name}-${index}`} className="flex flex-col rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4">
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-sm font-semibold text-white">{product.name}</h2>
                <span className="shrink-0 rounded-md bg-violet-400/10 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-violet-200">
                  {KIND_LABEL[product.kind] ?? 'Produit'}
                </span>
              </div>
              {product.description && <p className="mt-2 line-clamp-3 text-[11px] text-gris-400">{product.description}</p>}
              <p className="mt-auto pt-3 text-base font-semibold text-violet-200">{money(product.price)}</p>
            </article>
          ))}
        </section>
      )}

      <footer className="mt-6 flex items-center justify-center gap-2 pb-6 text-[10px] text-gris-500">
        <Globe size={12} />
        <span>Vitrine publiée via SORAHNEX Grow · aucune donnée n’est stockée sur un serveur de partage</span>
      </footer>
    </div>
  );
}
