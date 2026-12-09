# Sécurité de Scan & Imprime

Ce guide explique comment l'application est protégée et ce qu'il faut configurer à la main
dans chaque projet Firebase. Les étapes marquées **(une seule fois)** ne concernent que la
migration depuis l'ancienne version.

## Ce qui protège quoi

| Élément | Protection |
| --- | --- |
| Page client | Connexion anonyme automatique. Elle peut seulement **créer** une demande et **déposer** ses fichiers, sans pouvoir les relire. |
| Fichiers des clients | Firebase Storage privé, dossier `uploads/`. Seuls les comptes du commerce les lisent et les suppriment. PDF et images uniquement, 50 Mo max. |
| Comptoir | Compte Firebase e-mail + mot de passe, avec un document `staff/{uid}`. La tablette reste connectée jusqu'à « Déconnexion ». |
| Dashboard | Compte opérateur e-mail + mot de passe, avec `staff/{uid}` et `role: "operateur"` dans **chaque** projet. |
| Statistiques | Collection `stats/AAAA-MM-JJ` (CA, nombre, pages, sans donnée personnelle) : écrite par le comptoir, lue par le comptoir et l'opérateur, jamais supprimée. |
| Règles | `firestore.rules` et `storage.rules`, testées par `tests/rules.test.mjs`. |

Plus aucun mot de passe, PIN ou clé ImgBB/Uploadcare n'est dans le code. La clé `AIza…` de la
configuration Firebase n'est pas un secret : elle identifie le projet, ce sont les règles qui protègent.

## 1. Actions urgentes (une seule fois)

1. **Passer le dépôt GitHub en privé** : Settings › General › Danger Zone › Change repository visibility.
   Si le site est servi par GitHub Pages, vérifier que l'offre GitHub permet Pages sur un dépôt privé,
   sinon héberger le site sur Firebase Hosting.
2. **Supprimer ou régénérer les anciennes clés**, qui restent lisibles dans l'historique git :
   - ImgBB : régénérer la clé sur api.imgbb.com (ou fermer le compte), puis supprimer les images restantes.
   - Uploadcare : supprimer le projet ou régénérer ses clés, après avoir supprimé les fichiers stockés.
3. **Supprimer le document `config/auth`** (l'ancien PIN) dans Firestore.
4. **Ne plus utiliser l'ancien mot de passe du dashboard**, nulle part.

## 2. Mettre en place un projet Firebase (à faire pour chaque commerce)

Dans la console Firebase du projet :

1. **Offre Blaze** : Firebase Storage l'exige. C'est un paiement à l'usage, avec une carte bancaire.
   Firestore et Authentication restent gratuits au volume d'un commerce. Poser une alerte de budget
   (ex. 5 €) dans Google Cloud › Facturation › Budgets et alertes.
2. **Authentication › Sign-in method** : activer **E-mail/Mot de passe** et laisser **Anonyme** activé.
3. **Storage** : créer le bucket. La partie gratuite de Storage (5 Go stockés) ne vaut que pour les
   régions des États-Unis (`us-central1`, `us-west1`, `us-east1`). En Europe (ex. `europe-west1`,
   préférable pour le RGPD), tout est facturé, mais comme les fichiers sont effacés sous 24 h le coût
   reste de l'ordre de quelques centimes à moins de 1 € par mois et par commerce. La région ne peut
   plus être changée ensuite.
4. **Déployer les règles** (avec la CLI Firebase, depuis la racine du dépôt) :
   ```
   firebase deploy --only firestore:rules,storage --project <id-du-projet>
   ```
   Sans la CLI, copier `firestore.rules` dans Firestore › Règles et `storage.rules` dans Storage › Règles.
   Au premier déploiement, accepter l'autorisation demandée pour que Storage lise Firestore.
5. **Créer le compte du comptoir** : Authentication › Utilisateurs › Ajouter (ex. `comptoir@commerce.fr`).
   Copier son UID, puis dans Firestore créer le document `staff/<UID>` avec le champ `role` = `comptoir`.
6. **Créer le compte opérateur** dans ce projet aussi, **avec le même e-mail et le même mot de passe**
   que dans le projet principal, puis le document `staff/<UID>` avec `role` = `operateur`.
7. **Suppression automatique (filets de sécurité si le comptoir reste fermé)** :
   - Firestore › TTL : ajouter une règle sur la collection `impressions`, champ `expireAt`.
   - Storage : dans Google Cloud Console › Cloud Storage › le bucket › Cycle de vie, ajouter une règle
     « Supprimer l'objet » quand l'âge dépasse 1 jour.
8. **Clé API** : dans Google Cloud Console › API et services › Identifiants, restreindre la clé du
   navigateur aux domaines du site (ex. `https://scan-et-imprime.github.io/*`).
9. Recommandé : activer **App Check** (reCAPTCHA Enterprise) pour limiter les envois automatisés.

Ordre de mise en ligne : créer les comptes (étapes 5 et 6) **avant** de publier les nouvelles pages et
les nouvelles règles, puis publier pages et règles en même temps. Les anciennes pages ne fonctionnent
plus avec les nouvelles règles.

## 3. Projet principal (liste des commerces du dashboard)

Le projet principal contient la collection `commerces`, lisible et modifiable uniquement par un compte
`staff` dont le `role` est `operateur`. Le dashboard se connecte d'abord à ce projet, puis, avec les
mêmes identifiants, au projet de chaque commerce pour lire son chiffre d'affaires.

Si un commerce affiche « Reconnexion requise », se déconnecter puis se reconnecter au dashboard.

## 4. Tester les règles

Java et Node.js sont nécessaires.

```
cd tests
npm install
npm test
```

## Limites connues

- Le prix est calculé dans le navigateur du client : le comptoir doit vérifier le nombre de pages
  avant d'encaisser (c'était déjà le cas).
- Un lien de fichier ouvert au comptoir reste valable jusqu'à la suppression du fichier (24 h maximum).
