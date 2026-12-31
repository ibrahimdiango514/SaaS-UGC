import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import ErrorBoundary from './components/ErrorBoundary';
import Layout from './components/Layout';
import { ProtectedRoute, AdminRoute } from './components/Routes';
import Landing from './pages/LandingPublic';
import Legal from './pages/Legal';
import NotFound from './pages/NotFound';
import { publicBrandIdentity } from './lib/api';
import { applyBrandIdentity } from './lib/brand';

const AgentSpace = lazy(() => import('./agent/AgentSpace').then((m) => ({ default: m.AgentSpace })));
const Login = lazy(() => import('./pages/Login'));
const PartageDocument = lazy(() => import('./pages/PartageDocument'));
const BoutiquePublic = lazy(() => import('./pages/BoutiquePublic'));
const Signup = lazy(() => import('./pages/Signup'));
const OwnerBootstrap = lazy(() => import('./pages/OwnerBootstrap'));
const OwnerConfirmation = lazy(() => import('./pages/OwnerConfirmation'));
const OwnerLogin = lazy(() => import('./pages/OwnerLogin'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const AuthCallback = lazy(() => import('./pages/AuthCallback'));
const Home = lazy(() => import('./pages/Home'));
const ProjectDetail = lazy(() => import('./pages/ProjectDetail'));
const StudioPricing = lazy(() => import('./pages/StudioPricing'));
const Settings = lazy(() => import('./pages/Settings'));
const Admin = lazy(() => import('./pages/Admin'));
const MonteurCreation = lazy(() => import('./studio/MonteurCreation'));
const GenerationStudio = lazy(() => import('./studio/GenerationStudio'));
const StudioShop = lazy(() => import('./studio/shop/StudioShop'));
const StudioLibrary = lazy(() => import('./studio/runtime/Library'));
const PreviewStudio = lazy(() => import('./studio/PreviewStudio'));

/**
 * Moteur Studio unique : `studio-runtime`.
 *
 * L'ancien moteur (`reelora-video`) reste atteignable UNIQUEMENT par ce drapeau
 * de retour arrière, le temps de la validation en production. Sans lui, son
 * adresse redirige vers la génération du moteur unique. À supprimer avec le
 * moteur lui-même une fois la bascule validée.
 */
const LEGACY_STUDIO_ENGINE = import.meta.env.VITE_STUDIO_LEGACY_ENGINE === '1';
const ZoneEdition = lazy(() => import('./studio/ZoneEdition'));
const StudioProjects = lazy(() => import('./studio/StudioPages').then(({ StudioProjects: component }) => ({ default: component })));
const Assistant = lazy(() => import('./pages/Assistant'));
const Integrations = lazy(() => import('./integrations/CatalogPage'));
const McpConnections = lazy(() => import('./integrations/McpConnectionsPage').then(({ McpConnectionsPage }) => ({ default: McpConnectionsPage })));
const MesServeursMcp = lazy(() => import('./integrations/MesServeursMcpPage').then(({ MesServeursMcpPage }) => ({ default: MesServeursMcpPage })));
const ConnexionsMcp = lazy(() => import('./integrations/ConnexionsMcpPage').then(({ ConnexionsMcpPage }) => ({ default: ConnexionsMcpPage })));
const BusinessGrow = lazy(() => import('./business/BusinessGrow'));
const BusinessGrowSubscription = lazy(() => import('./pages/BusinessGrowSubscription'));
const PaymentReturn = lazy(() => import('./pages/PaymentReturn'));

/**
 * Anciennes adresses Business Grow sans le préfixe `/app` (anciens liens,
 * favoris, liens externes) : redirige vers l'adresse actuelle en conservant
 * le segment d'écran et la recherche.
 */
function BusinessLegacyRedirect() {
  const { pathname, search } = useLocation();
  const suffixe = pathname.replace(/^\/business\/?/, '');
  return <Navigate to={{ pathname: suffixe ? `/app/business/${suffixe}` : '/app/business', search }} replace />;
}

export default function App() {
  // Identité de marque configurée par l'administrateur : appliquée aux
  // variables CSS du design system dès le chargement (défauts centraux si
  // aucune configuration n'existe encore). Échec silencieux par conception :
  // la marque ne doit jamais bloquer l'accès à la plateforme.
  useEffect(() => {
    let cancelled = false;
    void publicBrandIdentity().then((brand) => {
      if (!cancelled && brand) applyBrandIdentity(brand);
    });
    return () => { cancelled = true; };
  }, []);
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <ToastProvider>
          <AuthProvider>
            <Suspense fallback={<div role="status" className="p-6 text-sm text-gris-400">Chargement de l’espace…</div>}>
              <Routes>
                <Route path="/" element={<Landing />} />
                <Route path="/connexion" element={<Login />} />
                <Route path="/inscription" element={<Signup />} />
                <Route path="/proprietaire" element={<OwnerBootstrap />} />
                <Route path="/proprietaire/confirmation" element={<OwnerConfirmation />} />
                <Route path="/proprietaire/connexion" element={<OwnerLogin />} />
                <Route path="/mot-de-passe-oublie" element={<ForgotPassword />} />
                <Route path="/auth/callback" element={<AuthCallback />} />
                <Route path="/confidentialite" element={<Legal kind="confidentialite" />} />
                <Route path="/conditions" element={<Legal kind="conditions" />} />
                <Route path="/partage/document" element={<PartageDocument />} />
                <Route path="/apercu-studio" element={<PreviewStudio />} />
                <Route path="/boutique" element={<BoutiquePublic />} />
                <Route path="/boutique/:slug" element={<BoutiquePublic />} />
                <Route element={<ProtectedRoute />}>
                  <Route element={<Layout />}>
                    <Route path="/app">
                      <Route index element={<Home />} />
                      {/* Périmètre : créer une vidéo, la retrouver dans Projets, la modifier. */}
                      <Route path="projets" element={<StudioProjects />} />
                      <Route path="projets/:id" element={<ProjectDetail />} />
                      <Route path="studio" element={<MonteurCreation />} />
                      {/* L'inventaire fournisseur n'est plus présenté aux clients. */}
                      <Route path="studio/catalogue" element={<Navigate to="/app/studio/boutique" replace />} />
                      <Route path="studio/boutique" element={<StudioShop />} />
                      <Route path="studio/generation" element={<MonteurCreation />} />
                      <Route path="studio/bibliotheque" element={<StudioLibrary />} />
                      {/* Retour arrière temporaire, jamais actif par défaut. */}
                      <Route
                        path="studio/generation/classique"
                        element={LEGACY_STUDIO_ENGINE ? <GenerationStudio /> : <Navigate to="/app/studio/generation" replace />}
                      />
                      {/* Anciennes adresses retirées : redirigées, sans 404. */}
                      <Route path="studio/accueil" element={<Navigate to="/app/studio" replace />} />
                      <Route path="studio/universel" element={<Navigate to="/app/studio" replace />} />
                      <Route path="studio/espace/:section" element={<Navigate to="/app/studio" replace />} />
                      <Route path="avatars" element={<Navigate to="/app/studio" replace />} />
                      <Route path="scripts" element={<Navigate to="/app/studio" replace />} />
                      <Route path="prompts" element={<Navigate to="/app/studio" replace />} />
                      <Route path="presets" element={<Navigate to="/app/studio" replace />} />
                      <Route path="fichiers" element={<Navigate to="/app/studio" replace />} />
                      <Route path="historique" element={<Navigate to="/app/projets?vue=generations" replace />} />
                      <Route path="bibliotheque" element={<Navigate to="/app/projets?vue=creations" replace />} />
                      <Route path="studio/generations" element={<Navigate to="/app/projets?vue=generations" replace />} />
                      <Route path="studio/saved" element={<Navigate to="/app/projets?vue=creations" replace />} />
                      <Route path="studio/projects" element={<Navigate to="/app/projets" replace />} />
                      <Route path="business" element={<BusinessGrow />} />
                      <Route path="business/*" element={<BusinessGrow />} />
                      <Route path="business/modules" element={<Navigate to="/app/business" replace />} />
                      <Route path="business/modules/:moduleKey" element={<Navigate to="/app/business" replace />} />
                      <Route path="business/abonnement" element={<BusinessGrowSubscription />} />
                      <Route path="studio/classique" element={<Navigate to="/app/studio" replace />} />
                      <Route path="studio/montage" element={<ZoneEdition />} />
                      <Route path="studio/scripts" element={<Navigate to="/app/studio/montage" replace />} />
                      <Route path="studio/avance" element={<Navigate to="/app/studio" replace />} />
                      {/* Studio : vente de crédits uniquement, aucun abonnement mensuel. */}
                      <Route path="abonnement" element={<Navigate to="/app/credits" replace />} />
                      <Route path="credits" element={<StudioPricing />} />
                      <Route path="paiement/retour" element={<PaymentReturn />} />
                      <Route path="parametres" element={<Settings />} />
                    </Route>
                    <Route path="/app/agent" element={<Navigate to="/app/agent/conversation" replace />} />
                    <Route path="/app/agent/*" element={<AgentSpace />} />
                    <Route path="/app/ai" element={<Assistant />} />
                    <Route path="/app/connect" element={<Integrations />} />
                    <Route path="/app/connexions-ia" element={<McpConnections />} />
                    <Route path="/app/mes-serveurs-mcp" element={<MesServeursMcp />} />
                    <Route path="/app/connexions-mcp" element={<ConnexionsMcp />} />
                    <Route element={<AdminRoute />}>
                      <Route path="/admin" element={<Admin />} />
                      <Route path="/app/admin" element={<Navigate to="/admin" replace />} />
                    </Route>
                  </Route>
                </Route>
                <Route path="/dashboard" element={<Navigate to="/app" replace />} />
                <Route path="/business" element={<Navigate to="/app/business" replace />} />
                <Route path="/business/*" element={<BusinessLegacyRedirect />} />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
          </AuthProvider>
        </ToastProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
