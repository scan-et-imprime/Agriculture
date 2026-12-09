# Sécurité de Scan & Imprime

Ce guide explique comment l'application est protégée et ce qu'il faut configurer à la main
dans chaque projet Firebase. Les étapes marquées **(une seule fois)** ne concernent que la
migration depuis l'ancienne version.

## Ce qui protège quoi

| Élément | Protection |
| --- | --- |
| Page client | Connexion anonyme automatique. Elle peut seulement **créer** une demande et **déposer** ses fichiers, sans pouvoir les relire. |
| Fichiers des clients | Découpés en morceaux de 900 Ko dans Firestore (`impressions/{id}/morceaux`), pour rester sur le plan gratuit Spark. Seuls les comptes du commerce les lisent et les suppriment. 15 Mo max par fichier. |
| Comptoir | Compte Firebase e-mail + mot de passe, avec un document `staff/{uid}`. La tablette reste connectée jusqu'à « Déconnexion ». |
| Dashboard | Compte opérateur e-mail + mot de passe, avec `staff/{uid}` et `role: "operateur"` dans **chaque** projet. |
| Statistiques | Collection `stats/AAAA-MM-JJ` (CA, nombre, pages, sans donnée personnelle) : écrite par le comptoir, lue par le comptoir et l'opérateur, jamais supprimée. |
| Règles | `firestore.rules`, testées par `tests/rules.test.mjs`. |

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

1. **Plan Spark (gratuit)** : suffisant. Quotas gratuits de Firestore : 1 Go stocké, 20 000 écritures,
   50 000 lectures et 20 000 suppressions par jour, 10 Go sortants par mois. Un fichier de 15 Mo
   coûte environ 17 écritures, et tout est effacé sous 24 h. Si un commerce dépasse ces quotas,
   Firestore refuse les envois jusqu'au lendemain : passer alors à l'offre Blaze.
2. **Authentication › Sign-in method** : activer **E-mail/Mot de passe** et laisser **Anonyme** activé.
3. **Firestore** : de préférence en Europe (ex. `eur3` ou `europe-west1`) pour le RGPD.
   La région ne peut plus être changée ensuite (projet existant : vérifier dans Firestore › Paramètres).
4. **Déployer les règles** (avec la CLI Firebase, depuis la racine du dépôt) :
   ```
   firebase deploy --only firestore:rules --project <id-du-projet>
   ```
   Sans la CLI, copier le contenu de `firestore.rules` dans Firestore › Règles, puis Publier.
5. **Créer le compte du comptoir** : Authentication › Utilisateurs › Ajouter (ex. `comptoir@commerce.fr`).
   Copier son UID, puis dans Firestore créer le document `staff/<UID>` avec le champ `role` = `comptoir`.
6. **Créer le compte opérateur** dans ce projet aussi, **avec le même e-mail et le même mot de passe**
   que dans le projet principal, puis le document `staff/<UID>` avec `role` = `operateur`.
7. **Suppression automatique (filet de sécurité si le comptoir reste fermé)** : dans Firestore › TTL,
   ajouter deux règles sur le champ `expireAt` : une pour le groupe de collections `impressions`,
   une pour `morceaux`. Si la console refuse le TTL sur Spark, la purge du comptoir suffit tant
   qu'il est ouvert au moins une fois par jour.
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
- Un client malveillant pourrait déposer des morceaux sans jamais créer la demande. Ils ne sont
  lisibles par personne d'autre que le comptoir et sont supprimés par le TTL.
