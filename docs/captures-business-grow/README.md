# Captures Business Grow 2

Captures d'écran représentatives du nouvel espace Business Grow (3 espaces,
18 fonctionnalités), réalisées le 28 décembre 2026 sur le serveur de
développement local.

| Fichier | Vue |
|---|---|
| `01-accueil-fonctionnalites.png` | Accueil « Toutes les fonctionnalités » — KPI d'alerte et cartes des 18 fonctions |
| `02-agent-ia.png` | Agent IA — conversation ouverte et panneau « Opérations rapides » déployé |
| `03-centre-pilotage-briefing.png` | Centre de pilotage — briefing quotidien par niveau d'urgence |
| `04-centre-pilotage-kpi.png` | Centre de pilotage — Business Intelligence (KPI vs période précédente, meilleurs produits/clients/commerciaux) |
| `05-crm.png` | CRM intelligent — contacts, pipeline commercial, fiche client ouverte |
| `06-interface-metier-sentinelle.png` | Interface métier complète — Sentinelle trésorerie (horizon, leviers chiffrés, projection 8 semaines) |

## Données affichées

Ces captures utilisent un **jeu de démonstration 100 % local** : le navigateur
intercepte les appels REST/Edge et répond avec des données fictives cohérentes
(entreprise fictive « Traoré Distribution », montants en XOF, dates relatives au
jour de la capture). Aucune donnée réelle n'est affichée, aucun appel externe
n'est effectué, aucune écriture n'a lieu hors du navigateur.

## Régénération

```bash
npm run dev            # serveur local sur http://localhost:5173
npm install --no-save playwright-core @sparticuz/chromium
LD_LIBRARY_PATH=<libs-chromium> node scripts/captures-business-grow.mjs
```

Le scénario complet (session simulée, interceptions, jeu de données) se trouve
dans `scripts/captures-business-grow.mjs`.
