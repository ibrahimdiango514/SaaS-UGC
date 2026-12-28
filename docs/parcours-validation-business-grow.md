# Parcours de validation manuelle — Business Grow (compte réel)

Objectif : valider en ~15 minutes, avec votre compte réel sur le preview de la PR #101,
les parcours déjà prouvés automatiquement (voir le rapport d'audit
`docs/audit-business-grow-20261228.md`) et repérer tout écart dans l'interface réelle.
Créez des données de test jetables (préfixez-les « TEST ») et supprimez-les à la fin
de chaque étape.

## Avant de commencer

- Ouvrez le lien preview fourni dans la conversation (un seul onglet suffit).
- Connectez-vous avec votre email et votre mot de passe habituels.
- Préparez : une petite image ou un PDF de test (pour les pièces jointes) et notez
  un numéro de test au format `+223 70 00 00 01`.

## Le parcours

1. **Accueil** — Vérifiez que la page « Vos outils de pilotage » s'affiche avec les
   compteurs (demandes en attente, horizon trésorerie, produits sous le seuil,
   rendez-vous du jour). Cliquez une carte : la fonction s'ouvre.

2. **Répondre d'abord** — Créez une demande « TEST » (nom, téléphone `+223 70 00 00 01`,
   message). Ajoutez la pièce jointe de test. Actualisez la page (F5) : la demande
   **et** sa pièce jointe doivent toujours être là. Ouvrez/téléchargez la pièce jointe.
   Modifiez le téléphone, enregistrez, actualisez : la modification persiste.
   Recréez une demande avec le **même** numéro : un message doit bloquer le doublon.

3. **Déconnexion / reconnexion** — Déconnectez-vous, reconnectez-vous, retournez dans
   « Répondre d'abord » : la demande de test est toujours présente (persistance réelle).

4. **CRM intelligent** — Créez un contact « TEST » avec un téléphone, modifiez-le,
   vérifiez après actualisation. Essayez le même téléphone sur un autre contact :
   le doublon doit être signalé.

5. **Caisse sous contrôle** — Enregistrez une clôture du soir « TEST » (employé,
   attendu/déclaré différents pour voir un écart), joignez la « photo du comptage »,
   vérifiez l'écart affiché et la mention « à revoir ». Supprimez la clôture de test
   (confirmation en deux temps), actualisez : elle ne réapparaît pas, et sa pièce
   jointe ne doit plus être ouvrable depuis l'ancienne fiche.

6. **Coffre-fort de preuves** — Archivez une preuve « TEST » (référence, montant,
   expéditeur, destinataire) avec le reçu joint. Vérifiez la pastille de concordance.
   Ouvrez le justificatif. Supprimez la preuve, actualisez : disparition confirmée.

7. **Fournisseurs** — Créez un fournisseur « TEST » avec indicatif international
   (`+223 …`), modifiez son numéro (bouton Modifier/Enregistrer), vérifiez la
   persistance après actualisation et le format du lien d'appel/WhatsApp.

8. **Agent IA** — Posez une question du type « Que dois-je faire aujourd'hui ? » ou
   utilisez les opérations rapides : l'agent doit répondre à partir de **vos** données,
   **proposer** une action et attendre votre confirmation explicite avant d'exécuter.
   Vérifiez que la proposition apparaît dans l'historique de l'agent.

9. **Une fonction au choix parmi les autres** (Tournée, Rendez-vous, Parrainage,
   Production, Carnet véhicule, Accords, Prix de revient, Dossier finançable,
   Rupture zéro, Déstockage, Sentinelle, Briefing, BI) — créez un enregistrement
   « TEST », modifiez-le, supprimez-le, actualisez entre chaque étape.

10. **Mobile** — Ouvrez le même preview sur votre téléphone : refaites l'étape 2
    en version courte (créer la demande, actualiser). La navigation basse
    (Agent / Pilotage / CRM / Fonctions / Plus) doit mener partout.

## En cas de problème, notez précisément

- L'étape et la capture d'écran du message exact affiché.
- Si c'est un fichier : était-il visible après actualisation ? après reconnexion ?
- Le navigateur et l'appareil utilisés (mobile ou ordinateur).

Rien de ce parcours ne déclenche de fusion ni de déploiement : le preview est isolé,
et `main` reste inchangé tant que vous n'avez pas donné votre accord.
