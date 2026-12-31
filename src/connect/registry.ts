/**
 * SORAHNEX Connect — registre central des intégrations.
 *
 * Chaque connecteur est une **déclaration** (décrite ici) plus un adaptateur
 * côté serveur (`supabase/functions/sorahnex-connect`). Le coût marginal d'une
 * nouvelle plateforme doit rester une entrée dans ce fichier — jamais un écran
 * sur mesure. Ce module ne contient **aucun secret** : uniquement des
 * descripteurs (libellés, formes attendues, guides de configuration).
 *
 * ## Cycle de vie d'une connexion (Phase 0)
 *
 * - `client_probe` : le test de connexion s'exécute réellement depuis le
 *   navigateur (Telegram) ; le jeton est ensuite placé dans le coffre serveur
 *   (`bgc_vault_*`, service déployé), jamais affiché.
 * - `backend_pending` : champs réels et adaptateur ÉCRITS, TESTÉS ET EN
 *   LIGNE — la fonction Edge `sorahnex-connect` est déployée en production
 *   (v5, vérifiée) et le coffre serveur (`bgc_vault_*`) est actif :
 *   tester puis enregistrer une connexion fait de vrais appels serveur.
 *   (Identifiant historique conservé pour la stabilité du registre ; le
 *   libellé affiché est « Service en ligne — test en direct ».) Jamais
 *   simulée : sans test réussi, l'enregistrement reste refusé.
 * - `config_only` : historique — les webhooks sortants sont désormais
 *   `backend_pending` (configuration + secret de signature en coffre,
 *   émetteur réel avec relances).
 * - `phase2` / `phase3` : catalogue visible, connexion pas encore ouverte.
 * - `evaluation` : accès long ou restreint — affiché honnêtement, sans bouton
 *   trompeur.
 */

export type ConnectorAuthType =
  | 'api_key'
  | 'key_pair'
  | 'bot_token'
  | 'oauth2'
  | 'webhook'
  | 'aggregator';

export type ConnectorTier = 1 | 2 | 3;

// NOTE d'activation (revue du 31/12/2026) : `client_probe` (test dans le
// navigateur) et `backend_pending` (test serveur) sont tous deux
// fonctionnels par le service déployé ; le libellé affiché les distingue.
export type ConnectorActivation =
  | 'client_probe'
  | 'backend_pending'
  | 'config_only'
  | 'phase2'
  | 'phase3'
  | 'evaluation';

export interface ConnectorFieldDef {
  /** Nom logique — clé envoyée à l'Edge Function, jamais lue côté client après saisie. */
  name: string;
  label: string;
  kind: 'text' | 'password' | 'url';
  required: boolean;
  secret?: boolean;
  hint?: string;
  placeholder?: string;
}

export interface ConnectorDefinition {
  id: string;
  nom: string;
  /** Une phrase, pour un entrepreneur non technique. */
  accroche: string;
  categorie:
    | 'Boutiques & marketplaces'
    | 'Réseaux sociaux'
    | 'Messagerie & communication'
    | 'Paiements'
    | 'Automatisation';
  /** 1 = rapide, 2 = sous conditions, 3 = difficile/limité (voir inventaire). */
  tier: ConnectorTier;
  authType: ConnectorAuthType;
  /** Couleur d'avatar (décoratif uniquement). */
  couleur: string;
  champs: ConnectorFieldDef[];
  capacites: string[];
  /** Guide pas-à-pas affiché dans l'assistant de connexion. */
  etapes: string[];
  activation: ConnectorActivation;
}

export const ACTIVATION_LIBELLES: Record<ConnectorActivation, string> = {
  client_probe: 'Test en direct possible',
  backend_pending: 'Test en direct disponible',
  config_only: 'Configuration enregistrée',
  phase2: 'En préparation',
  phase3: 'En préparation',
  evaluation: 'Accès restreint',
};

export const TIER_LIBELLES: Record<ConnectorTier, string> = {
  1: 'Connexion rapide',
  2: 'Sous conditions',
  3: 'Accès limité',
};

export const CONNECTORS: ConnectorDefinition[] = [
  {
    id: 'woocommerce',
    nom: 'WooCommerce',
    accroche: 'Votre boutique WordPress connectée : produits, commandes, clients et stocks synchronisés.',
    categorie: 'Boutiques & marketplaces',
    tier: 1,
    authType: 'key_pair',
    couleur: '#7F54B3',
    champs: [
      { name: 'url', label: 'Adresse de la boutique', kind: 'url', required: true, placeholder: 'https://MaBoutique.example', hint: 'L\'adresse publique de votre site WordPress (sans slash final).' },
      { name: 'consumer_key', label: 'Clé API (Consumer Key)', kind: 'text', required: true, placeholder: 'ck_…' },
      { name: 'consumer_secret', label: 'Secret API (Consumer Secret)', kind: 'password', required: true, secret: true, placeholder: 'cs_…', hint: 'Affiché une seule fois par WooCommerce : conservez-le, il ne se réaffiche pas.' },
    ],
    capacites: ['Produits', 'Commandes', 'Clients', 'Stocks', 'Paiements'],
    etapes: [
      'Dans WordPress : WooCommerce → Réglages → Avancé → API REST.',
      'Cliquez « Ajouter une clé », choisissez l\'utilisateur de la boutique et le niveau Lecture (Lecture seule suffit : la synchronisation lit vos commandes).',
      'Copiez la clé et le secret ci-dessous, puis lancez le test de connexion.',
      'Après l’enregistrement, le bouton « Synchroniser » importe vos dernières commandes (50 maximum) dans le suivi commercial ; les nouvelles synchronisations sont dédupliquées automatiquement.',
    ],
    activation: 'backend_pending',
  },
  {
    id: 'prestashop',
    nom: 'PrestaShop',
    accroche: 'Votre boutique PrestaShop : commandes synchronisées dans SORAHNEX après connexion webservice.',
    categorie: 'Boutiques & marketplaces',
    tier: 1,
    authType: 'api_key',
    couleur: '#E6007E',
    champs: [
      { name: 'url', label: 'Adresse de la boutique', kind: 'url', required: true, placeholder: 'https://MaBoutique.example' },
      { name: 'api_key', label: 'Clé Webservice', kind: 'password', required: true, secret: true, hint: '32 caractères, générée dans Paramètres avancés → Webservice, avec la lecture des commandes autorisée.' },
    ],
    capacites: ['Produits', 'Commandes', 'Clients', 'Stocks'],
    etapes: [
      'Dans le back-office : Paramètres avancés → Webservice → activez le Webservice.',
      'Créez une clé, puis autorisez la lecture des commandes, des états de commande et des devises (ressources lues pour la synchronisation).',
      'Collez l\'adresse et la clé ci-dessous, puis testez.',
    ],
    activation: 'backend_pending',
  },
  {
    id: 'telegram',
    nom: 'Telegram',
    accroche: 'Votre bot Telegram : réponses aux clients et notifications dans votre canal habituel.',
    categorie: 'Messagerie & communication',
    tier: 1,
    authType: 'bot_token',
    couleur: '#229ED9',
    champs: [
      { name: 'bot_token', label: 'Jeton du bot (BotFather)', kind: 'password', required: true, secret: true, placeholder: '123456789:AA…', hint: 'Obtenu auprès de @BotFather sur Telegram. Vérifié côté serveur (getMe), puis conservé au coffre chiffré de votre entreprise — jamais dans le navigateur.' },
    ],
    capacites: ['Envoi de messages', 'Réponses clients'],
    etapes: [
      'Sur Telegram, ouvrez @BotFather → /newbot → choisissez un nom et un identifiant se terminant par « bot ».',
      'Copiez le jeton fourni par BotFather.',
      'Collez-le ci-dessous : nous vérifions le bot côté serveur (getMe), puis le jeton est conservé au coffre de votre entreprise.',
    ],
    activation: 'backend_pending',
  },
  {
    id: 'paystack',
    nom: 'Paystack',
    accroche: 'Vos notifications de paiement Paystack sont vérifiées (signature) et journalisées dans SORAHNEX, sans ressaisie.',
    categorie: 'Paiements',
    tier: 1,
    authType: 'api_key',
    couleur: '#00C3F7',
    champs: [
      { name: 'secret_key', label: 'Clé secrète (Secret Key)', kind: 'password', required: true, secret: true, placeholder: 'sk_live_…', hint: 'Réglages → API Keys & Webhooks dans votre tableau de bord Paystack. Elle reste côté serveur.' },
    ],
    capacites: ['Notifications de paiement vérifiées', 'Journal des événements'],
    etapes: [
      'Dans Paystack : Settings → API Keys & Webhooks.',
      'Copiez la clé secrète (commence par sk_live_ ou sk_test_).',
      'Collez-la ci-dessous : nous vérifions l\'accès en lecture.',
      'Après l’enregistrement, copiez l’URL de notification affichée dans « Mes connexions » et collez-la dans Paystack (Settings → API Keys & Webhooks → Webhook URL) : seuls les événements signés avec votre clé sont acceptés et journalisés.',
    ],
    activation: 'backend_pending',
  },
  {
    id: 'flutterwave',
    nom: 'Flutterwave',
    accroche: 'Vos notifications de paiement Flutterwave (cartes, mobile money, banque) sont vérifiées et journalisées dans SORAHNEX.',
    categorie: 'Paiements',
    tier: 1,
    authType: 'api_key',
    couleur: '#F5A623',
    champs: [
      { name: 'secret_key', label: 'Clé secrète (Secret Key)', kind: 'password', required: true, secret: true, placeholder: 'FLWSECK_…', hint: 'Settings → API dans votre tableau de bord Flutterwave. Elle reste côté serveur.' },
      { name: 'webhook_hash', label: 'Hash de webhook (optionnel)', kind: 'password', required: false, secret: true, hint: 'Permet de vérifier les notifications de paiement reçues.' },
    ],
    capacites: ['Notifications de paiement vérifiées', 'Mobile Money (notifications)', 'Journal des événements'],
    etapes: [
      'Dans Flutterwave : Settings → API.',
      'Copiez la clé secrète (commence par FLWSECK_).',
      'Collez-la ci-dessous : nous vérifions l\'accès en lecture.',
      'Après l’enregistrement, copiez l’URL de notification affichée dans « Mes connexions » et collez-la dans Flutterwave (Settings → Developers → Webhooks) : seuls les événements portant votre hash de webhook sont acceptés et journalisés.',
    ],
    activation: 'backend_pending',
  },
  {
    id: 'webhooks',
    nom: 'Webhooks sortants (Make, n8n, Zapier…)',
    accroche: 'Envoyez vos événements (commande, stock bas, paiement) vers vos automatisations.',
    categorie: 'Automatisation',
    tier: 1,
    authType: 'webhook',
    couleur: '#64748B',
    champs: [
      { name: 'url', label: 'URL du webhook de destination', kind: 'url', required: true, placeholder: 'https://hook.eu1.make.com/…' },
      { name: 'evenements', label: 'Événements', kind: 'text', required: false, placeholder: 'commande, stock_bas, paiement', hint: 'Séparés par des virgules. Laissez vide pour tous les événements pris en charge (aujourd’hui : commande).' },
      { name: 'signing_secret', label: 'Secret de signature (optionnel)', kind: 'password', required: false, secret: true, hint: 'Si défini, chaque envoi est signé HMAC-SHA256 (en-tête X-Sorahnex-Signature) : vérifiez-le côté Make/n8n avec ce même secret. Il est conservé au coffre, jamais affiché.' },
    ],
    capacites: ['Nouvelles commandes'],
    etapes: [
      'Dans Make, n8n ou Zapier, créez un déclencheur « Webhook » et copiez son URL.',
      'Collez l\'URL ci-dessous, choisissez les événements, ajoutez un secret de signature (recommandé), puis testez et enregistrez.',
      'Chaque nouvelle commande synchronisée est alors envoyée à votre URL ; en cas d\'échec, 5 tentatives avec délais croissants (1 min → 12 h) avant abandon consigné. Aucun envoi de test n\'est fait à votre endpoint.',
    ],
    activation: 'backend_pending',
  },
  {
    id: 'chariow',
    nom: 'Chariow',
    accroche: 'Votre boutique Chariow : boutique et ventes vérifiées puis synchronisées dans SORAHNEX.',
    categorie: 'Boutiques & marketplaces',
    tier: 1,
    authType: 'api_key',
    couleur: '#8B5CF6',
    champs: [
      { name: 'api_key', label: 'Clé API Chariow', kind: 'password', required: true, secret: true, placeholder: 'sk_live_…', hint: 'Créée dans app.chariow.com → Settings → API Keys, avec les permissions store.read et sales.read. Elle ne s’affiche qu’une fois et reste chiffrée côté serveur.' },
    ],
    capacites: ['Boutique vérifiée', 'Ventes', 'Commandes'],
    etapes: [
      'Dans Chariow, générez votre clé API depuis les réglages de la boutique et cochez store.read et sales.read.',
      'Collez la clé ci-dessous : elle commence par « sk_ » et ne contient aucun espace.',
      'Le test vérifie réellement la boutique et la lecture des ventes. L’enregistrement n’est confirmé que si cette vérification réussit.',
    ],
    activation: 'backend_pending',
  },
  {
    id: 'jumia',
    nom: 'Jumia (vendeurs)',
    accroche: 'Vos ventes Jumia par pays : commandes, prix et stocks dans SORAHNEX.',
    categorie: 'Boutiques & marketplaces',
    tier: 1,
    authType: 'key_pair',
    couleur: '#F68B1E',
    champs: [
      { name: 'pays', label: 'Pays de vente', kind: 'text', required: true, placeholder: 'CI, SN, NG, KE, MA, ZA…', hint: 'Code du pays de votre Seller Centre (NG, EG, KE, MA, GH, CI, SN, UG, TZ, ZA).' },
      { name: 'identifiant', label: 'Identifiant du Seller Centre (e-mail)', kind: 'text', required: true, placeholder: 'vendeur@exemple.com' },
      { name: 'api_key', label: 'Clé API du Seller Centre', kind: 'password', required: true, secret: true, hint: 'Créée dans le Seller Centre : Settings → Manager Users → API. SORAHNEX signe ses appels avec cette clé ; elle n’est jamais affichée.' },
    ],
    capacites: ['Produits', 'Commandes', 'Stocks par pays'],
    etapes: [
      'Dans le Seller Centre Jumia de votre pays : Settings → Manager Users → API Keys, générez la clé API de ce compte.',
      'Collez ci-dessous le code du pays, l’e-mail du compte et la clé : le test vérifie la signature en direct auprès de Jumia.',
      'Après l’enregistrement, « Synchroniser » importe vos commandes récentes (30 derniers jours, 20 premières) dans le suivi commercial, sans doublon.',
    ],
    activation: 'backend_pending',
  },
  {
    id: 'takealot',
    nom: 'Takealot (vendeurs)',
    accroche: 'Vos offres, ventes et transactions Takealot (Afrique du Sud) réunies dans SORAHNEX.',
    categorie: 'Boutiques & marketplaces',
    tier: 1,
    authType: 'api_key',
    couleur: '#0949A6',
    champs: [
      { name: 'api_key', label: 'Clé API vendeur', kind: 'password', required: true, secret: true, hint: 'Une seule clé par compte, générée par le propriétaire dans le Seller Portal.' },
    ],
    capacites: ['Offres & prix', 'Ventes', 'Transactions', 'Retours'],
    etapes: [
      'Dans le Seller Portal : API Integration → Seller API → Authentication.',
      'Générez la clé (elle ne s\'affiche qu\'une fois) et collez-la ci-dessous.',
    ],
    activation: 'backend_pending',
  },
  {
    id: 'zernio',
    nom: 'Réseaux sociaux',
    accroche: 'Publiez et programmez sur Facebook, Instagram, TikTok, LinkedIn, YouTube et plus, depuis SORAHNEX.',
    categorie: 'Réseaux sociaux',
    tier: 1,
    authType: 'aggregator',
    couleur: '#06B6D4',
    // Aucun champ marchand : la clé API Zernio est une clé PLATEFORME
    // (ZERNIO_API_KEY, serveur uniquement). Chaque entreprise reçoit son
    // propre profil Zernio (externalId = workspace) côté serveur.
    champs: [],
    capacites: ['Publications programmées', 'Images et vidéos', 'Boîte de réception unifiée', 'Statistiques', 'Webhooks temps réel'],
    etapes: [
      'SORAHNEX crée un espace réseaux sociaux dédié à votre entreprise, automatiquement, dès l’activation (aucune clé à gérer de votre côté).',
      'Connectez vos comptes via les parcours officiels des réseaux : Facebook Pages, Instagram, TikTok, LinkedIn, YouTube, X, Pinterest, Threads, Bluesky. Les écrans de sélection (Pages Facebook, organisations LinkedIn…) sont ceux du réseau choisi. Snapchat et Reddit ne sont pas proposés à la connexion tant qu’ils ne sont pas réellement disponibles.',
      'Publiez ou programmez depuis l’onglet Réseaux sociaux, SORAHNEX Studio ou Business Grow — chaque publication est confirmée par vous avant l’envoi.',
    ],
    activation: 'backend_pending',
  },
  {
    id: 'shopify',
    nom: 'Shopify',
    accroche: 'Votre boutique Shopify : connexion par application personnalisée, guidée pas à pas.',
    categorie: 'Boutiques & marketplaces',
    tier: 2,
    authType: 'api_key',
    couleur: '#95BF47',
    champs: [
      { name: 'shop_domain', label: 'Domaine de la boutique', kind: 'text', required: true, placeholder: 'ma-boutique.myshopify.com' },
      { name: 'access_token', label: 'Jeton d\'accès Admin API', kind: 'password', required: true, secret: true, hint: 'Créé dans Paramètres → Applications → Développer des applications (application personnalisée).' },
    ],
    capacites: ['Produits', 'Commandes', 'Clients', 'Stocks'],
    etapes: [
      'Dans Shopify : Paramètres → Applications → « Développer des applications » → Créer une application.',
      'Configurez la portée read_orders (ajoutez read_products si vous importerez aussi le catalogue), puis installez-la sur votre boutique.',
      'Collez le domaine …myshopify.com et le jeton ci-dessous : le test vérifie la boutique en direct, puis « Synchroniser » importe vos 50 dernières commandes.',
    ],
    activation: 'backend_pending',
  },
  {
    id: 'etsy',
    nom: 'Etsy',
    accroche: 'Votre boutique Etsy : commandes et inventaire, via votre propre application vendeur.',
    categorie: 'Boutiques & marketplaces',
    tier: 2,
    authType: 'oauth2',
    couleur: '#F1641E',
    champs: [],
    capacites: ['Listings', 'Commandes', 'Inventaire'],
    etapes: [
      'Créez une « Seller App » dans le portail développeur Etsy (approbation automatique en quelques minutes pour les vendeurs éligibles).',
      'Autorisez SORAHNEX à lire votre boutique via OAuth.',
      'Vos commandes Etsy alimenteront le suivi commercial une fois l’autorisation accordée.',
    ],
    activation: 'phase3',
  },
  {
    id: 'amazon',
    nom: 'Amazon (SP-API)',
    accroche: 'Vendeurs Amazon : accès possible après le processus d\'approbation Amazon (revue d\'architecture et de sécurité).',
    categorie: 'Boutiques & marketplaces',
    tier: 3,
    authType: 'oauth2',
    couleur: '#FF9900',
    champs: [],
    capacites: ['Commandes', 'Inventaires', 'Rapports de paiement'],
    etapes: [
      'Amazon exige l\'enregistrement comme développeur public, une revue d\'architecture avec ses équipes et une évaluation de sécurité pour les données clients.',
      'Nous n\'ouvrons pas cette connexion tant que ce parcours n\'est pas engagé avec Amazon.',
    ],
    activation: 'evaluation',
  },
];

export function connecteurParId(id: string): ConnectorDefinition | undefined {
  return CONNECTORS.find((c) => c.id === id);
}

export function connecteurOuInconnu(id: string): ConnectorDefinition {
  return connecteurParId(id) ?? {
    id,
    nom: id,
    accroche: 'Connecteur personnalisé.',
    categorie: 'Automatisation',
    tier: 2,
    authType: 'api_key',
    couleur: '#64748B',
    champs: [],
    capacites: [],
    etapes: [],
    activation: 'evaluation',
  };
}
