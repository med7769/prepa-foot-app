# Mettre en place la synchro chiffrée

La synchro garde une copie de tes données en ligne, dans un espace Supabase qui t'appartient,
pour les retrouver sur le téléphone et sur le PC. La copie est chiffrée sur ton appareil avant
d'être envoyée, avec une phrase secrète que toi seul connais. Supabase ne voit qu'un bloc illisible.

Compte une quinzaine de minutes, une seule fois.

## 1. Créer ton compte Supabase

1. Va sur [supabase.com](https://supabase.com) et crée un compte (gratuit).
2. Active tout de suite la double authentification : menu de ton compte, puis **Security**.
   C'est ce compte qui protège l'accès à ton espace : ne réutilise pas un mot de passe que tu as ailleurs.

## 2. Créer le projet

1. **New project**, nom : `prepa-foot`.
2. Mot de passe de la base : clique sur « Generate a password » et garde-le dans ton gestionnaire de mots
   de passe. L'appli n'en a pas besoin.
3. Région : choisis une région en Europe (Paris ou Francfort).
4. Attends une minute que le projet soit prêt.

## 3. Créer la table

1. Menu de gauche, **SQL Editor**.
2. Colle tout le contenu du fichier [`supabase/schema.sql`](../supabase/schema.sql), puis **Run**.
3. Le message doit être « Success. No rows returned ».

Ce script crée une seule table, `vaults`, et active la sécurité par ligne : un compte connecté ne voit
que sa propre ligne, et un visiteur non connecté ne voit rien.

## 4. Fermer les inscriptions et créer ton utilisateur

Sans ça, n'importe qui pourrait se créer un compte sur ton projet.

1. **Authentication**, puis **Sign In / Providers** : désactive **Allow new users to sign up**, et enregistre.
2. **Authentication**, puis **Users**, puis **Add user**, puis **Create new user** :
   ton e-mail et un mot de passe solide, coche **Auto Confirm User**.

## 5. Récupérer l'adresse et la clé publique

**Project Settings**, puis **API Keys** (ou **Data API**) :

- l'adresse du projet, de la forme `https://xxxx.supabase.co` ;
- la clé publique : **anon** ou **publishable** (elle commence par `eyJ` ou `sb_publishable_`).

Ne copie jamais la clé **service_role** ou **secret** : elle passe outre toutes les protections.
L'appli n'en a pas besoin et ne doit jamais l'avoir.

## 6. Activer la synchro, d'abord sur le téléphone

Commence par l'appareil qui a tes données à jour (le téléphone).

1. Dans l'appli : **Réglages**, puis **Synchronisation chiffrée**.
2. Colle l'adresse et la clé, tape l'e-mail et le mot de passe de l'utilisateur créé à l'étape 4,
   puis **Se connecter**.
3. Choisis ta **phrase secrète** : au moins 12 caractères, par exemple quatre ou cinq mots au hasard.
   Garde-la dans ton gestionnaire de mots de passe. Elle n'est enregistrée nulle part : si tu l'oublies,
   la copie en ligne est perdue (tes appareils gardent quand même leurs données).
4. **Activer le chiffrement**. La première copie part tout de suite.

## 7. Puis sur le PC

Mêmes étapes, avec la **même** phrase secrète. Les données en ligne remplacent celles du PC ;
une sauvegarde de ce qu'il y avait sur le PC est gardée dans Réglages.

## Vérifier que c'est bien chiffré

Dans Supabase, **Table Editor**, puis `vaults` : la colonne `data` doit être une longue suite de
caractères sans aucun mot lisible.

## Bon à savoir

- **Quand ça se synchronise :** quelques secondes après chaque saisie, à chaque ouverture de l'appli,
  et avec le bouton « Synchroniser maintenant ». Sans réseau, l'appli continue de marcher et envoie
  tout au retour du réseau.
- **Si tu as saisi sur les deux appareils sans réseau :** la saisie la plus récente gagne, et l'autre
  version est gardée en sauvegarde sur l'appareil, restaurable depuis Réglages.
- **Projet en pause :** Supabase met en pause un projet gratuit inutilisé pendant une semaine.
  Si tu ne t'en sers pas pendant un moment, relance-le depuis le tableau de bord Supabase.
- **Téléphone perdu :** tes données sur le téléphone sont protégées par le verrouillage de l'iPhone
  (code et Face ID). Change le mot de passe de l'utilisateur dans Supabase (Authentication, puis Users).
